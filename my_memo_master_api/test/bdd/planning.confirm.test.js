// Tests fonctionnels de la confirmation d'un plan de révision (SP-05b) : base SQLite en mémoire, couches réelles.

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
const dayjs = require('dayjs')
const app = require('../../app')
const db = require('../../models')
const planToken = require('../../helpers/planPreviewToken')

const BASE = '/api/v1'
// Lundi : les 7 jours proposés vont du 2030-03-04 au 2030-03-10.
const MONDAY = '2030-03-04'
const day = (n) => `2030-03-${String(3 + n).padStart(2, '0')}`
const defaults = { days: [1, 2, 3, 4, 5, 6, 7], startTime: '18:00', endTime: '21:00', sessionMinutes: 30, maxPerDay: 1 }

let token
let userId
let groupId
let otherToken
let questionId
let histoire
let keySeq = 0

const authed = (req, who = token) => req.set('Authorization', `Bearer ${who}`)
const put = (body) => authed(request(app).put(`${BASE}/planning/preferences`)).send(body)
const preview = async () => (await authed(request(app).get(`${BASE}/planning/proposals`)).query({ date: MONDAY, time: '08:00' })).body.data
const newKey = () => `cle-test-${String((keySeq += 1)).padStart(4, '0')}`
const confirm = (body, who = token) => authed(request(app).post(`${BASE}/planning/confirm`), who).send(body)
const sessionCount = () => db.RevisionSession.count({ where: { userId } })

async function createDeck(name, cards) {
  const system = await db.LeitnerSystem.create({ name, idUser: userId })
  const box = await db.LeitnerBox.create({ level: 1, intervall: 86400, color: 1, idSystem: system.idSystem })
  await db.LeitnerCard.bulkCreate(Array.from({ length: cards }, () => ({ idBox: box.idBox, idQuestion: questionId })))
  return system
}

async function createCourse(date, startTime, endTime) {
  const event = await db.CalendarEvent.create({ name: 'Cours', classGroupId: groupId, createdBy: userId })
  return db.EventOccurrence.create({ eventId: event.id, date, startTime, endTime })
}

async function makeUser(email, roleId) {
  return db.User.create({ name: email, email, password: 'x', roleId, hasValidatedEmail: true, createdAt: new Date(), updatedAt: new Date() })
}

beforeAll(async () => {
  await db.syncModels({ force: true })
  const role = await db.Role.create({ name: 'Étudiant' })
  const user = await makeUser('confirm@test.fr', role.roleId)
  userId = user.userId
  token = jwt.sign({ id: userId }, 'test-secret', { expiresIn: '1d' })
  const other = await makeUser('autre@test.fr', role.roleId)
  otherToken = jwt.sign({ id: other.userId }, 'test-secret', { expiresIn: '1d' })

  const group = await db.ClassGroup.create({ name: 'B3', createdBy: userId })
  groupId = group.id
  await db.ClassGroupUsers.create({ classGroupId: groupId, userId, role: 'student' })
  questionId = (await db.Question.create({ statement: 'Q', questionPosition: 0, type: 'text' })).idQuestion

  histoire = await createDeck('Histoire', 40)
  await createDeck('Maths', 10)
})

afterEach(async () => {
  jest.restoreAllMocks()
  await db.PlanConfirmation.destroy({ where: {} })
  await db.RevisionSession.destroy({ where: {} })
  await db.UserGamificationSettings.destroy({ where: {} })
  await db.LeitnerSystem.update({ idUser: userId }, { where: { idSystem: histoire.idSystem } })
  await put(defaults)
})

