/**
 * Jeu de données de démonstration (vidéos de démo pour le jury RNCP — voir docs/DEMOS_JURY_RNCP.md).
 *
 * Rejouable : supprime d'abord tout ce qui appartient aux comptes de démo (adresses en
 * `@demo.mymemomaster.local`) puis recrée l'ensemble. Toutes les dates sont calculées à partir
 * d'AUJOURD'HUI : à relancer juste avant chaque tournage.
 *
 * NE FAIT PARTIE d'aucun entrypoint : les seeders de `seeders/` sont rejoués au démarrage de CHAQUE pod
 * (production comprise), ce script-ci ne se lance qu'à la main, jamais en production.
 *
 * Usage (depuis my_memo_master_api) :
 *   npm run seed:demo -- --confirm                       # crée / recrée le jeu de démo
 *   npm run seed:demo -- --confirm --with-today-session  # + une séance de révision planifiée aujourd'hui (plan B vidéo 2)
 *   npm run seed:demo -- --confirm --reset-only          # supprime seulement les données de démo
 *
 * Mot de passe de tous les comptes : variable DEMO_USER_PASSWORD (aucun mot de passe écrit dans le dépôt).
 */

require('dotenv').config({ path: require('node:path').resolve(__dirname, '../../.env') })

const dayjs = require('dayjs')
const bcrypt = require('bcryptjs')
const { Op } = require('sequelize')
const db = require('../models')
const demoUserPassword = require('../helpers/demoUserPassword')
const badgeService = require('../services/Badge.service')

const DEMO_DOMAIN = '@demo.mymemomaster.local'
const ETAB_CODE = 'DEMO01'
const GROUP_CODE = 'TSPEA-DEMO'
const L = String.raw // les formules LaTeX contiennent des « \ »

const ROLE = { ADMIN: 1, ETUDIANT: 2, ENSEIGNANT: 3, GERANT: 4 }

// Mêmes valeurs que DEFAULT_BOXES de services/LeitnerSystem.service.js (intervalles en secondes).
const BOXES = [
  { level: 1, intervall: 86400, color: 0xe40101 },
  { level: 2, intervall: 259200, color: 0xfb9609 },
  { level: 3, intervall: 604800, color: 0x01b207 },
  { level: 4, intervall: 1209600, color: 0x0affce },
  { level: 5, intervall: 2592000, color: 0x001eff }
]

const TODAY = dayjs().startOf('day')
const at = (offsetDays, hour = 12, minute = 0) => TODAY.add(offsetDays, 'day').hour(hour).minute(minute).toDate()
const ymd = (offsetDays) => TODAY.add(offsetDays, 'day').format('YYYY-MM-DD')

// ─── Garde-fous ──────────────────────────────────────────────────────────────

/** Base réellement visée (même règle que models/index.js : PG_HOST renseigné => PostgreSQL, sinon SQLite). */
function describeTarget() {
  return process.env.PG_HOST
    ? `PostgreSQL ${process.env.PG_HOST}:${process.env.PG_PORT || 5432}/${process.env.PG_DB}`
    : `SQLite ${process.env.DB_STORAGE || './db.sqlite'}`
}

function assertSafeEnvironment(args) {
  const env = String(process.env.ENVIRONMENT || '').toLowerCase()
  if (process.env.NODE_ENV === 'production' || ['prod', 'production', 'preprod'].includes(env)) {
    throw new Error('seed-demo refuse de tourner en production / préproduction.')
  }
  console.log(`[seed-demo] Base visée : ${describeTarget()}`)
  if (!args.includes('--confirm')) {
    throw new Error('Ce script SUPPRIME puis recrée les données de démo dans la base ci-dessus. Relancer avec --confirm.')
  }
}

// ─── Nettoyage ───────────────────────────────────────────────────────────────

const ids = (rows, key) => rows.map((r) => r[key])
const inList = (list) => ({ [Op.in]: list })

async function questionsOf(rows, key = 'idQuestion') {
  return ids(rows, key)
}

