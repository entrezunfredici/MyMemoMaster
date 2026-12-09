// Tests fonctionnels de StudyPlanner.service : disponibilités et propositions de séances.
// Base SQLite en mémoire, couches réelles. Seules les échéances (DeadlineService) sont simulées au besoin.
// Date de référence : lundi 2026-12-07 (horizon de 7 jours : du 12-07 au 12-13).

process.env.AUTH_JWT_SECRET = 'test-secret'
process.env.NODE_ENV = 'test'
process.env.DB_STORAGE = ':memory:'

jest.mock('../../jobs/fifo.cron', () => ({ startFifoCron: jest.fn() }))
jest.mock('../../jobs/reminder.worker', () => ({ startReminderWorker: jest.fn() }))
jest.mock('../../jobs/reminder.queue', () => ({ getReminderQueue: jest.fn(), closeReminderQueue: jest.fn() }))
jest.mock('../../jobs/kpiAlert.cron', () => ({ startKpiAlertCron: jest.fn() }))
jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))

const db = require('../../models')
const planner = require('../../services/StudyPlanner.service')
const DeadlineService = require('../../services/Deadline.service')
const logger = require('../../helpers/logger')

const MONDAY = '2026-12-07'
const MORNING = { date: MONDAY, time: '08:00' }
const DAY = 86400
const INTERVALS = [1, 3, 7, 14, 30].map((d) => d * DAY)
const FAR_FUTURE = new Date('2027-06-01T10:00:00')

let userId
let questionId

/** Crée un système de 5 boîtes ; `cards` = [{ level, due? }], due absent = jamais révisée (due aujourd'hui). */
async function makeSystem({ name, subjectId = null, cards = [] }) {
  const system = await db.LeitnerSystem.create({ name, idUser: userId, subjectId })
  const boxes = await db.LeitnerBox.bulkCreate(
    INTERVALS.map((intervall, i) => ({ level: i + 1, intervall, color: 100000 * (i + 1), idSystem: system.idSystem })),
    { returning: true }
  )
  const byLevel = Object.fromEntries(boxes.map((b) => [b.level, b]))
  for (const card of cards) {
    await db.LeitnerCard.create({
      idQuestion: questionId,
      idBox: byLevel[card.level].idBox,
      fifo: true,
      next_review_at: card.due || null
    })
  }
  return system
}
const nCards = (n, level = 1, due) => Array.from({ length: n }, () => ({ level, due }))

beforeAll(async () => {
  await db.syncModels({ force: true })
  const role = await db.Role.create({ name: 'Étudiant' })
  const user = await db.User.create({
    name: 'Planner',
    email: 'planner@test.fr',
    password: 'x',
    roleId: role.roleId,
    hasValidatedEmail: true,
    createdAt: new Date(),
    updatedAt: new Date()
  })
  userId = user.userId
  const question = await db.Question.create({ statement: 'Q ?', questionPosition: 1, type: 'text' })
  questionId = question.idQuestion
})

beforeEach(async () => {
  jest.restoreAllMocks()
  await db.RevisionSession.destroy({ where: {} })
  await db.LeitnerReviewSession.destroy({ where: {} })
  await db.LeitnerCard.destroy({ where: {} })
  await db.LeitnerBox.destroy({ where: {} })
  await db.LeitnerSystem.destroy({ where: {} })
  await db.StudyPreference.destroy({ where: {} })
  await db.EventOccurrence.destroy({ where: {} })
  await db.CalendarEvent.destroy({ where: {} })
  await db.ClassGroupUsers.destroy({ where: {} })
  await db.ClassGroup.destroy({ where: {} })
  jest.spyOn(DeadlineService, 'findAll').mockResolvedValue([])
})

