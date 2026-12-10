/**
 * Vidéo 4 — Établissement, enseignants et administration (≈ 5-6 min). Transcription de docs/demos/video-4-etablissement.md.
 *
 * Quatre « fenêtres » (contextes de navigation privée) : admin, gerante, martin, lea. Chacune enregistre sa propre vidéo ;
 * le montage alterne entre elles à partir du journal d'horodatages (horloge commune).
 * Prérequis : API démarrée avec TWO_FACTOR_DISABLED=true (le 2FA est obligatoire pour admin et gérante), et
 * `seed:demo -- --confirm` juste avant la prise.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test, expect } from '@playwright/test'
import { createDemo, login, openWindow } from './lib/demo.js'

const OUT = 'demos/recordings/video-4'
const DOMAIN = '@demo.mymemomaster.local'
// Fichier déposé par l'enseignant (≈ 500 Ko), depuis le dépôt : cours_exemples/Thermodynamique.pdf
const FILE = fileURLToPath(new URL('../../cours_exemples/Thermodynamique.pdf', import.meta.url))

/** Date locale (aujourd'hui + n jours) au format d'un champ date. */
function isoIn(n) {
  const t = new Date(Date.now() + n * 86_400_000)
  const p = (x) => String(x).padStart(2, '0')
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`
}

/** Date (YYYY-MM-DD) de la séance sélectionnée dans la liste « Séance concernée » (libellé : « Nom — jj/mm/aaaa »). */
async function nextCourseDate(select) {
  const label = await select.locator('option:checked').innerText()
  const m = label.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return isoIn(2)
}

/** Dépose un fichier sur une zone de glisser-déposer (événement `drop` avec un vrai DataTransfer). */
async function dropFile(page, zone, path) {
  const data = readFileSync(path).toString('base64')
  const handle = await zone.elementHandle()
  await page.evaluate(({ el, data, name }) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const file = new File([bytes], name, { type: 'application/pdf' })
    const dt = new DataTransfer()
    dt.items.add(file)
    for (const type of ['dragenter', 'dragover', 'drop']) {
      el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }))
    }
  }, { el: handle, data, name: 'Thermodynamique.pdf' })
}

test('Vidéo 4 — établissement, enseignants et administration', async ({ browser, baseURL }, testInfo) => {
  const start = Date.now()
  const viewport = testInfo.project.use.viewport
  const mk = (name) => openWindow(browser, { name, start, outDir: OUT, viewport, baseURL })
  const logCtx = await browser.newContext()
  const log = await createDemo(await logCtx.newPage(), { name: 'video-4', start })
  const marks = log.marks
  const windows = []
  try {
    // ── 4.1 Connexion de l'administrateur ──────────────────────────────────────────────────────────────
    log.mark("4.1 Connexion de l'administrateur")
    const admin = await mk('admin')
    windows.push(admin)
    await login(admin.d, `admin${DOMAIN}`, { tour: 'skip' })
    const a = admin.d
    const ap = a.page

    // ── 4.2 L'administrateur de la plateforme ──────────────────────────────────────────────────────────
    log.mark("4.2 L'administrateur de la plateforme")
    await a.click(ap.locator('a[href="/classroom"]').first(), { after: 2500 })
    await expect(ap.getByRole('heading', { name: 'Établissements' })).toBeVisible()
    await a.hover(ap.getByText('Lycée Démo Jean-Moulin').first(), 2500)
    await a.click(ap.getByRole('button', { name: '+ Nouveau' }))
    await a.type(ap.getByLabel('Nom', { exact: true }).first(), 'Lycée Démo Sud')
    await a.type(ap.getByLabel('Code (ex: ETAB01)'), 'DEMO02')
    await a.click(ap.getByRole('button', { name: 'Créer', exact: true }), { after: 2500 })
    await expect(ap.getByText('Lycée Démo Sud').first()).toBeVisible()
    // Détail de « Lycée Démo Jean-Moulin » : l'onglet « Gérant » (rien n'est validé).
    const row = ap.locator('tr').filter({ hasText: 'Lycée Démo Jean-Moulin' })
    await a.click(row.getByRole('button', { name: 'Détail' }), { after: 2000 })
    for (const tab of ['Statistiques', "Journal d'audit", 'Modération contenu']) {
      const t = ap.getByRole('button', { name: tab, exact: true }).first()
      if (await t.count()) await a.hover(t, 700)
    }
    await a.click(ap.getByRole('button', { name: 'Gérant', exact: true }), { after: 1500 })
    await a.hover(ap.getByText(/sera promu en/), 4500) // ne rien valider
    // Sacrifiable : /admin
    await a.click(ap.locator('a[href="/admin"]').first(), { after: 2500 })
    for (const tab of ['Rôles', 'Comptes', "Journal d'audit", 'Sauvegardes', 'Badges']) {
      const t = ap.getByRole('button', { name: tab }).or(ap.getByRole('tab', { name: tab })).first()
      if (await t.count()) await a.hover(t, 900)
    }
    await a.pause(1500)

    // ── 4.3 Le gérant de l'établissement ───────────────────────────────────────────────────────────────
    log.mark("4.3 Le gérant de l'établissement")
    const gerante = await mk('gerante')
    windows.push(gerante)
    await login(gerante.d, `gerante${DOMAIN}`)
    const g = gerante.d
    const gp = g.page
    await g.click(gp.locator('a[href="/classroom"]').first(), { after: 2500 })
    for (const tab of ['Groupes', 'Statistiques', 'Journal', 'Contenu', 'Comptes']) {
      await g.hover(gp.getByRole('button', { name: tab, exact: true }).first(), 500)
    }
    await g.click(gp.getByRole('button', { name: 'Vacances', exact: true }), { after: 2500 })
    await g.hover(gp.getByRole('heading', { name: /Vacances de l.établissement/ }), 3500)
    await g.hover(gp.getByRole('heading', { name: /Plannings propres/ }), 3000)
    await g.hover(gp.locator('li', { hasText: /Vacances Lycée Démo/ }).first(), 4000)
    await g.click(gp.getByRole('button', { name: 'Groupes', exact: true }), { after: 2000 })
    await g.click(gp.getByText('Terminale Spé A — Démo').first(), { after: 2500 })
    const form = gp.locator('div').filter({ has: gp.getByRole('heading', { name: 'Nouveau créneau' }) }).last()
    await g.type(form.getByLabel('Nom', { exact: true }), 'Cours de mathématiques')
    await form.getByLabel("Type d'événement").selectOption({ label: 'Cours' })
    await form.getByLabel('Fréquence').selectOption({ label: 'Hebdomadaire' })
    await g.pause(800)
    await g.click(form.getByLabel('Mercredi').or(form.locator('label', { hasText: /^\s*(Mer|mer)/ }).locator('input')).first())
    await form.getByLabel('Date de début').fill(isoIn(0))
    await form.getByLabel('Date de fin').fill(isoIn(35))
    await form.getByLabel('Heure de début').fill('14:00')
    await form.getByLabel('Heure de fin').fill('16:00')
    await g.pause(1500)
    await g.click(form.getByRole('button', { name: 'Créer le créneau' }), { after: 3000 })
    await expect(gp.getByText(/Cours de mathématiques/).first()).toBeVisible()
    await g.hover(gp.getByText(/Cours de mathématiques/).first(), 4000) // mercredi des vacances absent
    const inviteHeading = gp.getByText(/Inviter/).first()
    if (await inviteHeading.count()) await g.hover(inviteHeading, 2500)
    for (const tab of ['Statistiques', 'Journal']) {
      await g.click(gp.getByRole('button', { name: tab, exact: true }), { after: 3000 })
    }

    // ── 4.4 L'enseignant publie ses cours ──────────────────────────────────────────────────────────────
    log.mark("4.4 L'enseignant publie ses cours")
    const martin = await mk('martin')
    windows.push(martin)
    await login(martin.d, `martin${DOMAIN}`)
    const m = martin.d
    const mp = m.page
    await m.click(mp.locator('a[href="/classroom"]').first(), { after: 2500 })
    await m.click(mp.getByText('Terminale Spé A — Démo').first(), { after: 2500 })
    const card = (title) => mp.locator('div.rounded-2xl').filter({ has: mp.getByRole('heading', { name: title }) }).last()
    const sec = card('Créer une section / un rendu')
    await m.type(sec.getByLabel('Titre'), 'Chapitre 4 — L\'énergie')
    await m.type(sec.getByLabel('Description'), 'Cours, exercices et ressources du chapitre.')
    await m.click(sec.getByRole('button', { name: 'Créer', exact: true }), { after: 2500 })
    const res = card('Partager un document')
    await m.type(res.getByLabel('Titre'), 'Thermodynamique — polycopié')
    await res.getByLabel('Type de ressource').selectOption({ label: 'Cours' })
    await m.pause(800)
    // Glisser-déposer : on dépose le fichier sur la zone (même chemin que l'utilisateur, sans la fenêtre système).
    await dropFile(mp, res.locator('button', { hasText: 'Glissez un fichier ici' }), FILE)
    await m.pause(1800)
    await m.click(res.getByRole('button', { name: /Partager|Envoyer|Ajouter|Valider/ }).last(), { after: 3000 })
    const dl = card('Ajouter une échéance')
    await m.type(dl.getByLabel('Titre'), 'Compte rendu de TP')
    await dl.getByLabel("Type d'échéance").selectOption({ label: 'Devoir / DM' })
    const occurrence = dl.getByLabel('Séance concernée')
    await m.moveTo(occurrence)
    await occurrence.selectOption({ index: 1 })
    const sessionDate = await mp.evaluate(() => null)
    void sessionDate
    await dl.getByLabel('Date limite').fill(await nextCourseDate(occurrence))
    await dl.getByLabel('Heure limite').fill('08:00')
    await dl.getByLabel('Exercice associé').selectOption({ label: 'DS — Forces et mouvement' })
    await m.pause(1500)
    await m.click(dl.getByRole('button', { name: "Ajouter l'échéance" }), { after: 3000 })

    // ── 4.5 Le suivi de la classe, dans le respect du consentement ─────────────────────────────────────
    log.mark('4.5 Le suivi de la classe')
    await m.hover(mp.getByText('Analyse pédagogique'), 2000)
    for (const t of ['Actifs (7j)', 'À risque', 'Score semaine']) await m.hover(mp.getByText(t).first(), 2200)
    await m.click(mp.getByRole('button', { name: /Tom Girard/ }), { after: 4500 })
    await m.click(mp.getByRole('button', { name: /Sarah Lopez/ }), { after: 1000 })
    await expect(mp.getByText(/n.a pas encore partagé ses KPI/)).toBeVisible()
    await m.pause(3500)

    // ── 4.6 Côté étudiant, et le signalement ───────────────────────────────────────────────────────────
    log.mark('4.6 Côté étudiant, et le signalement')
    const lea = await mk('lea')
    windows.push(lea)
    await login(lea.d, `lea${DOMAIN}`)
    const l = lea.d
    const lp = l.page
    await l.click(lp.locator('a[href="/classroom"]').first(), { after: 2500 })
    await l.hover(lp.getByText(/Échéances à venir/).first(), 3000)
    await expect(lp.getByText('Compte rendu de TP').first()).toBeVisible()
    await l.hover(lp.getByText('Thermodynamique — polycopié').first(), 3000)
    await l.click(lp.getByRole('button', { name: /Signaler/ }).first(), { after: 2500 })
    await expect(lp.getByText('Signaler ce contenu').first()).toBeVisible()
    await l.pause(3500)
    await l.click(lp.getByRole('button', { name: 'Annuler' }).first(), { after: 1500 })

    // ── 4.7 La modération ──────────────────────────────────────────────────────────────────────────────
    log.mark('4.7 La modération')
    await g.click(gp.locator('a[href="/moderation"]').first(), { after: 2500 })
    await g.hover(gp.getByText('File de traitement'), 2500)
    await g.hover(gp.getByText('Extrait de manuel (scan)').first(), 3000)
    await g.click(gp.getByRole('button', { name: /Examiner/ }).first(), { after: 3000 })
    await g.pause(4000)
    await g.type(gp.getByLabel('Motif de la décision (obligatoire)'), 'Scan de pages entières d\'un manuel : masqué le temps de vérifier les droits.', { delay: 30 })
    await g.click(gp.getByRole('button', { name: /Masquer 30 jours/ }), { after: 3500 })
    log.mark('Fin de la prise')
  } catch (error) {
    // Les fenêtres supplémentaires n'ont pas de « error-context » : on affiche l'écran de la dernière pour diagnostiquer.
    const last = windows.at(-1)
    if (last) console.log(await last.d.page.locator('body').ariaSnapshot().then((t) => t.slice(0, 3500)).catch(() => ''))
    throw error
  } finally {
    for (const w of windows) await w.close()
    log.save(OUT)
    void marks
  }
})
