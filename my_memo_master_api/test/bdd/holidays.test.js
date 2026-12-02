// Tests fonctionnels des vacances : plannings officiels/privés, choix par l'établissement, effet sur les cours.
// Base SQLite en mémoire, couches réelles.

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

const API = '/api/v1'

let adminToken // gérant (roleId 4) de l'établissement
let otherToken // gérant d'un autre établissement
let studentToken
let platformToken // admin plateforme (roleId 1)
let etabId
let otherEtabId
let groupId
let zoneAId
let zoneBId

const auth = (token) => ({ Authorization: `Bearer ${token}` })
const getHolidays = (token, id = etabId) => request(app).get(`${API}/etablissements/${id}/holidays`).set(auth(token))
const choose = (scheduleId, token = adminToken, id = etabId) =>
  request(app).put(`${API}/etablissements/${id}/holidays`).set(auth(token)).send({ scheduleId })
const createSchedule = (body, token = adminToken) =>
  request(app).post(`${API}/holiday-schedules`).set(auth(token)).send(body)

const stage = { label: 'Stage', startDate: '2027-03-01', endDate: '2027-03-05' }

// Un cours hebdomadaire le lundi du 2026-12-14 au 2027-01-11 : 5 lundis, dont 12-21, 12-28 et 01-04 en Noël.
const weeklyMondays = (type = 'cours', patch = {}) => ({
  name: 'Maths',
  type,
  classGroupId: groupId,
  recurrenceMode: 'auto',
  recurrenceRule: {
    frequency: 'weekly',
    days: ['monday'],
    startDate: '2026-12-14',
    endDate: '2027-01-11',
    startTime: '08:00',
    endTime: '09:00',
    ...patch
  }
})
const createEvent = (body) => request(app).post(`${API}/calendar-events`).set(auth(adminToken)).send(body)
const dates = (res) => res.body.data.occurrences.map((o) => o.date).sort()

async function makeUser(name, roleId) {
  const user = await db.User.create({
    name,
    email: `${name}@test.fr`,
    password: 'x',
    roleId,
    hasValidatedEmail: true,
    createdAt: new Date(),
    updatedAt: new Date()
  })
  return { user, token: jwt.sign({ id: user.userId }, 'test-secret', { expiresIn: '1d' }) }
}

beforeAll(async () => {
  await db.syncModels({ force: true })
  for (const name of ['Admin', 'Étudiant', 'Enseignant', 'Gérant']) await db.Role.create({ name })

  const manager = await makeUser('gerant', 4)
  const other = await makeUser('autre', 4)
  const student = await makeUser('eleve', 2)
  const platform = await makeUser('plateforme', 1)
  adminToken = manager.token
  otherToken = other.token
  studentToken = student.token
  platformToken = platform.token

  etabId = (await db.Etablissement.create({ name: 'Lycée', code: 'LYC', adminId: manager.user.userId })).id
  otherEtabId = (await db.Etablissement.create({ name: 'Collège', code: 'COL', adminId: other.user.userId })).id
  groupId = (await db.ClassGroup.create({ name: 'Terminale', createdBy: manager.user.userId })).id

  // Plannings officiels (en production : créés par la synchronisation)
  zoneAId = (
    await db.HolidaySchedule.create({
      name: 'Zone A',
      zone: 'A',
      periods: [
        { label: 'Noël', startDate: '2026-12-19', endDate: '2027-01-03' },
        { label: 'Hiver', startDate: '2027-02-13', endDate: '2027-02-28' }
      ]
    })
  ).id
  zoneBId = (await db.HolidaySchedule.create({ name: 'Zone B', zone: 'B', periods: [] })).id
})