describe('Disponibilités', () => {
  test('sans enregistrement : valeurs par défaut', async () => {
    expect(await planner.getPreferences(userId)).toEqual({
      days: [1, 2, 3, 4, 5, 6, 7],
      startTime: '18:00',
      endTime: '21:00',
      sessionMinutes: 30,
      maxPerDay: 1
    })
  })

  test('les valeurs par défaut renvoyées sont une copie : les modifier ne change pas les suivantes', async () => {
    const first = await planner.getPreferences(userId)
    first.days.push(99)
    first.startTime = '00:00'
    expect((await planner.getPreferences(userId)).startTime).toBe('18:00')
  })

  test('enregistrement : jours dédoublonnés et triés, relus tels quels', async () => {
    const saved = await planner.savePreferences(userId, {
      days: [5, 1, 5, 3],
      startTime: '17:00',
      endTime: '20:00',
      sessionMinutes: 20,
      maxPerDay: 2
    })
    expect(saved.days).toEqual([1, 3, 5])
    expect(await planner.getPreferences(userId)).toEqual(saved)
  })

  test('un second enregistrement met à jour la ligne existante (pas de doublon)', async () => {
    const base = { days: [1], startTime: '18:00', endTime: '21:00', sessionMinutes: 30, maxPerDay: 1 }
    await planner.savePreferences(userId, base)
    await planner.savePreferences(userId, { ...base, maxPerDay: 3 })
    expect(await db.StudyPreference.count({ where: { userId } })).toBe(1)
    expect((await planner.getPreferences(userId)).maxPerDay).toBe(3)
  })
})

describe('Maîtrise', () => {
  const boxes = [1, 2, 3, 4, 5].map((level) => ({ idBox: level, level }))

  test('toutes les cartes en boîte 1 → 0', () => {
    expect(planner._mastery(boxes, new Map([[1, 10]]))).toBe(0)
  })

  test('toutes les cartes dans la dernière boîte → 1', () => {
    expect(planner._mastery(boxes, new Map([[5, 4]]))).toBe(1)
  })

  test('répartition mixte → niveau moyen ramené à l’échelle', () => {
    // 2 cartes en boîte 1 (0) + 2 en boîte 5 (4) : 8 / (4 × 4) = 0,5
    expect(planner._mastery(boxes, new Map([[1, 2], [5, 2]]))).toBe(0.5)
  })

  test('sans carte ou avec une seule boîte → 0', () => {
    expect(planner._mastery(boxes, new Map())).toBe(0)
    expect(planner._mastery([{ idBox: 1, level: 1 }], new Map([[1, 5]]))).toBe(0)
  })
})

describe('Rythme de révision observé', () => {
  let logSystemId
  beforeEach(async () => {
    logSystemId = (await db.LeitnerSystem.create({ name: 'Journal', idUser: userId })).idSystem
  })
  const log = (cardsReviewed, durationSeconds) =>
    db.LeitnerReviewSession.create({ userId, idSystem: logSystemId, cardsReviewed, durationSeconds, completedAt: new Date() })

  test('sans historique : 30 s par carte', async () => {
    expect(await planner._secondsPerCard(userId)).toBe(30)
  })

  test('moyenne pondérée sur les sessions exploitables, sessions vides ignorées', async () => {
    await log(10, 200)
    await log(10, 400)
    await log(0, 999)
    await log(5, 0)
    expect(await planner._secondsPerCard(userId)).toBe(30)
  })

  test('borné entre 5 et 120 s par carte', async () => {
    await log(1, 100000)
    expect(await planner._secondsPerCard(userId)).toBe(120)
    await db.LeitnerReviewSession.destroy({ where: {} })
    await log(1000, 1000)
    expect(await planner._secondsPerCard(userId)).toBe(5)
  })
})