async function cleanup() {
  const users = await db.User.findAll({ where: { email: { [Op.like]: `%${DEMO_DOMAIN}` } }, attributes: ['userId'], raw: true })
  const userIds = ids(users, 'userId')
  const groups = await db.ClassGroup.findAll({
    where: { [Op.or]: [{ code: GROUP_CODE }, ...(userIds.length ? [{ createdBy: inList(userIds) }] : [])] },
    attributes: ['id'],
    raw: true
  })
  const groupIds = ids(groups, 'id')
  // Tous les établissements « DEMO… » : ceux créés en direct pendant la vidéo 4 (ex. DEMO02) partent aussi.
  const etabs = await db.Etablissement.findAll({ where: { code: { [Op.like]: 'DEMO%' } }, attributes: ['id'], raw: true })
  const etabIds = ids(etabs, 'id')

  if (userIds.length === 0 && groupIds.length === 0 && etabIds.length === 0) return false

  const questionIds = new Set()

  if (userIds.length) {
    // Parcours de révision adaptative
    const runs = await db.AdaptiveRevisionRun.findAll({ where: { userId: inList(userIds) }, attributes: ['id'], raw: true })
    const runIds = ids(runs, 'id')
    await db.LeitnerAttempt.destroy({ where: { [Op.or]: [{ userId: inList(userIds) }, ...(runIds.length ? [{ runId: inList(runIds) }] : [])] } })
    if (runIds.length) {
      await db.AdaptiveRevisionRun.update({ currentStepId: null }, { where: { id: inList(runIds) } })
      await db.AdaptiveRevisionStep.destroy({ where: { runId: inList(runIds) } })
      await db.AdaptiveRevisionRun.destroy({ where: { id: inList(runIds) } })
    }
  }

  if (groupIds.length) {
    const events = await db.CalendarEvent.findAll({ where: { classGroupId: inList(groupIds) }, attributes: ['id'], raw: true })
    const eventIds = ids(events, 'id')
    if (eventIds.length) {
      const occ = await db.EventOccurrence.findAll({ where: { eventId: inList(eventIds) }, attributes: ['id'], raw: true })
      const occIds = ids(occ, 'id')
      if (occIds.length) {
        const deadlines = await db.Deadline.findAll({ where: { occurrenceId: inList(occIds) }, attributes: ['id'], raw: true })
        if (deadlines.length) {
          await db.Reminder.destroy({ where: { entityType: 'deadline', entityId: inList(ids(deadlines, 'id')) } })
        }
        await db.Deadline.destroy({ where: { occurrenceId: inList(occIds) } })
        await db.EventOccurrence.destroy({ where: { id: inList(occIds) } })
      }
      await db.CalendarEvent.destroy({ where: { id: inList(eventIds) } })
    }
    await db.ContentReport.destroy({ where: { classGroupId: inList(groupIds) } })
    await db.ClassGroupSubmission.destroy({ where: { classGroupId: inList(groupIds) } })
    await db.ClassGroupSection.destroy({ where: { classGroupId: inList(groupIds) } })
    await db.ClassGroupResource.destroy({ where: { classGroupId: inList(groupIds) } })
    await db.KpiConsent.destroy({ where: { classGroupId: inList(groupIds) } })
    await db.TestClassGroup.destroy({ where: { classGroupId: inList(groupIds) } })
    await db.Invitation.destroy({ where: { classGroupId: inList(groupIds) } })
    await db.ClassGroupUsers.destroy({ where: { classGroupId: inList(groupIds) } })
  }

  if (userIds.length) {
    // Exercices (séries) et leurs questions
    const tests = await db.Test.findAll({ where: { userId: inList(userIds) }, attributes: ['testId'], raw: true })
    const testIds = ids(tests, 'testId')
    if (testIds.length) {
      const links = await db.TestQuestion.findAll({ where: { idTest: inList(testIds) }, raw: true })
      ;(await questionsOf(links)).forEach((q) => questionIds.add(q))
      await db.Deadline.destroy({ where: { testId: inList(testIds) } })
      await db.TestClassGroup.destroy({ where: { testId: inList(testIds) } })
      await db.TestResult.destroy({ where: { testId: inList(testIds) } })
      await db.TestTag.destroy({ where: { testId: inList(testIds) } })
      await db.TestQuestion.destroy({ where: { idTest: inList(testIds) } })
      await db.RevisionSession.update({ idTest: null }, { where: { idTest: inList(testIds) } })
      await db.Test.destroy({ where: { testId: inList(testIds) } })
    }
    await db.TestResult.destroy({ where: { userId: inList(userIds) } })

    // Systèmes de cartes
    const systems = await db.LeitnerSystem.findAll({ where: { idUser: inList(userIds) }, attributes: ['idSystem'], raw: true })
    const systemIds = ids(systems, 'idSystem')
    await db.LeitnerReviewSession.destroy({ where: { userId: inList(userIds) } })
    await db.PlanConfirmation.destroy({ where: { userId: inList(userIds) } })
    await db.RevisionSession.destroy({ where: { userId: inList(userIds) } })
    if (systemIds.length) {
      const boxes = await db.LeitnerBox.findAll({ where: { idSystem: inList(systemIds) }, attributes: ['idBox'], raw: true })
      const boxIds = ids(boxes, 'idBox')
      if (boxIds.length) {
        const cards = await db.LeitnerCard.findAll({ where: { idBox: inList(boxIds) }, attributes: ['idCard', 'idQuestion'], raw: true })
        cards.forEach((c) => questionIds.add(c.idQuestion))
        const cardIds = ids(cards, 'idCard')
        if (cardIds.length) {
          await db.LeitnerAttempt.destroy({ where: { idCard: inList(cardIds) } }).catch(() => {})
          await db.CardSystem.destroy({ where: { idCard: inList(cardIds) } })
          await db.LeitnerCard.destroy({ where: { idCard: inList(cardIds) } })
        }
        await db.LeitnerBox.destroy({ where: { idBox: inList(boxIds) } })
      }
      const batches = await db.AiGenerationBatch.findAll({ where: { idSystem: inList(systemIds) }, attributes: ['id'], raw: true })
      if (batches.length) await db.AiGeneratedCard.destroy({ where: { idBatch: inList(ids(batches, 'id')) } })
      await db.AiGenerationBatch.destroy({ where: { idSystem: inList(systemIds) } })
      await db.LeitnerSystemTag.destroy({ where: { idSystem: inList(systemIds) } })
      await db.LeitnerSystemsUsers.destroy({ where: { idSystem: inList(systemIds) } })
      await db.LeitnerSystem.destroy({ where: { idSystem: inList(systemIds) } })
    }
    const batchesByUser = await db.AiGenerationBatch.findAll({ where: { userId: inList(userIds) }, attributes: ['id'], raw: true })
    if (batchesByUser.length) await db.AiGeneratedCard.destroy({ where: { idBatch: inList(ids(batchesByUser, 'id')) } })
    await db.AiGenerationBatch.destroy({ where: { userId: inList(userIds) } })
    await db.AiUsageLog.destroy({ where: { userId: inList(userIds) } })

    if (questionIds.size) {
      const qIds = [...questionIds]
      await db.Response.destroy({ where: { idQuestion: inList(qIds) } })
      await db.QuestionSubject.destroy({ where: { idQuestion: inList(qIds) } })
      await db.Question.destroy({ where: { idQuestion: inList(qIds) } })
    }

    // Cartes mentales
    const maps = await db.Diagramme.findAll({ where: { userId: inList(userIds) }, attributes: ['idMindMap'], raw: true })
    const mapIds = ids(maps, 'idMindMap')
    await db.MindMapViewSession.destroy({ where: { userId: inList(userIds) } })
    if (mapIds.length) {
      await db.MindMapTag.destroy({ where: { idMindMap: inList(mapIds) } })
      await db.Diagramme.destroy({ where: { idMindMap: inList(mapIds) } })
    }

    // Whiteboards (zones, objets et règles partent en cascade)
    await db.Whiteboard.destroy({ where: { ownerId: inList(userIds) } })

    // Suivi, gamification, réglages
    await db.Reminder.destroy({ where: { userId: inList(userIds) } })
    await db.StudyPreference.destroy({ where: { userId: inList(userIds) } })
    await db.UserBadge.destroy({ where: { userId: inList(userIds) } })
    await db.UserActivityDay.destroy({ where: { userId: inList(userIds) } })
    await db.UserGamificationSettings.destroy({ where: { userId: inList(userIds) } })
    await db.UserKpiAlertSettings.destroy({ where: { userId: inList(userIds) } })
    await db.UserOnboardingState.destroy({ where: { userId: inList(userIds) } })
    await db.UserOAuthAccount.destroy({ where: { userId: inList(userIds) } })
    await db.KpiConsent.destroy({ where: { [Op.or]: [{ studentId: inList(userIds) }, { teacherId: inList(userIds) }] } })
    await db.AuditLog.destroy({ where: { actorId: inList(userIds) } })
  }

  if (groupIds.length) await db.ClassGroup.destroy({ where: { id: inList(groupIds) } })

  if (etabIds.length) {
    await db.Etablissement.update({ holidayScheduleId: null }, { where: { id: inList(etabIds) } })
    await db.Invitation.destroy({ where: { etablissementId: inList(etabIds) } })
    await db.HolidaySchedule.destroy({ where: { etablissementId: inList(etabIds) } })
    await db.Etablissement.destroy({ where: { id: inList(etabIds) } })
  }

  if (userIds.length) await db.User.destroy({ where: { userId: inList(userIds) } })
  return true
}