describe('Plannings de vacances', () => {
  test('liste - le gérant voit les officiels et ses plannings privés, pas ceux des autres', async () => {
    const mine = await createSchedule({ name: 'Calendrier interne', periods: [stage] })
    expect(mine.status).toBe(201)
    await createSchedule({ name: 'Autre établissement', periods: [stage] }, otherToken)

    const res = await request(app).get(`${API}/holiday-schedules`).set(auth(adminToken))
    expect(res.status).toBe(200)
    expect(res.body.data.map((s) => s.name).sort()).toEqual(['Calendrier interne', 'Zone A', 'Zone B'])
  })

  test("liste - l'admin plateforme voit tous les plannings", async () => {
    const res = await request(app).get(`${API}/holiday-schedules`).set(auth(platformToken))
    expect(res.body.data.map((s) => s.name)).toEqual(
      expect.arrayContaining(['Zone A', 'Zone B', 'Calendrier interne', 'Autre établissement'])
    )
  })

  test('création - trie les périodes et rattache le planning à son établissement', async () => {
    const res = await createSchedule({
      name: 'Trié',
      periods: [stage, { label: 'Fermeture', startDate: '2027-01-10', endDate: '2027-01-12' }]
    })
    expect(res.body.data.periods.map((p) => p.label)).toEqual(['Fermeture', 'Stage'])
    expect(res.body.data.etablissementId).toBe(etabId)
    expect(res.body.data.zone).toBeNull()
  })

  test.each([
    [{ name: 'X' }, 'liste de périodes absente'],
    [{ name: ' ', periods: [] }, 'nom vide'],
    [{ name: 'X', periods: [{ ...stage, startDate: '2027-03-09' }] }, 'fin avant début'],
    [{ name: 'X', periods: [{ ...stage, startDate: '2027-02-30' }] }, 'date inexistante'],
    [{ name: 'X', periods: [{ ...stage, label: ' ' }] }, 'nom de période vide']
  ])('création - %j (%s) - refusée', async (body) => {
    expect((await createSchedule(body)).status).toBe(400)
  })

  test('création - élève - 403 ; admin plateforme - 403 (sans établissement)', async () => {
    expect((await createSchedule({ name: 'X', periods: [] }, studentToken)).status).toBe(403)
    expect((await createSchedule({ name: 'X', periods: [] }, platformToken)).status).toBe(403)
  })

  test("modification - planning officiel ou d'un autre établissement - 403", async () => {
    const put = (id, token) =>
      request(app).put(`${API}/holiday-schedules/${id}`).set(auth(token)).send({ name: 'Piraté', periods: [] })
    expect((await put(zoneAId, adminToken)).status).toBe(403)

    const foreign = await db.HolidaySchedule.findOne({ where: { name: 'Autre établissement' } })
    expect((await put(foreign.id, adminToken)).status).toBe(403)
    expect((await put(9999, adminToken)).status).toBe(404)
  })

  test('modification et suppression - planning privé de son établissement', async () => {
    const created = await createSchedule({ name: 'Éphémère', periods: [stage] })
    const id = created.body.data.id
    const updated = await request(app)
      .put(`${API}/holiday-schedules/${id}`)
      .set(auth(adminToken))
      .send({ name: 'Renommé', periods: [] })
    expect(updated.body.data.name).toBe('Renommé')

    expect((await request(app).delete(`${API}/holiday-schedules/${id}`).set(auth(adminToken))).status).toBe(200)
    expect(await db.HolidaySchedule.findByPk(id)).toBeNull()
  })

  test('suppression - planning officiel - 403', async () => {
    expect((await request(app).delete(`${API}/holiday-schedules/${zoneAId}`).set(auth(adminToken))).status).toBe(403)
  })

  test('suppression - planning encore choisi - 409', async () => {
    const id = (await createSchedule({ name: 'Choisi', periods: [stage] })).body.data.id
    await choose(id)
    expect((await request(app).delete(`${API}/holiday-schedules/${id}`).set(auth(adminToken))).status).toBe(409)
    await choose(null)
    expect((await request(app).delete(`${API}/holiday-schedules/${id}`).set(auth(adminToken))).status).toBe(200)
  })

  test("synchronisation manuelle - réservée à l'admin plateforme", async () => {
    expect((await request(app).post(`${API}/holiday-schedules/sync`).set(auth(adminToken))).status).toBe(403)
  })
})