describe('Propositions de séances', () => {
  test('sans système : rien à proposer', async () => {
    expect(await planner.getProposals(userId, MORNING)).toEqual({ planId: null, proposals: [], unplacedCards: 0, deferredCards: 0 })
  })

  test('système sans carte due : rien à proposer', async () => {
    await makeSystem({ name: 'Futur', cards: nCards(3, 1, FAR_FUTURE) })
    expect((await planner.getProposals(userId, MORNING)).proposals).toEqual([])
  })

  test('cas nominal : séance du jour dans le premier créneau de la plage, durée ajustée au nombre de cartes', async () => {
    const system = await makeSystem({ name: 'Histoire', cards: nCards(6) })
    const { proposals, unplacedCards, deferredCards } = await planner.getProposals(userId, MORNING)

    // 6 cartes × 30 s = 3 min → arrondi à 5 → plancher de 10 min
    expect(proposals[0]).toEqual({
      proposalId: 'p1',
      date: MONDAY,
      startTime: '18:00',
      endTime: '18:10',
      idSystem: system.idSystem,
      name: 'Histoire',
      cards: 6,
      exam: null
    })
    expect(unplacedCards).toBe(0)
    expect(deferredCards).toBe(0)
  })

  test('le maximum par jour est respecté : une séance par jour, jamais deux le même jour', async () => {
    await makeSystem({ name: 'A', cards: nCards(3) })
    await makeSystem({ name: 'B', cards: nCards(6) })
    const { proposals } = await planner.getProposals(userId, MORNING)

    const perDay = proposals.reduce((acc, p) => ({ ...acc, [p.date]: (acc[p.date] || 0) + 1 }), {})
    expect(Math.max(...Object.values(perDay))).toBe(1)
    // Le système qui a le plus de cartes passe en premier, l'autre le lendemain
    expect(proposals[0].name).toBe('B')
    expect(proposals[1]).toMatchObject({ name: 'A', date: '2026-12-08' })
  })

  test('maxPerDay = 2 : deux systèmes le même jour, l’un après l’autre sans chevauchement', async () => {
    await planner.savePreferences(userId, {
      days: [1, 2, 3, 4, 5, 6, 7],
      startTime: '18:00',
      endTime: '21:00',
      sessionMinutes: 30,
      maxPerDay: 2
    })
    await makeSystem({ name: 'A', cards: nCards(3) })
    await makeSystem({ name: 'B', cards: nCards(6) })
    const today = (await planner.getProposals(userId, MORNING)).proposals.filter((p) => p.date === MONDAY)

    expect(today).toHaveLength(2)
    expect(today[0].endTime <= today[1].startTime).toBe(true)
  })

  test('seuls les jours disponibles sont utilisés', async () => {
    await planner.savePreferences(userId, {
      days: [2], // mardi
      startTime: '18:00',
      endTime: '21:00',
      sessionMinutes: 30,
      maxPerDay: 1
    })
    await makeSystem({ name: 'A', cards: nCards(4) })
    const { proposals } = await planner.getProposals(userId, MORNING)
    expect(proposals.map((p) => p.date)).toEqual(['2026-12-08'])
  })

  test('aucun jour disponible dans l’horizon : cartes comptées comme sans créneau', async () => {
    await planner.savePreferences(userId, {
      days: [1],
      startTime: '18:00',
      endTime: '21:00',
      sessionMinutes: 30,
      maxPerDay: 1
    })
    // Lundi 12-07 : seule journée utilisable ; un premier système la prend, le second reste sans créneau
    await makeSystem({ name: 'A', cards: nCards(5) })
    await makeSystem({ name: 'B', cards: nCards(2) })
    const res = await planner.getProposals(userId, MORNING)
    expect(res.proposals).toHaveLength(1)
    expect(res.proposals[0].name).toBe('A')
    expect(res.unplacedCards).toBe(2)
    expect(res.deferredCards).toBe(0)
  })

  test('heure déjà avancée : la séance du jour commence après l’heure actuelle, arrondie au quart d’heure', async () => {
    await makeSystem({ name: 'A', cards: nCards(6) })
    const { proposals } = await planner.getProposals(userId, { date: MONDAY, time: '19:07' })
    expect(proposals[0]).toMatchObject({ date: MONDAY, startTime: '19:15' })
  })

  test('plus aucun créneau aujourd’hui : la séance passe au lendemain', async () => {
    await makeSystem({ name: 'A', cards: nCards(6) })
    const { proposals } = await planner.getProposals(userId, { date: MONDAY, time: '20:55' })
    expect(proposals[0]).toMatchObject({ date: '2026-12-08', startTime: '18:00' })
  })

  test('une séance déjà planifiée à venir couvre son système et occupe le créneau du jour', async () => {
    const system = await makeSystem({ name: 'A', cards: nCards(4) })
    await db.RevisionSession.create({
      name: 'Déjà planifiée',
      date: MONDAY,
      startTime: '18:00',
      endTime: '18:30',
      userId,
      idSystem: system.idSystem
    })
    const { proposals } = await planner.getProposals(userId, MORNING)
    expect(proposals.filter((p) => p.date === MONDAY)).toEqual([])
  })

  test('une séance planifiée dont l’heure est passée sans être faite ne couvre plus rien', async () => {
    const system = await makeSystem({ name: 'A', cards: nCards(4) })
    await db.RevisionSession.create({
      name: 'Manquée',
      date: MONDAY,
      startTime: '08:00',
      endTime: '08:30',
      userId,
      idSystem: system.idSystem
    })
    const { proposals } = await planner.getProposals(userId, { date: MONDAY, time: '12:00' })
    expect(proposals[0]).toMatchObject({ date: MONDAY, startTime: '18:00' })
  })

  test('un système révisé aujourd’hui n’est pas reproposé le jour même (rythme minimal d’un jour)', async () => {
    await makeSystem({ name: 'A', cards: nCards(4) })
    const system = await db.LeitnerSystem.findOne({ where: { name: 'A' } })
    await db.LeitnerReviewSession.create({
      userId,
      idSystem: system.idSystem,
      cardsReviewed: 4,
      durationSeconds: 120,
      completedAt: new Date('2026-12-07T07:00:00')
    })
    const { proposals } = await planner.getProposals(userId, MORNING)
    expect(proposals[0].date).toBe('2026-12-08')
  })

  test('un système maîtrisé avec peu de cartes dues est reporté : cartes « regroupées », pas « sans créneau »', async () => {
    // 12 cartes en boîte 5 (maîtrise 1) : seuil de 10 cartes dues, seules 3 le sont aujourd’hui
    await makeSystem({
      name: 'Maîtrisé',
      cards: [...nCards(3, 5), ...nCards(9, 5, FAR_FUTURE)]
    })
    const res = await planner.getProposals(userId, MORNING)
    expect(res.proposals).toEqual([])
    expect(res.deferredCards).toBe(3)
    expect(res.unplacedCards).toBe(0)
  })

  test('un examen proche passe avant un système qui a plus de cartes', async () => {
    const subject = await db.Subject.create({ name: 'Maths' })
    await makeSystem({ name: 'Sans examen', cards: nCards(8) })
    await makeSystem({ name: 'Avec examen', subjectId: subject.subjectId, cards: nCards(3) })
    DeadlineService.findAll.mockResolvedValue([
      { name: 'Contrôle', type: 'exam', dueDate: '2026-12-10', test: { subjectId: subject.subjectId } }
    ])

    const { proposals } = await planner.getProposals(userId, MORNING)
    expect(proposals[0]).toMatchObject({
      name: 'Avec examen',
      exam: { name: 'Contrôle', dueDate: '2026-12-10' }
    })
  })

  test('échéances inaccessibles : propositions faites sans priorité d’examen, avertissement journalisé', async () => {
    await makeSystem({ name: 'A', cards: nCards(4) })
    DeadlineService.findAll.mockRejectedValue(new Error('panne'))
    const { proposals } = await planner.getProposals(userId, MORNING)
    expect(proposals.length).toBeGreaterThan(0)
    expect(proposals.every((p) => p.exam === null)).toBe(true)
    expect(logger.warn).toHaveBeenCalled()
  })

  test('les propositions ne modifient rien en base (ni cartes, ni séances)', async () => {
    await makeSystem({ name: 'A', cards: nCards(4) })
    const before = await db.LeitnerCard.findAll({ attributes: ['idCard', 'idBox', 'next_review_at'], raw: true })
    await planner.getProposals(userId, MORNING)
    expect(await db.RevisionSession.count()).toBe(0)
    expect(await db.LeitnerCard.findAll({ attributes: ['idCard', 'idBox', 'next_review_at'], raw: true })).toEqual(before)
  })

  test('les propositions sont triées par date puis heure', async () => {
    await makeSystem({ name: 'A', cards: nCards(30) })
    await makeSystem({ name: 'B', cards: nCards(30) })
    const { proposals } = await planner.getProposals(userId, MORNING)
    const keys = proposals.map((p) => `${p.date} ${p.startTime}`)
    expect(keys).toEqual([...keys].sort())
  })

  test('les cartes d’un autre utilisateur sont ignorées', async () => {
    const role = await db.Role.findOne()
    const other = await db.User.create({
      name: 'Autre',
      email: 'autre@test.fr',
      password: 'x',
      roleId: role.roleId,
      hasValidatedEmail: true,
      createdAt: new Date(),
      updatedAt: new Date()
    })
    const system = await db.LeitnerSystem.create({ name: 'Étranger', idUser: other.userId })
    const box = await db.LeitnerBox.create({ level: 1, intervall: DAY, color: 1, idSystem: system.idSystem })
    await db.LeitnerCard.create({ idQuestion: questionId, idBox: box.idBox, fifo: true, next_review_at: null })

    expect((await planner.getProposals(userId, MORNING)).proposals).toEqual([])
  })

  describe('cours des groupes', () => {
    async function makeCourse({ member, date = MONDAY, startTime = '18:00', endTime = '19:00' }) {
      const group = await db.ClassGroup.create({ name: `Groupe ${Date.now()}${Math.random()}`, createdBy: userId })
      if (member) await db.ClassGroupUsers.create({ classGroupId: group.id, userId, role: 'student' })
      const event = await db.CalendarEvent.create({ name: 'Cours', type: 'cours', classGroupId: group.id, createdBy: userId })
      await db.EventOccurrence.create({ eventId: event.id, date, startTime, endTime })
    }

    test('un cours du groupe de l’étudiant occupe le créneau : la séance est placée après', async () => {
      await makeCourse({ member: true })
      await makeSystem({ name: 'A', cards: nCards(6) })
      const { proposals } = await planner.getProposals(userId, MORNING)
      expect(proposals[0]).toMatchObject({ date: MONDAY, startTime: '19:00', endTime: '19:10' })
    })

    test('un cours d’un groupe dont l’étudiant n’est pas membre est ignoré', async () => {
      await makeCourse({ member: false })
      await makeSystem({ name: 'A', cards: nCards(6) })
      const { proposals } = await planner.getProposals(userId, MORNING)
      expect(proposals[0]).toMatchObject({ date: MONDAY, startTime: '18:00' })
    })

    test('un cours hors de la fenêtre de 7 jours est ignoré', async () => {
      await makeCourse({ member: true, date: '2026-12-20' })
      await makeSystem({ name: 'A', cards: nCards(6) })
      const { proposals } = await planner.getProposals(userId, MORNING)
      expect(proposals[0]).toMatchObject({ date: MONDAY, startTime: '18:00' })
    })

    test('cours qui couvre toute la plage : la séance passe au lendemain', async () => {
      await makeCourse({ member: true, startTime: '17:00', endTime: '21:00' })
      await makeSystem({ name: 'A', cards: nCards(6) })
      const { proposals } = await planner.getProposals(userId, MORNING)
      expect(proposals[0]).toMatchObject({ date: '2026-12-08', startTime: '18:00' })
    })
  })
})