// ─── Fabriques ───────────────────────────────────────────────────────────────

async function createUser({ key, name, roleId, keepTwoFactor = false }, passwordHash) {
  return db.User.create({
    email: `${key}${DEMO_DOMAIN}`,
    name,
    roleId,
    password: passwordHash,
    hasValidatedEmail: true,
    // Les rôles 1 et 4 ont la double authentification obligatoire (voir README du script) ;
    // les autres comptes s'en passent pour garder les prises fluides.
    twoFactorEnabled: keepTwoFactor,
    createdAt: at(-40),
    updatedAt: at(-40)
  })
}

async function subjectByName(name) {
  const [subject] = await db.Subject.findOrCreate({ where: { name }, defaults: { name } })
  return subject
}

/**
 * Crée un système de cartes complet. `cards` : { q, a } (réponse libre) ou { q, options, correct } (QCM),
 * + `box` (1-5) et `due` (carte à réviser maintenant).
 */
async function createSystem({ userId, name, subjectId, cards }) {
  const system = await db.LeitnerSystem.create({ name, idUser: userId, subjectId })
  const boxes = {}
  for (const box of BOXES) boxes[box.level] = await db.LeitnerBox.create({ ...box, idSystem: system.idSystem })

  for (const [index, card] of cards.entries()) {
    const isMcq = Array.isArray(card.options)
    const question = await db.Question.create({
      questionPosition: index + 1,
      statement: card.q,
      type: isMcq ? 'mcq' : 'open',
      content: isMcq ? { options: card.options.map((text, i) => ({ text, correct: i === card.correct })) } : null
    })
    if (!isMcq) await db.Response.create({ content: card.a, correction: true, idQuestion: question.idQuestion })

    const box = boxes[card.box]
    const intervalMs = box.intervall * 1000
    const reviewed = card.box > 1 || index % 3 === 0
    const lastReview = reviewed ? new Date(Date.now() - intervalMs - 3600 * 1000) : null
    const next = card.due ? new Date(Date.now() - (2 + (index % 5)) * 3600 * 1000) : new Date(Date.now() + intervalMs * 0.6)
    await db.LeitnerCard.create({
      idQuestion: question.idQuestion,
      idBox: box.idBox,
      next_review_at: next,
      last_review_at: lastReview,
      review_count: reviewed ? card.box + 1 : 0,
      correct_count: reviewed ? card.box : 0,
      incorrect_count: reviewed ? 1 : 0
    })
    // Pas d'écriture dans la table de jointure `cardSystems` : l'application ne l'alimente pas (la carte appartient
    // au système par sa boîte) et son schéma diffère selon les bases (createdAt NOT NULL en dev issu de `sync`).
  }
  return system
}

/** Répartit les cartes dans les boîtes selon un motif, et marque `dueCount` cartes comme à réviser. */
function withBoxes(list, boxPattern, dueCount) {
  return list.map((card, i) => ({ ...card, box: boxPattern[i % boxPattern.length], due: i < dueCount }))
}

/**
 * Exercice (série) : `questions` au format { type, statement, content }.
 * `content` suit le schéma de diagrams/exercices_types_correction.md.
 */
async function createTest({ userId, subjectId, name, questions, createdAt }) {
  const test = await db.Test.create({ userId, subjectId, name, createdAt, updatedAt: createdAt })
  for (const [index, q] of questions.entries()) {
    const question = await db.Question.create({ questionPosition: index + 1, statement: q.statement, type: q.type, content: q.content })
    await db.TestQuestion.create({ idTest: test.testId, idQuestion: question.idQuestion })
  }
  return test
}

const node = (id, label, x, y, extra = {}) => ({
  id,
  label,
  type: 'text',
  content: extra.content ?? '',
  mastery: extra.mastery ?? 'medium',
  zoneId: null,
  // Fond bleu foncé du thème (le titre et le contenu d'un nœud sont en clair : un fond clair les rendrait illisibles)
  style: { primaryColor: extra.color ?? '#1E3A8A', shape: 'bubble', width: 220, height: 120, fontSize: 14, textColor: '#eef2ff' },
  layout: { x, y },
  collapsed: false,
  meta: { isSubject: !!extra.isSubject, order: extra.order ?? 1 }
})