describe('aperçu', () => {
  test('GET /planning/proposals - identifiants de propositions et aperçu signé, rien n’est créé', async () => {
    const data = await preview()
    expect(data.planId).toEqual(expect.any(String))
    expect(data.proposals.map((p) => p.proposalId)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'])
    expect(await sessionCount()).toBe(0)
  })
})

describe('confirmation nominale', () => {
  test('201 - crée uniquement les séances choisies, avec les créneaux de l’aperçu', async () => {
    const { planId, proposals } = await preview()

    const res = await confirm({ planId, selectedProposalIds: ['p1', 'p3'], idempotencyKey: newKey() })

    expect(res.status).toBe(201)
    expect(res.body.data.replayed).toBe(false)
    expect(res.body.data.sessions).toHaveLength(2)
    const rows = await db.RevisionSession.findAll({ where: { userId }, order: [['date', 'ASC']] })
    expect(rows.map((r) => [r.date, r.startTime.slice(0, 5), r.endTime.slice(0, 5), r.name, r.idSystem, r.isDone])).toEqual([
      [proposals[0].date, proposals[0].startTime, proposals[0].endTime, proposals[0].name, proposals[0].idSystem, false],
      [proposals[2].date, proposals[2].startTime, proposals[2].endTime, proposals[2].name, proposals[2].idSystem, false]
    ])
  })

  test('ne modifie aucune carte Leitner', async () => {
    const before = await db.LeitnerCard.findAll({ attributes: ['idCard', 'next_review_at', 'idBox'], raw: true })
    const { planId } = await preview()
    await confirm({ planId, selectedProposalIds: ['p1', 'p2'], idempotencyKey: newKey() })
    expect(await db.LeitnerCard.findAll({ attributes: ['idCard', 'next_review_at', 'idBox'], raw: true })).toEqual(before)
  })

  test('401 - sans authentification', async () => {
    const res = await request(app).post(`${BASE}/planning/confirm`).send({ planId: 'x'.repeat(20), selectedProposalIds: ['p1'], idempotencyKey: newKey() })
    expect(res.status).toBe(401)
  })
})

describe('idempotence', () => {
  test('même clé, même contenu - 200 et même résultat, aucun doublon (ordre de la sélection indifférent)', async () => {
    const { planId } = await preview()
    const key = newKey()
    const first = await confirm({ planId, selectedProposalIds: ['p1', 'p2'], idempotencyKey: key })
    const second = await confirm({ planId, selectedProposalIds: ['p2', 'p1'], idempotencyKey: key })

    expect(first.status).toBe(201)
    expect(second.status).toBe(200)
    expect(second.body.data.replayed).toBe(true)
    expect(second.body.data.sessions.map((s) => s.id)).toEqual(first.body.data.sessions.map((s) => s.id))
    expect(await sessionCount()).toBe(2)
  })

  test('même clé, autre sélection - 409, rien de plus n’est créé', async () => {
    const { planId } = await preview()
    const key = newKey()
    await confirm({ planId, selectedProposalIds: ['p1'], idempotencyKey: key })
    const res = await confirm({ planId, selectedProposalIds: ['p2'], idempotencyKey: key })

    expect(res.status).toBe(409)
    expect(res.body.message).toContain("clé d'idempotence")
    expect(await sessionCount()).toBe(1)
  })

  test('deux requêtes simultanées de même clé - une seule création', async () => {
    const { planId } = await preview()
    const body = { planId, selectedProposalIds: ['p1', 'p2'], idempotencyKey: newKey() }

    const results = await Promise.all([confirm(body), confirm(body)])

    expect(results.map((r) => r.status).sort()).toEqual([200, 201])
    expect(await sessionCount()).toBe(2)
  })

  test('renvoi après expiration de l’aperçu - retrouve le résultat précédent', async () => {
    const { planId, proposals } = await preview()
    const key = newKey()
    await confirm({ planId, selectedProposalIds: ['p1'], idempotencyKey: key })

    // L'aperçu d'origine n'est plus valide, mais la même clé et le même contenu rendent le résultat enregistré.
    const replay = await confirm({ planId, selectedProposalIds: ['p1'], idempotencyKey: key })
    expect(replay.status).toBe(200)

    const expired = planToken.sign(userId, proposals, { ttlSeconds: -10 })
    const fresh = await confirm({ planId: expired, selectedProposalIds: ['p2'], idempotencyKey: newKey() })
    expect(fresh.status).toBe(409)
    expect(fresh.body.message).toContain('expiré')
  })

  test('les traces de plus de 7 jours sont purgées à la confirmation suivante', async () => {
    await db.PlanConfirmation.create({
      userId, idempotencyKey: 'ancienne-cle-1', fingerprint: 'x', sessionIds: [], createdAt: dayjs().subtract(8, 'day').toDate()
    })
    const { planId } = await preview()
    await confirm({ planId, selectedProposalIds: ['p1'], idempotencyKey: newKey() })
    expect(await db.PlanConfirmation.count({ where: { idempotencyKey: 'ancienne-cle-1' } })).toBe(0)
  })
})

describe('aperçu et sélection invalides', () => {
  test('aperçu d’un autre utilisateur - 400 sans fuite, rien d’écrit', async () => {
    const { planId } = await preview()
    const res = await confirm({ planId, selectedProposalIds: ['p1'], idempotencyKey: newKey() }, otherToken)
    expect(res.status).toBe(400)
    expect(res.body.message).toContain('Aperçu invalide')
    expect(await db.RevisionSession.count()).toBe(0)
  })

  test('aperçu modifié - 400', async () => {
    const { planId } = await preview()
    const res = await confirm({ planId: `${planId.slice(0, -4)}AAAA`, selectedProposalIds: ['p1'], idempotencyKey: newKey() })
    expect(res.status).toBe(400)
    expect(await sessionCount()).toBe(0)
  })

  test('proposition inconnue ou répétée - 400', async () => {
    const { planId } = await preview()
    expect((await confirm({ planId, selectedProposalIds: ['p1', 'p99'], idempotencyKey: newKey() })).status).toBe(400)
    expect((await confirm({ planId, selectedProposalIds: ['p1', 'p1'], idempotencyKey: newKey() })).status).toBe(400)
    expect(await sessionCount()).toBe(0)
  })
})

describe('plan devenu inapplicable (409, tout ou rien)', () => {
  const expectConflict = (res, proposalId, reason) => {
    expect(res.status).toBe(409)
    expect(res.body.conflicts).toEqual([expect.objectContaining({ proposalId, reason, message: expect.any(String) })])
  }

  test('cours ajouté après l’aperçu - le créneau fautif est signalé et la sélection valide n’est pas créée non plus', async () => {
    const { planId, proposals } = await preview()
    const course = await createCourse(proposals[0].date, '17:30', '18:30')

    const res = await confirm({ planId, selectedProposalIds: ['p1', 'p2'], idempotencyKey: newKey() })

    expectConflict(res, 'p1', 'COURSE_OVERLAP')
    expect(await sessionCount()).toBe(0)
    await course.destroy()
  })

  test('séance ajoutée après l’aperçu - signalée avec son nom', async () => {
    const { planId, proposals } = await preview()
    await db.RevisionSession.create({ name: 'Séance manuelle', date: proposals[0].date, startTime: '18:10', endTime: '18:40', userId })

    const res = await confirm({ planId, selectedProposalIds: ['p1'], idempotencyKey: newKey() })

    expectConflict(res, 'p1', 'SESSION_OVERLAP')
    expect(res.body.conflicts[0].message).toContain('Séance manuelle')
    expect(await sessionCount()).toBe(1)
  })

  test('disponibilités modifiées après l’aperçu - créneau hors disponibilités', async () => {
    const { planId } = await preview()
    await put({ ...defaults, days: [2, 3, 4, 5, 6, 7] }) // plus de lundi

    const res = await confirm({ planId, selectedProposalIds: ['p1'], idempotencyKey: newKey() })

    expectConflict(res, 'p1', 'OUTSIDE_AVAILABILITY')
    expect(await sessionCount()).toBe(0)
  })

  test('plafond de séances du jour atteint depuis l’aperçu', async () => {
    const { planId, proposals } = await preview()
    await db.RevisionSession.create({ name: 'Autre', date: proposals[0].date, startTime: '20:00', endTime: '20:30', userId })

    const res = await confirm({ planId, selectedProposalIds: ['p1'], idempotencyKey: newKey() })

    expectConflict(res, 'p1', 'DAILY_LIMIT')
  })

  test('système de cartes qui n’appartient plus à l’étudiant', async () => {
    const { planId, proposals } = await preview()
    const target = proposals.find((p) => p.idSystem === histoire.idSystem)
    await db.LeitnerSystem.update({ idUser: null }, { where: { idSystem: histoire.idSystem } })

    const res = await confirm({ planId, selectedProposalIds: [target.proposalId], idempotencyKey: newKey() })

    expectConflict(res, target.proposalId, 'SYSTEM_UNAVAILABLE')
    expect(await sessionCount()).toBe(0)
  })

  test('créneau déjà passé (fuseau enregistré) - refusé', async () => {
    await db.UserGamificationSettings.create({ userId, timezone: 'Europe/Paris' })
    const stale = planToken.sign(userId, [
      { proposalId: 'p1', date: '2020-01-01', startTime: '18:00', endTime: '18:20', idSystem: histoire.idSystem, name: 'Histoire', cards: 40 }
    ])

    const res = await confirm({ planId: stale, selectedProposalIds: ['p1'], idempotencyKey: newKey() })

    expectConflict(res, 'p1', 'PAST_SLOT')
  })

  test("créneau déjà passé sans fuseau enregistré - refusé grâce au fuseau signé dans l'aperçu", async () => {
    const slot = { proposalId: 'p1', date: '2020-01-01', startTime: '18:00', endTime: '18:20', idSystem: histoire.idSystem, name: 'Histoire', cards: 40 }
    const stale = planToken.sign(userId, [slot], { zone: 'Europe/Paris' })

    const res = await confirm({ planId: stale, selectedProposalIds: ['p1'], idempotencyKey: newKey() })

    expectConflict(res, 'p1', 'PAST_SLOT')
    expect(await sessionCount()).toBe(0)
  })

  test('aperçu demandé avec un fuseau du navigateur - le jeton le porte, un créneau futur reste accepté', async () => {
    const { planId } = (await authed(request(app).get(`${BASE}/planning/proposals`)).query({ date: MONDAY, time: '08:00', timeZone: 'America/Los_Angeles' })).body.data
    expect(planToken.verify(userId, planId).zone).toBe('America/Los_Angeles')

    const ok = await confirm({ planId, selectedProposalIds: ['p1'], idempotencyKey: newKey() })
    expect(ok.status).toBe(201)
  })

  test('rejouer le même aperçu après une première confirmation - les créneaux sont déjà pris, aucun doublon', async () => {
    const { planId } = await preview()
    await confirm({ planId, selectedProposalIds: ['p1'], idempotencyKey: newKey() })

    const res = await confirm({ planId, selectedProposalIds: ['p1'], idempotencyKey: newKey() }) // autre clé : double clic mal protégé côté client

    expectConflict(res, 'p1', 'SESSION_OVERLAP')
    expect(await sessionCount()).toBe(1)
  })
})

describe('atomicité', () => {
  test('échec de la deuxième écriture - retour en arrière complet, et la même clé peut être réutilisée', async () => {
    const { planId } = await preview()
    const key = newKey()
    const original = db.RevisionSession.create.bind(db.RevisionSession)
    let calls = 0
    jest.spyOn(db.RevisionSession, 'create').mockImplementation((...args) => {
      calls += 1
      if (calls === 2) return Promise.reject(new Error('panne simulée'))
      return original(...args)
    })

    const failed = await confirm({ planId, selectedProposalIds: ['p1', 'p2'], idempotencyKey: key })

    expect(failed.status).toBe(500)
    expect(failed.body.message).toBe('Erreur lors de la confirmation du plan de révision.')
    expect(await sessionCount()).toBe(0)
    expect(await db.PlanConfirmation.count()).toBe(0)

    jest.restoreAllMocks()
    const retry = await confirm({ planId, selectedProposalIds: ['p1', 'p2'], idempotencyKey: key })
    expect(retry.status).toBe(201)
    expect(await sessionCount()).toBe(2)
  })
})

describe('création manuelle de séances (chevauchement, RM-04)', () => {
  const create = (body) => authed(request(app).post(`${BASE}/revision-sessions`)).send({ name: 'Manuelle', date: day(2), ...body })

  test('409 - créneau qui en chevauche un autre, 201 pour des créneaux contigus', async () => {
    expect((await create({ startTime: '10:00', endTime: '11:00' })).status).toBe(201)
    const clash = await create({ startTime: '10:30', endTime: '11:30' })
    expect(clash.status).toBe(409)
    expect(clash.body.message).toContain('chevauche')
    expect((await create({ startTime: '11:00', endTime: '12:00' })).status).toBe(201)
    expect(await sessionCount()).toBe(2)
  })

  test('409 - déplacer une séance sur un créneau occupé', async () => {
    await create({ startTime: '10:00', endTime: '11:00' })
    const second = (await create({ startTime: '14:00', endTime: '15:00' })).body.data

    const moved = await authed(request(app).put(`${BASE}/revision-sessions/${second.id}`)).send({ startTime: '10:30', endTime: '11:30' })
    expect(moved.status).toBe(409)

    const renamed = await authed(request(app).put(`${BASE}/revision-sessions/${second.id}`)).send({ name: 'Renommée' })
    expect(renamed.status).toBe(200)
  })
})