describe("Choix du planning par l'établissement", () => {
  test('lecture - rien choisi - aucun planning', async () => {
    const res = await getHolidays(adminToken)
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ scheduleId: null, schedule: null })
  })

  test('choix - zone officielle', async () => {
    const res = await choose(zoneAId)
    expect(res.status).toBe(200)
    expect(res.body.data.scheduleId).toBe(zoneAId)
    expect(res.body.data.schedule.zone).toBe('A')
  })

  test('choix - planning privé de son établissement', async () => {
    const own = await db.HolidaySchedule.findOne({ where: { name: 'Calendrier interne' } })
    expect((await choose(own.id)).status).toBe(200)
  })

  test("choix - planning privé d'un autre établissement ou inexistant - 400", async () => {
    const foreign = await db.HolidaySchedule.findOne({ where: { name: 'Autre établissement' } })
    expect((await choose(foreign.id)).status).toBe(400)
    expect((await choose(9999)).status).toBe(400)
  })

  test('choix - null retire les vacances', async () => {
    await choose(zoneAId)
    const res = await choose(null)
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual({ scheduleId: null, schedule: null })
  })

  test('choix - identifiant absent ou invalide - 400', async () => {
    const put = (body) => request(app).put(`${API}/etablissements/${etabId}/holidays`).set(auth(adminToken)).send(body)
    expect((await put({})).status).toBe(400)
    expect((await put({ scheduleId: 'A' })).status).toBe(400)
  })

  test("droits - gérant d'un autre établissement - 403 ; élève - 403 ; établissement inconnu - 404", async () => {
    expect((await getHolidays(otherToken)).status).toBe(403)
    expect((await choose(zoneAId, otherToken)).status).toBe(403)
    expect((await getHolidays(studentToken)).status).toBe(403)
    expect((await getHolidays(adminToken, 9999)).status).toBe(404)
  })

  test('droits - sans authentification - 401', async () => {
    expect((await request(app).get(`${API}/etablissements/${etabId}/holidays`)).status).toBe(401)
  })

  test('deux établissements peuvent choisir la même zone', async () => {
    expect((await choose(zoneBId)).status).toBe(200)
    expect((await choose(zoneBId, otherToken, otherEtabId)).status).toBe(200)
    await choose(null)
    await choose(null, otherToken, otherEtabId)
  })
})

describe('Vacances affichées dans le calendrier', () => {
  const mine = (token) => request(app).get(`${API}/holiday-schedules/mine`).set(auth(token))

  test('élève membre du groupe - voit les vacances de son établissement', async () => {
    await choose(zoneAId)
    const studentId = (await db.User.findOne({ where: { email: 'eleve@test.fr' } })).userId
    await db.ClassGroupUsers.create({ classGroupId: groupId, userId: studentId, role: 'student' })

    const res = await mine(studentToken)
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual([
      { label: 'Noël', startDate: '2026-12-19', endDate: '2027-01-03' },
      { label: 'Hiver', startDate: '2027-02-13', endDate: '2027-02-28' }
    ])
  })

  test('gérant - voit les vacances de son propre établissement', async () => {
    expect((await mine(adminToken)).body.data).toHaveLength(2)
  })

  test("gérant d'un autre établissement sans planning - aucune vacance", async () => {
    expect((await mine(otherToken)).body.data).toEqual([])
  })

  test('aucun planning choisi - aucune vacance', async () => {
    await choose(null)
    expect((await mine(studentToken)).body.data).toEqual([])
  })

  test('sans authentification - 401', async () => {
    expect((await request(app).get(`${API}/holiday-schedules/mine`)).status).toBe(401)
  })
})