function buildMindMap(title, rootLabel, children) {
  const nodes = { root: node('root', rootLabel, 450, 330, { isSubject: true, order: 0, mastery: 'undefined' }) }
  const links = []
  children.forEach((child, i) => {
    const id = `n${i + 1}`
    const angle = (Math.PI * 2 * i) / children.length - Math.PI / 2
    nodes[id] = node(id, child.label, Math.round(450 + 300 * Math.cos(angle)), Math.round(330 + 220 * Math.sin(angle)), {
      content: child.content,
      mastery: child.mastery,
      order: i + 1
    })
    links.push({ id: `l${i + 1}`, from: 'root', to: id, type: child.type || 'composition', direction: 'forward' })
  })
  return {
    id: `demo-${title}`,
    title,
    subjectNodeId: 'root',
    disciplineIds: [],
    zones: [],
    nodes,
    links,
    history: { stack: [], index: -1 },
    updatedAt: new Date().toISOString()
  }
}

// Carte « Les forces — synthèse » : la même que celle construite à l'écran dans la vidéo 1 (pesanteur et sa loi P = m·g
// avec les grandeurs m et g, 2e loi de Newton, relation fondamentale, graphique, énergie cinétique). Couleurs du thème
// par défaut de l'éditeur (fond bleu foncé, texte clair : contraste élevé) ; positions relatives au nœud central.
function buildForcesMindMap() {
  const ROOT = { x: 450, y: 330 }
  const base = (id, label, dx, dy, extra = {}) => ({
    id,
    label,
    type: 'text',
    kinds: [],
    content: '',
    mastery: 'medium',
    idCard: null,
    idSystem: null,
    zoneId: null,
    style: { primaryColor: '#1E3A8A', shape: 'bubble', width: 220, height: 120, textColor: '#eef2ff', fontSize: 14, ...extra.style },
    layout: { x: ROOT.x + dx, y: ROOT.y + dy },
    collapsed: false,
    ...extra.fields,
    meta: { isSubject: !!extra.isSubject, parentId: extra.parent || null, order: extra.order ?? 1 }
  })
  const text = (id, label, body, dx, dy, parent, mastery) => base(id, label, dx, dy, { parent, fields: { content: body, mastery } })
  const formula = (id, label, latex, dx, dy, parent) => base(id, label, dx, dy, { parent, fields: { type: 'formula', content: latex } })
  const quantity = (id, symbol, value, unit, dx, dy, parent) =>
    base(id, symbol, dx, dy, { parent, fields: { type: 'quantity', content: '', quantity: { symbol, value, unit } } })
  const graph = (id, label, latex, dx, dy, parent) =>
    base(id, label, dx, dy, {
      parent,
      style: { width: 340, height: 300 },
      fields: { type: 'graph', content: latex, graph: { xMin: -10, xMax: 10, yMin: -6, yMax: 6, params: { a: 0.8 }, mode: 'plot' } }
    })
  const nodes = {}
  const add = (n) => { nodes[n.id] = n }
  add({ ...base('root', 'Forces et mouvement', 0, 0, { isSubject: true, order: 0 }), mastery: 'undefined', content: '' })
  add(text('pesanteur', 'Pesanteur', 'Attraction exercée par la Terre sur un objet', -420, -360, 'root', 'high'))
  add(formula('loiPesanteur', 'Loi de la pesanteur', 'P=m\\cdot g', -100, -360, 'pesanteur'))
  add(quantity('masse', 'm', 5, 'kg', 170, -360, 'loiPesanteur'))
  add(quantity('g', 'g', 9.81, 'm.s^-2', 170, -190, 'loiPesanteur'))
  add(text('newton', '2e loi de Newton', 'Somme des forces = masse × accélération', 440, -130, 'root', 'medium'))
  add(formula('relation', 'Relation fondamentale', 'F=m\\cdot a', 440, 60, 'newton'))
  add(graph('trajectoire', 'Position en fonction du temps', 'y=\\frac{1}{2}a x^{2}', 500, 300, 'newton'))
  add(text('energie', 'Énergie cinétique', "Énergie d'un objet en mouvement", -440, 120, 'root', 'medium'))
  add(formula('loiEnergie', "Formule de l'énergie", 'E_{c}=\\frac{1}{2}\\cdot m\\cdot v^{2}', -440, 330, 'energie'))
  const link = (id, from, to, type = 'appartenance') => ({ id, from, to, type, direction: 'forward' })
  const links = [
    link('l1', 'root', 'pesanteur'), link('l2', 'pesanteur', 'loiPesanteur'),
    link('l3', 'loiPesanteur', 'masse', 'calcul'), link('l4', 'loiPesanteur', 'g', 'calcul'),
    link('l5', 'root', 'newton'), link('l6', 'newton', 'relation'), link('l7', 'newton', 'trajectoire'),
    link('l8', 'root', 'energie'), link('l9', 'energie', 'loiEnergie')
  ]
  return {
    id: 'demo-Les forces — synthèse',
    title: 'Les forces — synthèse',
    subjectNodeId: 'root',
    disciplineIds: [],
    zones: [],
    nodes,
    links,
    history: { stack: [], index: -1 },
    updatedAt: new Date().toISOString()
  }
}

// ─── Contenus ────────────────────────────────────────────────────────────────

