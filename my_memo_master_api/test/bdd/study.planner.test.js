// Tests fonctionnels de la proposition de séances : base SQLite en mémoire, couches réelles.

process.env.AUTH_JWT_SECRET = 'test-secret'
process.env.NODE_ENV = 'test'
process.env.VITE_FRONT_URL = 'http://localhost:5173'
process.env.DB_STORAGE = ':memory:'

jest.mock('../../jobs/fifo.cron', () => ({ startFifoCron: jest.fn() }))
jest.mock('../../jobs/reminder.worker', () => ({ startReminderWorker: jest.fn() }))
jest.mock('../../jobs/reminder.queue', () => ({ getReminderQueue: jest.fn(), closeReminderQueue: jest.fn() }))
jest.mock('../../jobs/kpiAlert.cron', () => ({ startKpiAlertCron: jest.fn() }))
jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))

const request = require('supertest')
const jwt = require('jsonwebtoken')
const app = require('../../app')
const db = require('../../models')

const BASE = '/api/v1/planning'
// Lundi : les 7 jours proposés vont du 2030-03-04 au 2030-03-10.
const MONDAY = '2030-03-04'
const day = (n) => `2030-03-${String(3 + n).padStart(2, '0')}`

let token
let userId
let groupId
let mathsSubject
let questionId

const get = (path, query) => request(app).get(`${BASE}${path}`).set('Authorization', `Bearer ${token}`).query(query || {})
const put = (body) => request(app).put(`${BASE}/preferences`).set('Authorization', `Bearer ${token}`).send(body)
const proposals = async (time = '08:00') => (await get('/proposals', { date: MONDAY, time })).body.data

const defaults = { days: [1, 2, 3, 4, 5, 6, 7], startTime: '18:00', endTime: '21:00', sessionMinutes: 30, maxPerDay: 1 }

async function createDeck(name, subjectId, cards) {
  const system = await db.LeitnerSystem.create({ name, idUser: userId, subjectId })
  const box = await db.LeitnerBox.create({ level: 1, intervall: 86400, color: 1, idSystem: system.idSystem })
  await db.LeitnerCard.bulkCreate(Array.from({ length: cards }, () => ({ idBox: box.idBox, idQuestion: questionId })))
  return system
}

async function createCourse(date, startTime, endTime, classGroupId = groupId) {
  const event = await db.CalendarEvent.create({ name: 'Cours', classGroupId, createdBy: userId })
  return db.EventOccurrence.create({ eventId: event.id, date, startTime, endTime })
}

beforeAll(async () => {
  await db.syncModels({ force: true })
  const role = await db.Role.create({ name: 'Étudiant' })
  const user = await db.User.create({
    name: 'Planificateur',
    email: 'planner@test.fr',
    password: 'x',
    roleId: role.roleId,
    hasValidatedEmail: true,
    createdAt: new Date(),
    updatedAt: new Date()
  })
  userId = user.userId
  token = jwt.sign({ id: userId }, 'test-secret', { expiresIn: '1d' })

  const group = await db.ClassGroup.create({ name: 'B3', createdBy: userId })
  groupId = group.id
  await db.ClassGroupUsers.create({ classGroupId: groupId, userId, role: 'student' })

  mathsSubject = (await db.Subject.create({ name: 'Maths' })).subjectId
  const historySubject = (await db.Subject.create({ name: 'Histoire' })).subjectId
  questionId = (await db.Question.create({ statement: 'Q', questionPosition: 0, type: 'text' })).idQuestion

  await createDeck('Histoire', historySubject, 40)
  await createDeck('Maths', mathsSubject, 10)
})

describe('Disponibilités', () => {
  test('lecture - jamais enregistrées - valeurs par défaut', async () => {
    const res = await get('/preferences')
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual(defaults)
  })

  test.each([
    [{ days: [] }, 'Choisissez au moins un jour.'],
    [{ startTime: '25:00' }, "L'heure de début doit être au format HH:MM."],
    [{ sessionMinutes: 5 }, 'La durée doit être comprise entre 10 et 180 minutes.'],
    [{ maxPerDay: 9 }, 'Le maximum par jour doit être compris entre 1 et 4.'],
    [{ endTime: '18:10' }, 'La plage horaire doit contenir au moins une séance.']
  ])('enregistrement - %j - refusé', async (patch, message) => {
    const res = await put({ ...defaults, ...patch })
    expect(res.status).toBe(400)
    expect(res.body.errors.map((e) => e.msg)).toContain(message)
  })

  test('sans authentification - 401', async () => {
    expect((await request(app).get(`${BASE}/proposals`)).status).toBe(401)
  })
})