describe('Révisions pendant les vacances', () => {
  // Les vacances ne concernent que les cours et examens : l'étudiant garde la main sur ses révisions.
  test('séance de révision posée un jour de vacances - acceptée', async () => {
    await choose(zoneAId)
    const res = await request(app)
      .post(`${API}/revision-sessions`)
      .set(auth(studentToken))
      .send({ name: 'Révisions de Noël', date: '2026-12-25', startTime: '10:00', endTime: '11:00' })
    expect(res.status).toBe(201)
  })

  test('proposition de séances - les jours de vacances restent proposés', async () => {
    await choose(zoneAId)
    const studentId = (await db.User.findOne({ where: { email: 'eleve@test.fr' } })).userId
    const subject = await db.Subject.create({ name: 'Maths' })
    const question = await db.Question.create({ statement: 'Q', questionPosition: 0, type: 'text' })
    const system = await db.LeitnerSystem.create({ name: 'Maths', idUser: studentId, subjectId: subject.subjectId })
    const box = await db.LeitnerBox.create({ level: 1, intervall: 86400, color: 1, idSystem: system.idSystem })
    await db.LeitnerCard.create({ idBox: box.idBox, idQuestion: question.idQuestion })

    // Mercredi 23 décembre 2026 : en plein Noël zone A.
    const res = await request(app)
      .get(`${API}/planning/proposals`)
      .set(auth(studentToken))
      .query({ date: '2026-12-23', time: '08:00' })
    expect(res.status).toBe(200)
    expect(res.body.data.proposals.map((p) => p.date)).toContain('2026-12-23')
  })
})

describe('Génération des cours pendant les vacances', () => {
  test('aucune vacance - tous les lundis sont générés', async () => {
    await choose(null)
    const res = await createEvent(weeklyMondays())
    expect(res.status).toBe(201)
    expect(dates(res)).toEqual(['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11'])
  })

  test('zone A - les lundis de Noël sont exclus', async () => {
    await choose(zoneAId)
    const res = await createEvent(weeklyMondays())
    expect(dates(res)).toEqual(['2026-12-14', '2027-01-04', '2027-01-11'])
  })

  test('bornes incluses : dernier jour de vacances exclu, jour de reprise conservé', async () => {
    // Noël zone A : 19 décembre → 3 janvier inclus ; reprise le lundi 4 janvier.
    const res = await createEvent(weeklyMondays('cours', { startDate: '2027-01-03', endDate: '2027-01-05', days: ['sunday', 'monday'] }))
    expect(dates(res)).toEqual(['2027-01-04'])
  })

  test('examen - exclu comme un cours', async () => {
    const res = await createEvent(weeklyMondays('examen'))
    expect(dates(res)).toEqual(['2026-12-14', '2027-01-04', '2027-01-11'])
  })

  test("type « autre » - non concerné par les vacances", async () => {
    expect(dates(await createEvent(weeklyMondays('autre')))).toHaveLength(5)
  })

  test('planning privé - exclut ses périodes', async () => {
    const id = (
      await createSchedule({ name: 'Fermeture', periods: [{ label: 'Pont', startDate: '2026-12-28', endDate: '2026-12-28' }] })
    ).body.data.id
    await choose(id)
    expect(dates(await createEvent(weeklyMondays()))).toEqual(['2026-12-14', '2026-12-21', '2027-01-04', '2027-01-11'])
  })

  test('mode manuel - les dates saisies sont conservées', async () => {
    await choose(zoneAId)
    const res = await createEvent({
      name: 'Rattrapage',
      type: 'cours',
      classGroupId: groupId,
      recurrenceMode: 'manual',
      occurrences: [{ date: '2026-12-22', startTime: '08:00', endTime: '09:00' }]
    })
    expect(dates(res)).toEqual(['2026-12-22'])
  })

  test("groupe d'un autre établissement - vacances de celui-ci non appliquées", async () => {
    await choose(zoneAId)
    const otherGroup = await db.ClassGroup.create({
      name: 'Autre',
      createdBy: (await db.Etablissement.findByPk(otherEtabId)).adminId
    })
    const res = await createEvent({ ...weeklyMondays(), classGroupId: otherGroup.id })
    expect(dates(res)).toHaveLength(5)
  })
})