const PHYSIQUE_CARDS = [
  { q: 'Énoncer la deuxième loi de Newton.', a: L`Dans un référentiel galiléen, la somme des forces extérieures est égale au produit de la masse par l'accélération : $\sum \vec{F} = m\,\vec{a}$` },
  { q: 'Quelle est l\'unité de la force dans le Système international ?', a: 'Le newton (N).' },
  { q: 'Donner l\'expression du poids d\'un objet de masse $m$.', a: L`$P = m \times g$` },
  { q: 'Quelle est la valeur de $g$ à la surface de la Terre ?', a: L`$g = 9{,}81\ \text{N/kg}$` },
  { q: 'Énoncer le principe d\'inertie.', a: 'Si la somme des forces extérieures est nulle, le centre d\'inertie est au repos ou en mouvement rectiligne uniforme.' },
  { q: 'Quelle différence y a-t-il entre masse et poids ?', a: 'La masse (en kg) est invariable ; le poids (en N) est une force qui dépend du lieu.' },
  { q: 'Donner l\'expression de l\'énergie cinétique.', a: L`$E_c = \frac{1}{2} m v^2$` },
  { q: 'Dans quelle unité s\'exprime l\'énergie ?', a: 'Le joule (J).' },
  { q: 'Que dit la troisième loi de Newton ?', a: L`Les actions réciproques sont égales et opposées : $\vec{F}_{A/B} = -\vec{F}_{B/A}$` },
  { q: 'Qu\'est-ce qu\'une chute libre ?', a: 'Un mouvement où le système n\'est soumis qu\'à son poids.' },
  { q: 'Quelle est la vitesse après $t$ secondes d\'une chute libre sans vitesse initiale ?', a: L`$v = g\,t$` },
  { q: 'Qu\'est-ce qu\'un référentiel galiléen ?', a: 'Un référentiel dans lequel le principe d\'inertie est vérifié.' },
  { q: 'Un objet de 2 kg subit une force résultante de 10 N. Quelle est son accélération ?', a: L`$a = \frac{F}{m} = 5\ \text{m/s}^2$` },
  { q: 'Calculer le poids d\'un objet de 5 kg sur Terre.', a: 'Environ 49 N.' },
  { q: 'Quelles sont la direction et le sens du poids ?', a: 'Vertical, dirigé vers le centre de la Terre.' },
  { q: 'Quelle est l\'énergie cinétique d\'une masse de 2 kg à 3 m/s ?', a: L`$E_c = \frac{1}{2} \times 2 \times 3^2 = 9\ \text{J}$` },
  { q: 'Quelle est l\'unité de l\'accélération ?', options: ['m/s', 'm/s²', 'N', 'J'], correct: 1 },
  { q: 'Si la somme des forces est nulle, le mouvement est…', options: ['rectiligne uniforme ou au repos', 'uniformément accéléré', 'circulaire', 'impossible à dire'], correct: 0 },
  { q: 'Par rapport à la Terre, le poids d\'un objet sur la Lune est…', options: ['plus fort', 'identique', 'plus faible', 'nul'], correct: 2 },
  { q: 'Qui a formulé les trois lois du mouvement ?', options: ['Galilée', 'Newton', 'Einstein', 'Kepler'], correct: 1 },
  { q: 'Qu\'est-ce que le travail d\'une force ?', a: 'Le produit scalaire de la force par le déplacement de son point d\'application.' },
  { q: 'Quelle relation lie force et accélération ?', a: 'Elles sont proportionnelles, de même direction et de même sens (à masse constante).' },
  { q: 'Pourquoi un astronaute en orbite semble-t-il en apesanteur ?', a: 'Il est en chute libre permanente autour de la Terre, comme son vaisseau.' },
  { q: 'Citer deux exemples de forces de contact.', a: 'La réaction du support et les frottements.' }
]

const MATHS_CARDS = [
  { q: 'Dérivée de $x^n$ ?', a: L`$n x^{n-1}$` },
  { q: 'Dérivée de $e^x$ ?', a: L`$e^x$` },
  { q: L`Dérivée de $\ln x$ ?`, a: L`$\frac{1}{x}$` },
  { q: L`Dérivée de $\sin x$ ?`, a: L`$\cos x$` },
  { q: L`Dérivée de $\cos x$ ?`, a: L`$-\sin x$` },
  { q: L`Dérivée d'un produit $u \times v$ ?`, a: L`$u'v + uv'$` },
  { q: L`Dérivée d'un quotient $\frac{u}{v}$ ?`, a: L`$\frac{u'v - uv'}{v^2}$` },
  { q: 'Dérivée d\'une constante ?', a: '0' },
  { q: L`Dérivée de $\sqrt{x}$ ?`, a: L`$\frac{1}{2\sqrt{x}}$` },
  { q: 'Que représente $f\'(a)$ graphiquement ?', a: 'Le coefficient directeur de la tangente à la courbe au point d\'abscisse $a$.' },
  { q: 'Équation de la tangente en $a$ ?', a: L`$y = f'(a)(x-a) + f(a)$` },
  { q: 'Si $f\' > 0$ sur un intervalle, que dit-on de $f$ ?', a: 'Elle est strictement croissante sur cet intervalle.' },
  { q: 'Dérivée de $3x^2 + 2x$ ?', a: '$6x + 2$' },
  { q: L`Dérivée de $\frac{1}{x}$ ?`, a: L`$-\frac{1}{x^2}$` },
  { q: 'Que vaut $f\'$ en un extremum local ?', a: '0' },
  { q: 'Dérivée de $(3x+1)^2$ ?', a: '$6(3x+1)$' }
]

const ANGLAIS_CARDS = [
  { q: 'Traduire : « un billet d\'avion »', a: 'a plane ticket' },
  { q: 'Traduire : « la valise »', a: 'the suitcase' },
  { q: 'Traduire : « retardé »', a: 'delayed' },
  { q: 'Traduire : « l\'embarquement »', a: 'boarding' },
  { q: 'Traduire : « un séjour »', a: 'a stay' },
  { q: 'Traduire : « réserver »', a: 'to book' },
  { q: 'Traduire : « la douane »', a: 'customs' },
  { q: 'Traduire : « une escale »', a: 'a stopover' },
  { q: 'Traduire : « louer une voiture »', a: 'to rent a car' },
  { q: 'Traduire : « l\'hébergement »', a: 'accommodation' },
  { q: 'Traduire : « un guide touristique »', a: 'a guidebook' },
  { q: 'Traduire : « le décalage horaire »', a: 'jet lag' }
]