describe('Propositions', () => {
  test('sans examen - le paquet le plus chargé passe en premier, un par jour, sans rien créer', async () => {
    const data = await proposals()

    expect(data.proposals.map((p) => [p.date, p.name, p.cards])).toEqual([
      [day(1), 'Histoire', 40],
      [day(2), 'Maths', 10]
    ])
    // 40 cartes à 30 s = 20 min ; 10 cartes = 5 min, relevées au minimum de 10 min.
    expect(data.proposals.map((p) => [p.startTime, p.endTime])).toEqual([
      ['18:00', '18:20'],
      ['18:00', '18:10']
    ])
    expect(data.unplacedCards).toBe(0)
    expect(await db.RevisionSession.count()).toBe(0)
  })

  test('heure actuelle dans la plage - démarre au quart d’heure suivant', async () => {
    const data = await proposals('19:02')
    expect(data.proposals[0]).toMatchObject({ date: day(1), startTime: '19:15' })
  })

  test('plage du jour terminée - commence le lendemain', async () => {
    const data = await proposals('22:00')
    expect(data.proposals[0].date).toBe(day(2))
  })

  test('cours sur le créneau - la séance est placée après, les cours d’un autre groupe sont ignorés', async () => {
    const other = await db.ClassGroup.create({ name: 'Autre', createdBy: userId })
    const mine = await createCourse(day(1), '17:00', '19:30')
    const foreign = await createCourse(day(2), '18:00', '21:00', other.id)

    const data = await proposals()

    expect(data.proposals[0]).toMatchObject({ date: day(1), startTime: '19:30' })
    expect(data.proposals[1]).toMatchObject({ date: day(2), startTime: '18:00' })
    await Promise.all([mine.destroy(), foreign.destroy()])
  })

  test('examen proche - la matière concernée passe en premier', async () => {
    const occurrence = await createCourse(day(4), '08:00', '10:00')
    const exercise = await db.Test.create({ name: 'Algèbre', subjectId: mathsSubject, userId })
    const deadline = await db.Deadline.create({
      name: 'DS maths', type: 'ds', occurrenceId: occurrence.id, dueDate: day(4), testId: exercise.testId, createdBy: userId
    })

    const data = await proposals()

    expect(data.proposals[0]).toMatchObject({ name: 'Maths', exam: { name: 'DS maths', dueDate: day(4) } })
    expect(data.proposals[1]).toMatchObject({ name: 'Histoire', exam: null })
    await deadline.destroy()
    await occurrence.destroy()
  })

  test('séance déjà planifiée - ni doublon, ni dépassement du maximum du jour', async () => {
    const [first] = (await proposals()).proposals
    const session = await db.RevisionSession.create({
      userId, name: first.name, date: first.date, startTime: first.startTime, endTime: first.endTime, idSystem: first.idSystem
    })

    const data = await proposals()

    expect(data.proposals.map((p) => [p.date, p.name])).toEqual([[day(2), 'Maths']])
    await session.destroy()
  })

  test('disponibilités restreintes - respecte les jours, la durée et signale les cartes sans créneau', async () => {
    // Mercredi uniquement, 10 minutes (20 cartes à 30 s), une séance.
    const saved = await put({ days: [3], startTime: '12:00', endTime: '13:00', sessionMinutes: 10, maxPerDay: 1 })
    expect(saved.status).toBe(200)
    expect((await get('/preferences')).body.data).toEqual(saved.body.data)

    const data = await proposals()

    expect(data.proposals).toEqual([expect.objectContaining({ date: day(3), startTime: '12:00', endTime: '12:10', cards: 20 })])
    expect(data.unplacedCards).toBe(30)
  })

  test('rythme observé - la durée suit l’historique de l’étudiant', async () => {
    await put(defaults)
    const [system] = await db.LeitnerSystem.findAll({ where: { name: 'Histoire' } })
    await db.LeitnerReviewSession.create({ userId, idSystem: system.idSystem, cardsReviewed: 10, durationSeconds: 100, completed: true })

    const data = await proposals()

    // 40 cartes à 10 s ≈ 7 min, relevées au minimum de 10 min.
    expect(data.proposals[0]).toMatchObject({ name: 'Histoire', cards: 40, startTime: '18:00', endTime: '18:10' })
  })
})
