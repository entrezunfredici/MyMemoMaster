// Suite de tests HTTP du plan de révision (SP-05b) — exécutée dans la VM contre une copie de l'API (SQLite).
const path = require('path')
require(path.join(process.cwd(), 'node_modules/dotenv')).config({ path: path.resolve(process.cwd(), '../.env') })
process.env.PG_HOST = ''
process.env.DB_STORAGE = process.env.HOME + '/w/db.sqlite'
const { api, login } = require('./lib')
const db = require(path.join(process.cwd(), 'models'))
const planToken = require(path.join(process.cwd(), 'helpers/planPreviewToken'))
const crypto = require('crypto')

const results = []
const check = (step, label, ok, detail = '') => {
  results.push({ step, label, ok: !!ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} [${step}] ${label}${detail ? ' — ' + detail : ''}`)
}
const key = () => crypto.randomUUID()
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
const LEA = 7

let T
const pcCount = () => db.PlanConfirmation.count({ where: { userId: LEA } })
const sessions = async () => (await api('GET', '/revision-sessions', { token: T })).body.data || []
const resetSessions = async () => {
  for (const s of await sessions()) await api('DELETE', `/revision-sessions/${s.id}`, { token: T })
}
const parisNow = () => {
  const f = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
  const p = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }
}
// Ce qu'envoie le front : date/heure locales + fuseau du navigateur (supposé Europe/Paris).
const getPlan = async (tz = 'Europe/Paris') => {
  const n = parisNow()
  return api('GET', `/planning/proposals?date=${n.date}&time=${n.time}&timeZone=${encodeURIComponent(tz)}`, { token: T })
}
const confirm = (planId, ids, idempotencyKey = key()) =>
  api('POST', '/planning/confirm', { token: T, body: { planId, selectedProposalIds: ids, idempotencyKey } })

// Conflit à la confirmation : état avant, provocation, confirmation de toutes les propositions, vérifs tout-ou-rien.
async function conflictCase(step, label, expectedReason, provoke, undo) {
  await resetSessions()
  const plan = (await getPlan()).body.data
  if (!plan?.planId) return check(step, label, false, 'aucun plan calculé')
  const ctx = await provoke(plan)
  const before = { s: (await sessions()).length, pc: await pcCount() }
  const r = await confirm(ctx.planId || plan.planId, plan.proposals.map((p) => p.proposalId))
  const after = { s: (await sessions()).length, pc: await pcCount() }
  const reasons = (r.body.conflicts || []).map((c) => `${c.proposalId}:${c.reason}`)
  check(step, `${label} → 409`, r.status === 409, `status ${r.status}, message « ${r.body.message} »`)
  check(step, `${label} → motif ${expectedReason}`, reasons.some((x) => x.endsWith(':' + expectedReason)), reasons.join(', ') + ' | ' + (r.body.conflicts || []).map((c) => c.message).join(' / '))
  check(step, `${label} → tout ou rien (aucune séance, aucune PlanConfirmation)`, after.s === before.s && after.pc === before.pc, `séances ${before.s}→${after.s}, PlanConfirmation ${before.pc}→${after.pc}`)
  if (undo) await undo(ctx)
  return { plan, r, ctx }
}

;(async () => {
  T = (await login('lea@demo.mymemomaster.local')).body.token
  await api('PATCH', '/badges/me/settings', { token: T, body: { timezone: 'Europe/Paris' } })
  await resetSessions()

  // ── 1. Cas nominal ─────────────────────────────────────────────
  const r1 = await getPlan()
  const plan = r1.body.data
  check(1, 'GET /planning/proposals avec timeZone → 200', r1.status === 200)
  check(1, 'planId présent', typeof plan.planId === 'string' && plan.planId.length > 10)
  check(1, 'propositions numérotées p1…pN', plan.proposals.every((p, i) => p.proposalId === `p${i + 1}`), plan.proposals.map((p) => p.proposalId).join(','))
  const withExam = plan.proposals.filter((p) => p.exam)
  check(1, 'heure de l’examen fournie pour les matières avec examen', withExam.length > 0 && withExam.every((p) => /^\d\d:\d\d/.test(p.exam.dueTime)), withExam.map((p) => `${p.proposalId} ${p.exam.name} ${p.exam.dueDate} ${p.exam.dueTime}`).join(' ; '))
  const badExamDay = plan.proposals.filter((p) => p.exam && p.exam.dueDate === p.date && toMin(p.endTime) > toMin(p.exam.dueTime))
  check(1, 'aucune séance ne finit après l’heure de l’examen le jour J', badExamDay.length === 0, `${badExamDay.length} en infraction`)
  const examDayOfSystem = withExam.filter((p) => plan.proposals.some((q) => q.idSystem === p.idSystem && q.date === p.exam.dueDate))
  console.log('   info: propositions de la matière le jour de l’examen :', examDayOfSystem.length ? plan.proposals.filter((q) => withExam.some((e) => e.idSystem === q.idSystem && q.date === e.exam.dueDate)).map((q) => `${q.proposalId} ${q.date} ${q.startTime}-${q.endTime}`).join(', ') : 'aucune (créneaux 17:00–20:00 > examen 08:00)')

  const selected = plan.proposals.filter((p) => p.proposalId !== 'p2').map((p) => p.proposalId)
  const pc0 = await pcCount()
  const K1 = key()
  const c1 = await confirm(plan.planId, selected, K1)
  check(1, 'POST /planning/confirm (p2 décochée) → 201', c1.status === 201, `${c1.status} « ${c1.body.message} »`)
  const s1 = await sessions()
  const expected = plan.proposals.filter((p) => selected.includes(p.proposalId)).map((p) => `${p.date} ${p.startTime} ${p.idSystem}`).sort()
  const got = s1.map((s) => `${s.date} ${String(s.startTime).slice(0, 5)} ${s.idSystem}`).sort()
  check(1, 'le calendrier contient exactement les séances cochées', JSON.stringify(expected) === JSON.stringify(got), `${got.length} séances (attendu ${expected.length})`)
  const pcRow = await db.PlanConfirmation.findOne({ where: { userId: LEA, idempotencyKey: K1 } })
  check(8, 'après POST réussi : 1 ligne PlanConfirmation (utilisateur, clé, sessionIds)', (await pcCount()) === pc0 + 1 && pcRow && JSON.stringify([...pcRow.sessionIds].sort()) === JSON.stringify(s1.map((s) => s.id).sort()), pcRow ? `sessionIds=${JSON.stringify(pcRow.sessionIds)}` : 'ligne absente')

  // ── 2. Renvoi et double envoi ────────────────────────────────
  const rp = await confirm(plan.planId, selected, K1)
  check(2, 'renvoi identique (Replay XHR) → 200 replayed:true', rp.status === 200 && rp.body.data?.replayed === true, `${rp.status} « ${rp.body.message} »`)
  check(2, 'renvoi : aucune séance en double', (await sessions()).length === s1.length)
  check(2, 'renvoi : pas de nouvelle PlanConfirmation', (await pcCount()) === pc0 + 1)
  const rk = await confirm(plan.planId, ['p1'], K1)
  check(2, 'même clé, autre sélection → 409', rk.status === 409, `« ${rk.body.message} »`)

  await resetSessions()
  const planB = (await getPlan()).body.data
  const K2 = key()
  const pcB = await pcCount()
  const ids = planB.proposals.map((p) => p.proposalId)
  const [a, b] = await Promise.all([confirm(planB.planId, ids, K2), confirm(planB.planId, ids, K2)])
  const st = [a.status, b.status].sort().join('+')
  check(2, 'deux envois simultanés de même clé → 201 + 200', st === '200+201', st)
  check(2, 'deux envois simultanés → séances non dupliquées', (await sessions()).length === ids.length, `${(await sessions()).length} séances pour ${ids.length} propositions`)
  check(2, 'deux envois simultanés → 1 seule PlanConfirmation', (await pcCount()) === pcB + 1)

  // ── 3. Conflits à la confirmation (+ 4. recalcul) ────────────
  let manual
  const overlap = await conflictCase(3, 'séance créée à la main sur le créneau de p1', 'SESSION_OVERLAP', async (p) => {
    const t = p.proposals[0]
    manual = (await api('POST', '/revision-sessions', { token: T, body: { name: 'Séance manuelle test', date: t.date, startTime: t.startTime, endTime: t.endTime } })).body.data
    return {}
  })
  check(3, 'message lisible « chevauche … séance »', (overlap.r.body.conflicts || []).some((c) => /chevauche/.test(c.message)), (overlap.r.body.conflicts || [])[0]?.message)

  // 4. Recalcul
  const re = (await getPlan()).body.data
  const m = manual
  const stillClash = re.proposals.filter((p) => p.date === m.date && toMin(p.startTime) < toMin(String(m.endTime).slice(0, 5)) && toMin(p.endTime) > toMin(String(m.startTime).slice(0, 5)))
  check(4, 'recalcul → nouveau planId', re.planId && re.planId !== overlap.plan.planId)
  check(4, 'recalcul → plus de créneau en conflit avec la séance manuelle', stillClash.length === 0, `${re.proposals.length} propositions`)
  const c4 = await confirm(re.planId, re.proposals.map((p) => p.proposalId), key())
  check(4, 'confirmation du nouveau plan avec nouvelle clé → 201', c4.status === 201, `${c4.status} « ${c4.body.message} »`)

  // Disponibilités réduites
  await conflictCase(3, 'disponibilités réduites (17:00–17:10, 10 min)', 'OUTSIDE_AVAILABILITY',
    async () => {
      const r = await api('PUT', '/planning/preferences', { token: T, body: { days: [1, 2, 3, 4, 5], startTime: '17:00', endTime: '17:10', sessionMinutes: 10, maxPerDay: 2 } })
      if (r.status !== 200) console.log('   ! PUT preferences', r.status, JSON.stringify(r.body))
      return {}
    },
    async () => api('PUT', '/planning/preferences', { token: T, body: { days: [1, 2, 3, 4, 5], startTime: '17:00', endTime: '20:00', sessionMinutes: 25, maxPerDay: 2 } }))

  // Cours de groupe
  let teacher = null
  await conflictCase(3, 'cours de groupe ajouté sur le créneau de p1', 'COURSE_OVERLAP',
    async (p) => {
      const t = p.proposals[0]
      for (const email of ['martin@demo.mymemomaster.local', 'gerante@demo.mymemomaster.local', 'admin@demo.mymemomaster.local']) {
        const tok = (await login(email)).body.token
        const r = await api('POST', '/calendar-events', { token: tok, body: { name: 'Cours ajouté (test)', type: 'cours', classGroupId: 1, recurrenceMode: 'manual', occurrences: [{ date: t.date, startTime: t.startTime, endTime: t.endTime }] } })
        if (r.status === 201 || r.status === 200) { teacher = { email, tok, id: r.body.data?.id ?? r.body.id }; break }
        console.log(`   info: création du cours par ${email} → ${r.status} « ${r.body.message} »`)
      }
      console.log('   info: cours créé par', teacher?.email, 'id', teacher?.id)
      return {}
    },
    async () => teacher && api('DELETE', `/calendar-events/${teacher.id}`, { token: teacher.tok }))

  // Créneau passé : aperçu calculé plus tôt aujourd'hui (jeton signé avec un créneau d'aujourd'hui 17:00, désormais passé)
  await conflictCase(3, 'créneau passé (fuseau enregistré Europe/Paris)', 'PAST_SLOT', async (p) => {
    const today = parisNow().date
    const past = { ...p.proposals[0], proposalId: 'p1', date: today, startTime: '17:00', endTime: '17:20' }
    const rest = p.proposals.slice(1).map((x, i) => ({ ...x, proposalId: `p${i + 2}` }))
    p.proposals = [past, ...rest]
    return { planId: planToken.sign(LEA, p.proposals) }
  })

  // ── 5. Aperçu expiré / invalide ─────────────────────────────
  await resetSessions()
  const p5 = (await getPlan()).body.data
  const expired = planToken.sign(LEA, p5.proposals, { ttlSeconds: -5 })
  const r5 = await confirm(expired, ['p1'])
  check(5, 'aperçu expiré → 409 + demande de recalcul', r5.status === 409 && /recalcul/i.test(r5.body.message), `${r5.status} « ${r5.body.message} »`)
  const r5b = await confirm(planToken.sign(8, p5.proposals), ['p1'])
  check(5, 'aperçu d’un autre utilisateur → 400', r5b.status === 400, `${r5b.status} « ${r5b.body.message} »`)
  const tampered = p5.planId.slice(0, -3) + (p5.planId.endsWith('aaa') ? 'bbb' : 'aaa')
  const r5c = await confirm(tampered, ['p1'])
  check(5, 'aperçu falsifié → 400', r5c.status === 400, `${r5c.status}`)
  const r5d = await confirm(p5.planId, ['p99'])
  check(5, 'sélection inconnue → 400', r5d.status === 400, `« ${r5d.body.message} »`)

  // ── 6. Chevauchement en création manuelle ───────────────────
  await resetSessions()
  const day = p5.proposals[0].date
  const A = await api('POST', '/revision-sessions', { token: T, body: { name: 'Séance A', date: day, startTime: '18:00', endTime: '18:30' } })
  check(6, 'création séance A 18:00–18:30 → 201', A.status === 201, `${A.status}`)
  const B = await api('POST', '/revision-sessions', { token: T, body: { name: 'Séance B', date: day, startTime: '18:15', endTime: '18:45' } })
  check(6, 'séance chevauchante → 409 « Ce créneau chevauche la séance « Séance A » »', B.status === 409 && /chevauche la séance « Séance A »/.test(B.body.message), `${B.status} « ${B.body.message} »`)
  const C = await api('POST', '/revision-sessions', { token: T, body: { name: 'Séance C', date: day, startTime: '18:30', endTime: '19:00' } })
  check(6, 'séance bord à bord 18:30→18:30 → acceptée', C.status === 201, `${C.status} « ${C.body.message} »`)
  const Cid = C.body.data?.id
  const mv = await api('PUT', `/revision-sessions/${Cid}`, { token: T, body: { startTime: '18:10', endTime: '18:40' } })
  check(6, 'déplacement sur un créneau occupé → 409', mv.status === 409, `${mv.status} « ${mv.body.message} »`)
  const mvOk = await api('PUT', `/revision-sessions/${Cid}`, { token: T, body: { startTime: '19:00', endTime: '19:30' } })
  check(6, 'déplacement sur un créneau libre → 200 (contrôle)', mvOk.status === 200, `${mvOk.status}`)

  // ── 7. Fuseau horaire ───────────────────────────────────────
  await resetSessions()
  await api('PATCH', '/badges/me/settings', { token: T, body: { timezone: null } })
  const n = parisNow()
  const r7a = await api('GET', `/planning/proposals?date=${n.date}&time=12:00&timeZone=Europe/Paris`, { token: T })
  check(7, 'sans fuseau enregistré : l’aperçu suit la date/heure du navigateur', r7a.status === 200 && r7a.body.data.proposals[0]?.date === n.date, `1re proposition ${r7a.body.data.proposals[0]?.date} ${r7a.body.data.proposals[0]?.startTime} (navigateur ${n.date} 12:00)`)
  const c7 = await confirm(r7a.body.data.planId, [r7a.body.data.proposals[0].proposalId])
  check(7, 'sans fuseau : confirmation possible (pas de faux « créneau passé »)', c7.status === 201, `${c7.status} « ${c7.body.message} »`)
  await resetSessions()

  for (const zone of ['America/Los_Angeles', 'Asia/Tokyo']) {
    await api('PATCH', '/badges/me/settings', { token: T, body: { timezone: zone } })
    const local = Object.fromEntries(new Intl.DateTimeFormat('fr-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).map((x) => [x.type, x.value]))
    const zDate = `${local.year}-${local.month}-${local.day}`
    const r7 = await api('GET', `/planning/proposals?date=${n.date}&time=${n.time}&timeZone=Europe/Paris`, { token: T })
    const ps = r7.body.data.proposals
    const end = new Date(Date.parse(zDate + 'T00:00:00Z') + 6 * 864e5).toISOString().slice(0, 10)
    const inWindow = ps.every((p) => p.date >= zDate && p.date <= end)
    const weekdayOk = ps.every((p) => [1, 2, 3, 4, 5].includes(new Date(p.date + 'T12:00:00Z').getUTCDay()))
    const todayOk = zDate !== n.date || ps.filter((p) => p.date === zDate).every((p) => toMin(p.startTime) >= toMin(`${local.hour}:${local.minute}`))
    check(7, `fuseau enregistré ${zone} (local ${zDate} ${local.hour}:${local.minute}, navigateur Paris ${n.date} ${n.time}) : jours dans la fenêtre du fuseau enregistré`, r7.status === 200 && inWindow && weekdayOk && todayOk, `dates ${[...new Set(ps.map((p) => p.date))].join(', ')} | fenêtre ${zDate}…${end}`)
  }
  await api('PATCH', '/badges/me/settings', { token: T, body: { timezone: 'Europe/Paris' } })

  // ── 3 (fin). Système de cartes supprimé — destructif, en dernier ──
  await conflictCase(3, 'système de cartes supprimé', 'SYSTEM_UNAVAILABLE', async (p) => {
    const r = await api('DELETE', `/leitnersystems/${p.proposals[0].idSystem}`, { token: T })
    console.log(`   info: DELETE /leitnersystems/${p.proposals[0].idSystem} → ${r.status}`)
    return {}
  })

  const failed = results.filter((r) => !r.ok)
  console.log(`\nTOTAL ${results.length} contrôles, ${results.length - failed.length} OK, ${failed.length} KO`)
  require('fs').writeFileSync(process.env.HOME + '/w/results.json', JSON.stringify(results, null, 1))
  process.exit(0)
})().catch((e) => { console.error('ERREUR SCRIPT', e); process.exit(1) })