const forcesQuestions = () => [
  { type: 'open', statement: 'Énoncer la deuxième loi de Newton.', content: { correct_answer: L`Dans un référentiel galiléen, $\sum \vec{F} = m\,\vec{a}$` } },
  { type: 'mcq', statement: 'Quelle est l\'unité du poids ?', content: { options: [{ text: 'kg', correct: false }, { text: 'N', correct: true }, { text: 'J', correct: false }] } },
  { type: 'fill_blank', statement: 'Compléter la phrase.', content: { template: 'Le poids est une {{0}} verticale, dirigée vers le {{1}} de la Terre.', blanks: ['force', 'centre'] } },
  { type: 'reorder', statement: 'Remettre la phrase dans l\'ordre.', content: { fragments: ['la', 'masse', 'est', 'invariable'] } }
]

const derivQuestions = () => [
  { type: 'open', statement: L`Dérivée de $x^3$ ?`, content: { correct_answer: L`$3x^2$` } },
  { type: 'mcq', statement: L`Dérivée de $e^x$ ?`, content: { options: [{ text: L`$xe^{x-1}$`, correct: false }, { text: L`$e^x$`, correct: true }, { text: L`$e$`, correct: false }] } },
  { type: 'fill_blank', statement: 'Compléter.', content: { template: 'La dérivée d\'une constante vaut {{0}}.', blanks: ['0'] } }
]

const vocabQuestions = () => [
  { type: 'open', statement: 'Traduire : « un billet »', content: { correct_answer: 'a ticket' } },
  { type: 'mcq', statement: 'Que signifie « delayed » ?', content: { options: [{ text: 'annulé', correct: false }, { text: 'retardé', correct: true }, { text: 'complet', correct: false }] } },
  { type: 'reorder', statement: 'Remettre la phrase dans l\'ordre.', content: { fragments: ['I', 'would', 'like', 'to', 'book', 'a', 'room'] } }
]

// ─── Seed ────────────────────────────────────────────────────────────────────

async function seed({ withTodaySession }) {
  const passwordHash = await bcrypt.hash(demoUserPassword(), 10)

  // — Comptes —
  const admin = await createUser({ key: 'admin', name: 'Admin Démo', roleId: ROLE.ADMIN, keepTwoFactor: true }, passwordHash)
  const gerante = await createUser({ key: 'gerante', name: 'Claire Dupont (gérante)', roleId: ROLE.GERANT, keepTwoFactor: true }, passwordHash)
  const martin = await createUser({ key: 'martin', name: 'M. Martin', roleId: ROLE.ENSEIGNANT }, passwordHash)
  const lea = await createUser({ key: 'lea', name: 'Léa Bernard', roleId: ROLE.ETUDIANT }, passwordHash)
  const leaVierge = await createUser({ key: 'lea.creation', name: 'Léa Bernard', roleId: ROLE.ETUDIANT }, passwordHash)
  const ines = await createUser({ key: 'ines', name: 'Inès Moreau', roleId: ROLE.ETUDIANT }, passwordHash)
  const karim = await createUser({ key: 'karim', name: 'Karim Benali', roleId: ROLE.ETUDIANT }, passwordHash)
  const sarah = await createUser({ key: 'sarah', name: 'Sarah Lopez', roleId: ROLE.ETUDIANT }, passwordHash)
  const tom = await createUser({ key: 'tom', name: 'Tom Girard', roleId: ROLE.ETUDIANT }, passwordHash)
  const everyone = [admin, gerante, martin, lea, leaVierge, ines, karim, sarah, tom]

  for (const user of everyone) {
    await db.UserOnboardingState.create({ userId: user.userId, tourSeen: user !== leaVierge, checklist: {} })
  }

  // — Matières —
  const physique = await subjectByName('Physique-Chimie')
  const maths = await subjectByName('Mathématiques')
  const anglais = await subjectByName('Anglais')

  // — Établissement, vacances, classe —
  const etab = await db.Etablissement.create({ name: 'Lycée Démo Jean-Moulin', code: ETAB_CODE, adminId: gerante.userId })
  const holidays = await db.HolidaySchedule.create({
    name: 'Vacances Lycée Démo',
    zone: null,
    etablissementId: etab.id,
    periods: [{ label: 'Vacances de démonstration', startDate: ymd(12), endDate: ymd(19) }]
  })
  await etab.update({ holidayScheduleId: holidays.id })
  const onHoliday = (offset) => offset >= 12 && offset <= 19

  const group = await db.ClassGroup.create({
    name: 'Terminale Spé A — Démo',
    description: 'Classe de démonstration (physique-chimie).',
    createdBy: gerante.userId,
    level: 'Terminale',
    code: GROUP_CODE
  })
  await db.ClassGroupUsers.create({ classGroupId: group.id, userId: martin.userId, role: 'teacher' })
  for (const student of [lea, ines, karim, sarah, tom]) {
    await db.ClassGroupUsers.create({ classGroupId: group.id, userId: student.userId, role: 'student' })
  }

  // — Léa : disponibilités et réglages —
  await db.StudyPreference.create({ userId: lea.userId, days: [1, 2, 3, 4, 5], startTime: '17:00', endTime: '20:00', sessionMinutes: 25, maxPerDay: 2 })
  await db.UserGamificationSettings.create({
    userId: lea.userId,
    showcaseCodes: [],
    dailyGoalCards: 10,
    dailyGoalExercises: 1,
    streakReminderEnabled: false, // évite la notification de 18 h pendant une prise
    badgesVisibleToTeachers: true,
    timezone: 'Europe/Paris'
  })

  // — Léa : systèmes de cartes (assez de cartes dues pour une vraie séance) —
  const sysPhysique = await createSystem({ userId: lea.userId, name: 'Physique — Mécanique', subjectId: physique.subjectId, cards: withBoxes(PHYSIQUE_CARDS, [1, 1, 2, 1, 3, 2, 4, 1, 5, 2], 14) })
  const sysMaths = await createSystem({ userId: lea.userId, name: 'Maths — Dérivées', subjectId: maths.subjectId, cards: withBoxes(MATHS_CARDS, [1, 2, 1, 3, 2, 4], 8) })
  const sysAnglais = await createSystem({ userId: lea.userId, name: 'Anglais — Voyage', subjectId: anglais.subjectId, cards: withBoxes(ANGLAIS_CARDS, [1, 2, 3, 1, 4], 5) })

  // — Léa : exercices personnels —
  const t1 = await createTest({ userId: lea.userId, subjectId: physique.subjectId, name: 'Forces et mouvement', questions: forcesQuestions(), createdAt: at(-25) })
  const t2 = await createTest({ userId: lea.userId, subjectId: maths.subjectId, name: 'Dérivées — bases', questions: derivQuestions(), createdAt: at(-22) })
  const t3 = await createTest({ userId: lea.userId, subjectId: anglais.subjectId, name: 'Vocabulaire du voyage', questions: vocabQuestions(), createdAt: at(-14) })
  const results = [
    [t1, -20, 2, 4], [t1, -9, 3, 4], [t1, -3, 3, 4],
    [t2, -18, 2, 3], [t2, -11, 2, 3], [t2, -5, 3, 3], // 3/3 : badge « Score parfait »
    [t3, -8, 2, 3]
  ]
  for (const [test, offset, score, total] of results) {
    await db.TestResult.create({ testId: test.testId, userId: lea.userId, score, total, completedAt: at(offset, 18, 10), durationSeconds: 180 + total * 25 })
  }

  // — Léa : cartes mentales + consultations —
  const mapForces = await db.Diagramme.create({
    mmName: 'Les forces — synthèse',
    userId: lea.userId,
    subjectId: physique.subjectId,
    mindMapJson: buildForcesMindMap()
  })
  const mapDeriv = await db.Diagramme.create({
    mmName: 'Dérivées usuelles',
    userId: lea.userId,
    subjectId: maths.subjectId,
    mindMapJson: buildMindMap('Dérivées usuelles', 'Dérivation', [
      { label: 'Puissances', content: L`$(x^n)' = n x^{n-1}$`, mastery: 'high' },
      { label: 'Exponentielle', content: L`$(e^x)' = e^x$`, mastery: 'high' },
      { label: 'Produit', content: L`$(uv)' = u'v + uv'$`, mastery: 'medium' },
      { label: 'Quotient', content: L`$\left(\frac{u}{v}\right)' = \frac{u'v - uv'}{v^2}$`, mastery: 'low' }
    ])
  })
  // Systèmes liés à leur carte mentale : le parcours de révision guidé peut alors ouvrir la carte (« nouveau chapitre »,
  // remédiation après des réponses fausses).
  await sysPhysique.update({ idMindMap: mapForces.idMindMap })
  await sysMaths.update({ idMindMap: mapDeriv.idMindMap })
  for (const [map, offset, seconds] of [[mapForces, -15, 240], [mapForces, -8, 300], [mapDeriv, -6, 180], [mapForces, -2, 360], [mapDeriv, -10, 150]]) {
    await db.MindMapViewSession.create({ userId: lea.userId, idMindMap: map.idMindMap, durationSeconds: seconds, viewedAt: at(offset, 19, 0) })
  }

  // — Léa : sessions de cartes. Série en cours : hier et les 10 jours précédents, un jour de grâce, puis des jours épars.
  // Total = 92 cartes : le badge « 100 cartes revues » tombe après 8 cartes de plus (mini-session de la vidéo 3).
  const sessionPlan = []
  for (let d = 1; d <= 11; d++) sessionPlan.push([d, 6])
  ;[13, 14, 16, 18, 20, 22, 24].forEach((d, i) => sessionPlan.push([d, i < 5 ? 4 : 3]))
  // L'anglais n'est révisé que dans les sessions les plus anciennes (≥ 7 jours) : c'est la matière « délaissée » qui
  // alimente le « Défi du jour » de l'accueil (vidéo 3). Sans cela, aucune matière n'est délaissée et le défi n'apparaît pas.
  const ANGLAIS_SESSIONS = new Set([9, 14, 16])
  const leaSystems = [sysPhysique, sysPhysique, sysMaths, sysPhysique, sysMaths]
  for (const [i, [daysAgo, cards]] of sessionPlan.entries()) {
    await db.LeitnerReviewSession.create({
      userId: lea.userId,
      idSystem: (ANGLAIS_SESSIONS.has(i) ? sysAnglais : leaSystems[i % leaSystems.length]).idSystem,
      cardsReviewed: cards,
      durationSeconds: 60 + cards * 40,
      completed: true,
      completedAt: at(-daysAgo, 18, 30)
    })
  }

  // — Classe : exercices de l'enseignant, cours, examen, échéances —
  const c0 = await createTest({ userId: martin.userId, subjectId: physique.subjectId, name: 'Contrôle 1 — Cinématique', questions: forcesQuestions(), createdAt: at(-30) })
  const c1 = await createTest({ userId: martin.userId, subjectId: physique.subjectId, name: 'DS — Forces et mouvement', questions: forcesQuestions(), createdAt: at(-5) })
  await db.TestClassGroup.bulkCreate([{ testId: c0.testId, classGroupId: group.id }, { testId: c1.testId, classGroupId: group.id }])

  const courseEvent = await db.CalendarEvent.create({
    name: 'Cours de physique-chimie',
    description: 'Mardi et jeudi matin.',
    type: 'cours',
    classGroupId: group.id,
    createdBy: martin.userId,
    recurrenceMode: 'manual'
  })
  const courseOccurrences = []
  for (let offset = -14; offset <= 28; offset++) {
    const weekday = TODAY.add(offset, 'day').day()
    if ((weekday === 2 || weekday === 4) && !onHoliday(offset)) {
      courseOccurrences.push(await db.EventOccurrence.create({ eventId: courseEvent.id, date: ymd(offset), startTime: '08:00:00', endTime: '10:00:00' }))
    }
  }
  const examEvent = await db.CalendarEvent.create({
    name: 'DS Mécanique',
    type: 'examen',
    classGroupId: group.id,
    createdBy: martin.userId,
    recurrenceMode: 'manual'
  })
  const examOccurrence = await db.EventOccurrence.create({ eventId: examEvent.id, date: ymd(6), startTime: '08:00:00', endTime: '10:00:00' })
  await db.Deadline.create({
    name: 'DS Mécanique',
    type: 'ds',
    description: 'Chapitres 1 à 3.',
    occurrenceId: examOccurrence.id,
    dueDate: ymd(6),
    dueTime: '08:00:00',
    testId: c1.testId,
    createdBy: martin.userId
  })
  const homeworkOccurrence = courseOccurrences.find((o) => o.date >= ymd(3))
  if (homeworkOccurrence) {
    await db.Deadline.create({
      name: 'Compte rendu de TP — chute libre',
      type: 'devoir',
      occurrenceId: homeworkOccurrence.id,
      dueDate: homeworkOccurrence.date,
      dueTime: '08:00:00',
      createdBy: martin.userId
    })
  }

  await db.ClassGroupSection.create({ classGroupId: group.id, createdBy: martin.userId, title: 'Chapitre 3 — Forces et mouvement', type: 'section', description: 'Cours, exercices et ressources du chapitre.' })
  const resource = await db.ClassGroupResource.create({
    classGroupId: group.id,
    createdBy: martin.userId,
    title: 'Extrait de manuel (scan)',
    type: 'autre',
    description: 'Scan de plusieurs pages d\'un manuel scolaire.',
    url: 'https://example.invalid/demo/extrait-manuel.pdf',
    originalName: 'extrait-manuel.pdf',
    mimeType: 'application/pdf'
  })
  await db.ContentReport.create({
    contentType: 'resource',
    contentId: resource.id,
    classGroupId: group.id,
    reporterId: tom.userId,
    authorId: martin.userId,
    reason: 'copyright',
    comment: 'Ce scan reproduit plusieurs pages entières d\'un manuel : à vérifier côté droits d\'auteur.',
    status: 'pending',
    contentSnapshot: { title: resource.title, type: resource.type, description: resource.description, url: resource.url, originalName: resource.originalName, mimeType: resource.mimeType }
  })

  // — Autres étudiants de la classe : profils contrastés pour l'analyse de l'enseignant —
  const profiles = [
    { user: ines, c0: [-9, 4, 4], sessions: [1, 2, 3, 4, 6, 7, 9, 10, 12], consent: true },
    { user: karim, c0: [-9, 2, 4], sessions: [2, 5, 11, 15], consent: true },
    { user: sarah, c0: [-9, 3, 4], sessions: [3, 8, 13], consent: false }, // ne partage pas : n'apparaît pas dans l'analyse
    { user: tom, c0: [-9, 1, 4], sessions: [16, 19], consent: true } // peu actif, notes basses : « à risque »
  ]
  for (const profile of profiles) {
    const system = await createSystem({ userId: profile.user.userId, name: 'Physique — Révisions', subjectId: physique.subjectId, cards: withBoxes(PHYSIQUE_CARDS.slice(0, 8), [1, 2, 3], 3) })
    for (const daysAgo of profile.sessions) {
      await db.LeitnerReviewSession.create({ userId: profile.user.userId, idSystem: system.idSystem, cardsReviewed: 6, durationSeconds: 300, completed: true, completedAt: at(-daysAgo, 19, 0) })
    }
    const [offset, score, total] = profile.c0
    await db.TestResult.create({ testId: c0.testId, userId: profile.user.userId, score, total, completedAt: at(offset, 10, 0), durationSeconds: 420 })
    if (profile.consent) {
      await db.KpiConsent.create({ studentId: profile.user.userId, teacherId: martin.userId, classGroupId: group.id, subjectId: null, grantedAt: at(-20) })
    }
  }
  await db.TestResult.create({ testId: c0.testId, userId: lea.userId, score: 3, total: 4, completedAt: at(-9, 10, 0), durationSeconds: 400 })
  await db.KpiConsent.create({ studentId: lea.userId, teacherId: martin.userId, classGroupId: group.id, subjectId: null, grantedAt: at(-20) })

  // — Plan B de la vidéo 2 : une séance déjà planifiée aujourd'hui —
  if (withTodaySession) {
    await db.RevisionSession.create({
      name: 'Révision — Physique, mécanique',
      description: 'Séance de démonstration.',
      date: ymd(0),
      startTime: '18:00:00',
      endTime: '18:30:00',
      isDone: false,
      userId: lea.userId,
      idSystem: sysPhysique.idSystem,
      idTest: t1.testId
    })
  }

  // — Badges et jours d'activité reconstruits depuis l'historique (idempotent, marqués « vus ») —
  for (const student of [lea, ines, karim, sarah, tom]) await badgeService.backfill(student.userId)

  return { accounts: everyone, counts: { cardsLea: PHYSIQUE_CARDS.length + MATHS_CARDS.length + ANGLAIS_CARDS.length, cardsReviewedLea: sessionPlan.reduce((n, [, c]) => n + c, 0) } }
}

// ─── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const args = process.argv.slice(2)
  assertSafeEnvironment(args)
  await db.instance.authenticate()

  const removed = await cleanup()
  console.log(removed ? '[seed-demo] Données de démo précédentes supprimées.' : '[seed-demo] Aucune donnée de démo à supprimer.')
  if (args.includes('--reset-only')) return

  const { accounts, counts } = await seed({ withTodaySession: args.includes('--with-today-session') })
  console.log(`[seed-demo] Jeu de démo créé le ${TODAY.format('YYYY-MM-DD')} (${counts.cardsLea} cartes pour Léa, ${counts.cardsReviewedLea} cartes déjà revues).`)
  console.log('[seed-demo] Comptes (mot de passe : valeur de DEMO_USER_PASSWORD) :')
  for (const user of accounts) console.log(`  - ${user.email.padEnd(40)} ${user.name}`)
}

main()
  .catch((err) => {
    console.error('[seed-demo] Erreur :', err?.message || err)
    process.exitCode = 1
  })
  .finally(() => db.instance.close())
