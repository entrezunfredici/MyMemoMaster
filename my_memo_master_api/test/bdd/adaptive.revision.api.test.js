// Tests fonctionnels de l'API du parcours de révision adaptative (C-07.05).
// Base SQLite en mémoire, couches réelles : route → validator → controller → service → modèles.

process.env.AUTH_JWT_SECRET = 'test-secret'
process.env.NODE_ENV = 'test'
process.env.VITE_FRONT_URL = 'http://localhost:5173'
process.env.DB_STORAGE = ':memory:'

jest.mock('../../services/MistralGrading.service', () => ({ grade: jest.fn() }))
jest.mock('../../jobs/fifo.cron', () => ({ startFifoCron: jest.fn() }))
jest.mock('../../jobs/reminder.worker', () => ({ startReminderWorker: jest.fn() }))
jest.mock('../../jobs/reminder.queue', () => ({ getReminderQueue: jest.fn(), closeReminderQueue: jest.fn() }))
jest.mock('../../jobs/kpiAlert.cron', () => ({ startKpiAlertCron: jest.fn() }))
jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))

const request = require('supertest')
const jwt = require('jsonwebtoken')
const bcrypt = require('bcryptjs')
const app = require('../../app')
const {
  syncModels,
  LeitnerSystem,
  LeitnerBox,
  LeitnerCard,
  Question,
  Response,
  User,
  Role,
  Subject,
  Test,
  TestResult,
  Diagramme,
  RevisionSession,
  AdaptiveRevisionRun,
  AdaptiveRevisionStep,
  LeitnerAttempt
} = require('../../models')
const attemptService = require('../../services/LeitnerAttempt.service')
const gradingService = require('../../services/MistralGrading.service')
const adaptiveRevisionService = require('../../services/AdaptiveRevision.service')
const logger = require('../../helpers/logger')

const API = '/api/v1/adaptive-revisions'
const token = (userId) => jwt.sign({ id: userId }, 'test-secret', { expiresIn: '1d' })
const auth = (userId) => ({ Authorization: `Bearer ${token(userId)}` })

let userA
let userB
let system
let cards
let map
let exerciseTest

const createUser = async (role, email) =>
  User.create({
    name: email,
    email,
    password: await bcrypt.hash('Test1234!', 10),
    roleId: role.roleId,
    hasValidatedEmail: true,
    createdAt: new Date(),
    updatedAt: new Date()
  })

const createSession = (overrides = {}) =>
  RevisionSession.create({
    name: 'Séance ARE',
    date: '2026-12-03',
    startTime: '09:00:00',
    endTime: '09:30:00',
    userId: userA.userId,
    idSystem: system.idSystem,
    ...overrides
  })

const start = (userId, body) => request(app).post(API).set(auth(userId)).send(body)
const answer = async (runId, flags) => {
  for (let i = 0; i < flags.length; i += 1) {
    await attemptService.recordAttempt({
      userId: userA.userId,
      idCard: cards[i].idCard,
      idSystem: system.idSystem,
      runId,
      isCorrect: flags[i],
      isReliable: true
    })
  }
}

describe('API — parcours de révision adaptative', () => {
  beforeAll(async () => {
    await syncModels({ force: true })
    const role = await Role.create({ name: 'Étudiant' })
    userA = await createUser(role, 'a@test.fr')
    userB = await createUser(role, 'b@test.fr')
    const subject = await Subject.create({ name: 'Histoire' })
    map = await Diagramme.create({ mmName: 'Carte', mindMapJson: {}, subjectId: subject.subjectId, userId: userA.userId })
    system = await LeitnerSystem.create({ name: 'Système ARE', idUser: userA.userId, idMindMap: map.idMindMap })
    const box = await LeitnerBox.create({ level: 1, intervall: 10, color: 111111, idSystem: system.idSystem })
    cards = []
    for (let i = 0; i < 6; i += 1) {
      const question = await Question.create({ statement: `Question ${i}`, questionPosition: i + 1, type: 'text' })
      await Response.create({ content: 'Paris', correction: true, idQuestion: question.idQuestion })
      cards.push(await LeitnerCard.create({ idQuestion: question.idQuestion, idBox: box.idBox }))
    }
    exerciseTest = await Test.create({ name: 'Série liée', subjectId: subject.subjectId, userId: userA.userId })
  })

  beforeEach(async () => {
    jest.clearAllMocks()
    await LeitnerAttempt.destroy({ where: {} })
    await AdaptiveRevisionStep.destroy({ where: {} })
    await AdaptiveRevisionRun.destroy({ where: {} })
    await RevisionSession.destroy({ where: {} })
    await TestResult.destroy({ where: {} })
    await LeitnerCard.update(
      { review_count: 0, correct_count: 0, incorrect_count: 0, last_review_at: null, next_review_at: null },
      { where: {} }
    )
  })

  describe('authentification et validation', () => {
    it('toutes les routes - sans jeton - répondent 401', async () => {
      const calls = [
        request(app).post(API).send({}),
        request(app).post(`${API}/now`).send({}),
        request(app).get(`${API}/open`),
        request(app).get(`${API}/1`),
        request(app).post(`${API}/1/steps/1/events`).send({ event: 'start' }),
        request(app).post(`${API}/1/pause`),
        request(app).post(`${API}/1/resume`),
        request(app).post(`${API}/1/finish`),
        request(app).post(`${API}/1/abandon`),
        request(app).get(`${API}/1/summary`)
      ]
      for (const response of await Promise.all(calls)) expect(response.status).toBe(401)
    })

    it('POST / - données invalides - répond 400 avec le détail des champs', async () => {
      const missing = await start(userA.userId, {})
      expect(missing.status).toBe(400)
      expect(missing.body.errors[0].msg).toBe('revisionSessionId doit être un entier positif.')
      const session = await createSession()
      for (const body of [
        { revisionSessionId: session.id, allocatedSeconds: 5 },
        { revisionSessionId: session.id, allocatedSeconds: 99999 },
        { revisionSessionId: session.id, chapterIsNew: 'oui' },
        { revisionSessionId: 'abc' }
      ]) {
        expect((await start(userA.userId, body)).status).toBe(400)
      }
    })

    it('GET /:runId - identifiant non numérique - répond 400', async () => {
      expect((await request(app).get(`${API}/abc`).set(auth(userA.userId))).status).toBe(400)
    })

    it('POST /:runId/steps/:stepId/events - événement inconnu ou champs invalides - répond 400', async () => {
      const bad = [{ event: 'exploser' }, {}, { event: 'start', expectedVersion: 0 }, { event: 'complete', resultReference: 'x' }]
      for (const body of bad) {
        const response = await request(app).post(`${API}/1/steps/1/events`).set(auth(userA.userId)).send(body)
        expect(response.status).toBe(400)
      }
    })

    it('POST /:runId/finish - motif inconnu - répond 400', async () => {
      const response = await request(app).post(`${API}/1/finish`).set(auth(userA.userId)).send({ endReason: 'pour rire' })
      expect(response.status).toBe(400)
    })
  })

  describe('parcours ouverts', () => {
    const listOpen = (userId) => request(app).get(`${API}/open`).set(auth(userId))

    it('GET /open - liste les parcours actifs et en pause du propriétaire, du plus récent au plus ancien', async () => {
      const first = await createSession()
      const second = await createSession({ name: 'Deuxième séance' })
      const { body: a } = await start(userA.userId, { revisionSessionId: first.id })
      const { body: b } = await start(userA.userId, { revisionSessionId: second.id })
      await request(app).post(`${API}/${a.runId}/pause`).set(auth(userA.userId)).send({})

      const response = await listOpen(userA.userId)

      expect(response.status).toBe(200)
      expect(response.body).toEqual([
        { runId: b.runId, revisionSessionId: second.id, status: 'active', remainingSeconds: expect.any(Number) },
        { runId: a.runId, revisionSessionId: first.id, status: 'paused', remainingSeconds: expect.any(Number) },
      ])
    })

    it('GET /open - parcours terminés ou abandonnés - non listés', async () => {
      const done = await createSession()
      const gone = await createSession({ name: 'Abandonnée' })
      const { body: a } = await start(userA.userId, { revisionSessionId: done.id })
      const { body: b } = await start(userA.userId, { revisionSessionId: gone.id })
      await request(app).post(`${API}/${a.runId}/finish`).set(auth(userA.userId)).send({})
      await request(app).post(`${API}/${b.runId}/abandon`).set(auth(userA.userId)).send({})

      expect((await listOpen(userA.userId)).body).toEqual([])
    })

    it('GET /open - parcours de quelqu’un d’autre - jamais retournés', async () => {
      const session = await createSession()
      await start(userA.userId, { revisionSessionId: session.id })
      expect((await listOpen(userB.userId)).body).toEqual([])
    })

    it('GET /open - ne se confond pas avec un identifiant de parcours (pas de 400)', async () => {
      expect((await listOpen(userA.userId)).status).toBe(200)
    })
  })

  describe('démarrage et lecture', () => {
    it('POST /now - cartes dues et aucune séance planifiée - répond 201 et crée la séance du jour', async () => {
      const response = await request(app).post(`${API}/now`).set(auth(userA.userId)).send({})
      expect(response.status).toBe(201)
      expect(response.body).toMatchObject({ status: 'active', resumed: false, allocatedSeconds: 1800 })
      expect(response.body.nextActivity).toMatchObject({ type: 'LEITNER', resourceId: system.idSystem })
      expect(await RevisionSession.count({ where: { userId: userA.userId, idSystem: system.idSystem } })).toBe(1)
    })

    it('POST /now - aucune carte à réviser - répond 400 en français, sans séance créée', async () => {
      const response = await request(app).post(`${API}/now`).set(auth(userB.userId)).send({})
      expect(response.status).toBe(400)
      expect(response.body.message).toBe('Aucune carte à réviser maintenant.')
      expect(await RevisionSession.count({ where: { userId: userB.userId } })).toBe(0)
    })

    it('POST /now - durée ou chapitre invalides - répond 400', async () => {
      expect((await request(app).post(`${API}/now`).set(auth(userA.userId)).send({ allocatedSeconds: 5 })).status).toBe(400)
      expect((await request(app).post(`${API}/now`).set(auth(userA.userId)).send({ chapterIsNew: 'oui' })).status).toBe(400)
    })

    it('POST / - séance valide - répond 201 avec la prochaine activité', async () => {
      const session = await createSession()
      const response = await start(userA.userId, { revisionSessionId: session.id })
      expect(response.status).toBe(201)
      expect(response.body).toMatchObject({ status: 'active', version: 1, resumed: false, allocatedSeconds: 1800 })
      expect(response.body.nextActivity).toMatchObject({ type: 'LEITNER', reasonCode: 'DUE_CARDS', resourceId: system.idSystem })
    })

    it('POST / - même séance rappelée - répond 200 avec le même parcours', async () => {
      const session = await createSession()
      const first = await start(userA.userId, { revisionSessionId: session.id })
      const second = await start(userA.userId, { revisionSessionId: session.id })
      expect(second.status).toBe(200)
      expect(second.body).toMatchObject({ runId: first.body.runId, resumed: true })
    })

    it('POST / - séance d\'un autre utilisateur ou inexistante - répond 404', async () => {
      const session = await createSession()
      expect((await start(userB.userId, { revisionSessionId: session.id })).status).toBe(404)
      expect((await start(userA.userId, { revisionSessionId: 99999 })).status).toBe(404)
    })

    it('POST / - créneau vide sans durée - répond 400 avec un message en français', async () => {
      const session = await createSession({ startTime: '09:00:00', endTime: '09:00:00' })
      const response = await start(userA.userId, { revisionSessionId: session.id })
      expect(response.status).toBe(400)
      expect(response.body.message).toMatch(/Durée/)
    })

    it('GET /:runId - propriétaire - répond 200 ; autre utilisateur - répond 404', async () => {
      const session = await createSession()
      const { body } = await start(userA.userId, { revisionSessionId: session.id })
      const own = await request(app).get(`${API}/${body.runId}`).set(auth(userA.userId))
      expect(own.status).toBe(200)
      expect(own.body.runId).toBe(body.runId)
      expect((await request(app).get(`${API}/${body.runId}`).set(auth(userB.userId))).status).toBe(404)
    })
  })

  describe('événements d\'étape', () => {
    const events = (userId, runId, stepId, body) => request(app).post(`${API}/${runId}/steps/${stepId}/events`).set(auth(userId)).send(body)

    it('events - parcours complet Leitner puis remédiation - enchaîne les activités', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      const stepId = started.nextActivity.stepId
      expect((await events(userA.userId, started.runId, stepId, { event: 'start' })).status).toBe(200)
      await answer(started.runId, [true, true, false, false, false, false])
      const done = await events(userA.userId, started.runId, stepId, { event: 'complete', expectedVersion: 2 })
      expect(done.status).toBe(200)
      expect(done.body.nextActivity).toMatchObject({ type: 'REMEDIATION', parameters: { severity: 'high' } })
    })

    it('events - événement rejoué - répond 200 avec le même état', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      const first = await events(userA.userId, started.runId, started.nextActivity.stepId, { event: 'skip' })
      const replay = await events(userA.userId, started.runId, started.nextActivity.stepId, { event: 'skip' })
      expect(replay.status).toBe(200)
      expect(replay.body).toEqual(first.body)
    })

    it('events - version périmée - répond 409 avec l\'état actuel', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      await events(userA.userId, started.runId, started.nextActivity.stepId, { event: 'start' })
      const stale = await events(userA.userId, started.runId, started.nextActivity.stepId, { event: 'skip', expectedVersion: 1 })
      expect(stale.status).toBe(409)
      expect(stale.body.message).toBeDefined()
      expect(stale.body.currentState).toMatchObject({ runId: started.runId, version: 2 })
    })

    it('events - terminer une étape non démarrée - répond 409', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      const response = await events(userA.userId, started.runId, started.nextActivity.stepId, { event: 'complete' })
      expect(response.status).toBe(409)
    })

    it('events - parcours ou étape d\'un autre utilisateur - répond 404', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      expect((await events(userB.userId, started.runId, started.nextActivity.stepId, { event: 'start' })).status).toBe(404)
      expect((await events(userA.userId, started.runId, 99999, { event: 'start' })).status).toBe(404)
    })

    it('events - exercice sans résultat enregistré - répond 400 ; avec résultat valide - répond 200', async () => {
      const session = await createSession({ idSystem: null, idTest: exerciseTest.testId })
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      const stepId = started.nextActivity.stepId
      expect(started.nextActivity.type).toBe('EXERCISE')
      await events(userA.userId, started.runId, stepId, { event: 'start' })
      expect((await events(userA.userId, started.runId, stepId, { event: 'complete' })).status).toBe(400)
      const result = await TestResult.create({ testId: exerciseTest.testId, userId: userA.userId, score: 8, total: 10, completedAt: new Date(Date.now() + 1000) })
      const done = await events(userA.userId, started.runId, stepId, { event: 'complete', resultReference: result.resultId })
      expect(done.status).toBe(200)
      expect(done.body.nextActivity.type).toBe('SUMMARY')
    })
  })

  describe('pause, reprise, clôture, abandon', () => {
    const post = (userId, runId, action, body = {}) => request(app).post(`${API}/${runId}/${action}`).set(auth(userId)).send(body)

    it('pause puis reprise - répondent 200 et changent le statut', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      const paused = await post(userA.userId, started.runId, 'pause')
      expect(paused.body).toMatchObject({ status: 'paused', nextActivity: null })
      const resumed = await post(userA.userId, started.runId, 'resume')
      expect(resumed.body.status).toBe('active')
      expect(resumed.body.nextActivity).not.toBeNull()
    })

    it('finish - clôture avec motif ; rejoué - répond 200 avec le même état', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      const first = await post(userA.userId, started.runId, 'finish', { endReason: 'time_limit' })
      expect(first.status).toBe(200)
      expect(first.body).toMatchObject({ status: 'completed', endReason: 'time_limit' })
      expect((await post(userA.userId, started.runId, 'finish')).body).toEqual(first.body)
    })

    it('finish - avec du travail partiel - répond l issue sans valider le créneau d origine ; sans travail - non plus', async () => {
      const worked = await createSession()
      const { body: startedWorked } = await start(userA.userId, { revisionSessionId: worked.id })
      await answer(startedWorked.runId, [true, false])
      const done = await post(userA.userId, startedWorked.runId, 'finish')
      expect(done.body).toMatchObject({ status: 'completed', outcome: 'partial', workDone: true, slotValidated: false })
      expect(done.body.requirements).toMatchObject({ cardsAnswered: 2 })
      expect((await RevisionSession.findByPk(worked.id)).isDone).toBe(false)

      const idle = await createSession()
      const { body: startedIdle } = await start(userA.userId, { revisionSessionId: idle.id })
      const none = await post(userA.userId, startedIdle.runId, 'finish')
      expect(none.body).toMatchObject({ outcome: 'no_work', workDone: false, slotValidated: false })
      expect((await RevisionSession.findByPk(idle.id)).isDone).toBe(false)
    })

    it('abandon - conserve les tentatives ; reprise ensuite - répond 409', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      await answer(started.runId, [true, false])
      const abandoned = await post(userA.userId, started.runId, 'abandon')
      expect(abandoned.body.status).toBe('abandoned')
      expect(await LeitnerAttempt.count({ where: { runId: started.runId } })).toBe(2)
      expect((await post(userA.userId, started.runId, 'resume')).status).toBe(409)
    })

    it('POST /heartbeat - propriétaire 200 sans changer la version ; autre utilisateur 404 ; sans jeton 401', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      const mine = await post(userA.userId, started.runId, 'heartbeat')
      expect(mine.status).toBe(200)
      expect(mine.body).toMatchObject({ runId: started.runId, status: 'active', version: started.version })
      expect((await post(userB.userId, started.runId, 'heartbeat')).status).toBe(404)
      expect((await request(app).post(`${API}/${started.runId}/heartbeat`).send({})).status).toBe(401)
    })

    it('pause / finish / abandon - parcours d\'un autre utilisateur - répondent 404', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      for (const action of ['pause', 'resume', 'finish', 'abandon']) {
        expect((await post(userB.userId, started.runId, action)).status).toBe(404)
      }
    })

    it('finish - version périmée - répond 409 avec l\'état actuel', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      await post(userA.userId, started.runId, 'pause')
      const response = await post(userA.userId, started.runId, 'finish', { expectedVersion: 1 })
      expect(response.status).toBe(409)
      expect(response.body.currentState).toMatchObject({ status: 'paused', version: 2 })
    })
  })

  describe('bilan', () => {
    const summary = (userId, runId) => request(app).get(`${API}/${runId}/summary`).set(auth(userId))

    it('summary - après un bloc Leitner - distingue effort et réussite', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      const stepId = started.nextActivity.stepId
      await request(app).post(`${API}/${started.runId}/steps/${stepId}/events`).set(auth(userA.userId)).send({ event: 'start' })
      await answer(started.runId, [true, true, false, false, false, false])
      await request(app).post(`${API}/${started.runId}/steps/${stepId}/events`).set(auth(userA.userId)).send({ event: 'complete' })

      const response = await summary(userA.userId, started.runId)
      expect(response.status).toBe(200)
      expect(response.body.effort).toMatchObject({ cardsProcessed: 6, completedActivities: 1 })
      expect(response.body.success.recall).toMatchObject({ sample: 6, sufficient: true, excludedUnreliable: 0 })
      expect(response.body.success.recall.rate).toBeCloseTo(33.33, 1)
      expect(response.body.activities).toEqual([expect.objectContaining({ type: 'LEITNER', status: 'completed' })])
      expect(response.body.mastery).toMatchObject({ before: 0, after: 0, levelAfter: 'low', advancedCards: 2, resetCards: 4 })
      expect(response.body.remaining).toEqual({ dueCards: 0, nextReviewAt: null })
    })

    it('summary - peu de réponses - données insuffisantes plutôt qu\'un taux trompeur', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      await answer(started.runId, [true, true])
      const { body } = await summary(userA.userId, started.runId)
      expect(body.success.recall).toEqual({ rate: null, sample: 2, sufficient: false, excludedUnreliable: 0 })
      expect(body.effort.cardsProcessed).toBe(2)
      expect(body.remaining.dueCards).toBe(4)
    })

    it('summary - étapes passées - listées à part et non comptées comme effectuées', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      await request(app).post(`${API}/${started.runId}/steps/${started.nextActivity.stepId}/events`).set(auth(userA.userId)).send({ event: 'skip' })
      const { body } = await summary(userA.userId, started.runId)
      expect(body.skippedActivities).toEqual(['LEITNER'])
      expect(body.activities).toEqual([])
      expect(body.effort.completedActivities).toBe(0)
    })

    it('summary - parcours d\'un autre utilisateur - répond 404', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      expect((await summary(userB.userId, started.runId)).status).toBe(404)
    })
  })

  describe('réponses aux cartes rattachées à un parcours (POST /leitnercards/response)', () => {
    const RESPONSE_URL = '/api/v1/leitnercards/response'
    const grade = (isCorrect, extra = {}) => ({ is_correct: isCorrect, score: isCorrect ? 0.9 : 0.1, explanation: 'test', decision_zone: isCorrect ? 'high' : 'low', ...extra })
    const reply = (userId, cardIndex, runId) =>
      request(app)
        .post(RESPONSE_URL)
        .set(auth(userId))
        .send({ cardId: cards[cardIndex].idCard, studentAnswer: 'Paris', ...(runId ? { runId } : {}) })
    const startLeitnerStep = async (overrides = {}) => {
      const session = await createSession(overrides)
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      await request(app).post(`${API}/${started.runId}/steps/${started.nextActivity.stepId}/events`).set(auth(userA.userId)).send({ event: 'start' })
      return started
    }

    it('avec runId - journalise chaque réponse puis alimente la décision suivante', async () => {
      const started = await startLeitnerStep()
      const flags = [true, true, false, false, false, false]
      for (let i = 0; i < flags.length; i += 1) {
        gradingService.grade.mockResolvedValueOnce(grade(flags[i]))
        expect((await reply(userA.userId, i, started.runId)).status).toBe(200)
      }
      const rows = await LeitnerAttempt.findAll({ where: { runId: started.runId }, order: [['id', 'ASC']], raw: true })
      expect(rows.map((r) => [r.idCard, Boolean(r.isCorrect), Boolean(r.isReliable)])).toEqual(
        flags.map((f, i) => [cards[i].idCard, f, true])
      )
      const done = await request(app).post(`${API}/${started.runId}/steps/${started.nextActivity.stepId}/events`).set(auth(userA.userId)).send({ event: 'complete' })
      expect(done.body.nextActivity).toMatchObject({ type: 'REMEDIATION', parameters: { severity: 'high' } })
    })

    it('validation sans réponse (« je ne sais pas ») - 200, carte ratée et journalisée, aucune correction IA', async () => {
      const started = await startLeitnerStep()
      gradingService.grade.mockClear()
      for (const blank of ['', '   ']) {
        const response = await request(app)
          .post(RESPONSE_URL)
          .set(auth(userA.userId))
          .send({ cardId: cards[blank === '' ? 0 : 1].idCard, studentAnswer: blank, runId: started.runId })
        expect(response.status).toBe(200)
        expect(response.body).toMatchObject({ success: false, score: 0 })
        expect(response.body.correction).toBeTruthy()
      }
      expect(gradingService.grade).not.toHaveBeenCalled()
      const rows = await LeitnerAttempt.findAll({ where: { runId: started.runId }, order: [['id', 'ASC']], raw: true })
      expect(rows.map((r) => [r.idCard, Boolean(r.isCorrect), Boolean(r.isReliable)])).toEqual([
        [cards[0].idCard, false, true],
        [cards[1].idCard, false, true]
      ])
      expect((await LeitnerCard.findByPk(cards[0].idCard)).review_count).toBe(1)
    })

    it('toutes les cartes du bloc validées sans réponse - comptées comme traitées dans les conditions du créneau', async () => {
      const started = await startLeitnerStep()
      for (const card of cards) {
        const response = await request(app).post(RESPONSE_URL).set(auth(userA.userId)).send({ cardId: card.idCard, studentAnswer: '', runId: started.runId })
        expect(response.status).toBe(200)
      }
      const finished = await request(app).post(`${API}/${started.runId}/finish`).set(auth(userA.userId)).send({})
      expect(finished.body.requirements).toMatchObject({ cardsRequired: cards.length, cardsAnswered: cards.length })
    })

    it('réponse vide sans runId (mode libre) - toujours refusée en 400', async () => {
      const response = await request(app).post(RESPONSE_URL).set(auth(userA.userId)).send({ cardId: cards[0].idCard, studentAnswer: '  ' })
      expect(response.status).toBe(400)
      expect(await LeitnerAttempt.count()).toBe(0)
    })

    it('réponse absente ou non textuelle, même avec runId - 400', async () => {
      const started = await startLeitnerStep()
      for (const body of [{}, { studentAnswer: null }, { studentAnswer: 12 }]) {
        const response = await request(app).post(RESPONSE_URL).set(auth(userA.userId)).send({ cardId: cards[0].idCard, runId: started.runId, ...body })
        expect(response.status).toBe(400)
      }
      expect(await LeitnerAttempt.count()).toBe(0)
    })

    it('sans runId - comportement historique : la carte progresse, rien n\'est journalisé', async () => {
      gradingService.grade.mockResolvedValueOnce(grade(true))
      const response = await reply(userA.userId, 0)
      expect(response.status).toBe(200)
      expect(await LeitnerAttempt.count()).toBe(0)
      expect((await LeitnerCard.findByPk(cards[0].idCard)).review_count).toBe(1)
    })

    it('parcours d\'un autre utilisateur - 404 avant toute correction, carte intacte', async () => {
      const started = await startLeitnerStep()
      gradingService.grade.mockClear()
      const response = await reply(userB.userId, 0, started.runId)
      expect(response.status).toBe(404)
      expect(response.body.message).toBe('Parcours de révision introuvable.')
      expect(gradingService.grade).not.toHaveBeenCalled()
      expect((await LeitnerCard.findByPk(cards[0].idCard)).review_count).toBe(0)
    })

    it('parcours en pause - 409, aucune correction ni journal', async () => {
      const started = await startLeitnerStep()
      await request(app).post(`${API}/${started.runId}/pause`).set(auth(userA.userId)).send({})
      gradingService.grade.mockClear()
      const response = await reply(userA.userId, 0, started.runId)
      expect(response.status).toBe(409)
      expect(gradingService.grade).not.toHaveBeenCalled()
      expect(await LeitnerAttempt.count()).toBe(0)
    })

    it('rappel non démarré - 409 ; démarré - accepté', async () => {
      const session = await createSession()
      const { body: started } = await start(userA.userId, { revisionSessionId: session.id })
      gradingService.grade.mockResolvedValue(grade(true))
      expect((await reply(userA.userId, 0, started.runId)).status).toBe(409)
      await request(app).post(`${API}/${started.runId}/steps/${started.nextActivity.stepId}/events`).set(auth(userA.userId)).send({ event: 'start' })
      expect((await reply(userA.userId, 0, started.runId)).status).toBe(200)
    })

    it('carte absente du bloc en cours - 400, carte intacte', async () => {
      const started = await startLeitnerStep()
      const extra = await Question.create({ statement: 'Hors bloc', questionPosition: 9, type: 'text' })
      await Response.create({ content: 'Paris', correction: true, idQuestion: extra.idQuestion })
      const box = await LeitnerBox.findOne({ where: { idSystem: system.idSystem } })
      const outside = await LeitnerCard.create({ idQuestion: extra.idQuestion, idBox: box.idBox })
      gradingService.grade.mockClear()
      const response = await request(app).post(RESPONSE_URL).set(auth(userA.userId)).send({ cardId: outside.idCard, studentAnswer: 'Paris', runId: started.runId })
      expect(response.status).toBe(400)
      expect(response.body.message).toBe('Cette carte ne fait pas partie du bloc en cours.')
      expect(gradingService.grade).not.toHaveBeenCalled()
      await outside.destroy()
    })

    it('carte d\'un autre système - 400', async () => {
      const started = await startLeitnerStep()
      const otherSystem = await LeitnerSystem.create({ name: 'Autre', idUser: userA.userId })
      const box = await LeitnerBox.create({ level: 1, intervall: 10, color: 222222, idSystem: otherSystem.idSystem })
      const question = await Question.create({ statement: 'Ailleurs', questionPosition: 9, type: 'text' })
      await Response.create({ content: 'Paris', correction: true, idQuestion: question.idQuestion })
      const foreign = await LeitnerCard.create({ idQuestion: question.idQuestion, idBox: box.idBox })
      const response = await request(app).post(RESPONSE_URL).set(auth(userA.userId)).send({ cardId: foreign.idCard, studentAnswer: 'Paris', runId: started.runId })
      expect(response.status).toBe(400)
      expect(response.body.message).toBe('Cette carte n\'appartient pas au système du parcours.')
    })

    it('correction dégradée - journalisée non fiable et exclue du bilan', async () => {
      const started = await startLeitnerStep()
      gradingService.grade.mockResolvedValueOnce(grade(true, { degraded: true, degraded_message: 'repli' }))
      gradingService.grade.mockResolvedValueOnce(grade(false))
      const first = await reply(userA.userId, 0, started.runId)
      expect(first.body.degraded).toBe(true)
      await reply(userA.userId, 1, started.runId)
      const rows = await LeitnerAttempt.findAll({ where: { runId: started.runId }, order: [['id', 'ASC']], raw: true })
      expect(rows.map((r) => Boolean(r.isReliable))).toEqual([false, true])
      const { body } = await request(app).get(`${API}/${started.runId}/summary`).set(auth(userA.userId))
      expect(body.success.recall).toMatchObject({ sample: 1, excludedUnreliable: 1, sufficient: false, rate: null })
    })

    it('même carte répondue deux fois - les deux sont journalisées, seule la première compte pour le rappel', async () => {
      const started = await startLeitnerStep()
      gradingService.grade.mockResolvedValueOnce(grade(false))
      gradingService.grade.mockResolvedValueOnce(grade(true))
      await reply(userA.userId, 0, started.runId)
      await reply(userA.userId, 0, started.runId)
      expect(await LeitnerAttempt.count({ where: { runId: started.runId } })).toBe(2)
      const metrics = await attemptService.getRunMetrics(started.runId, userA.userId)
      expect(metrics).toMatchObject({ reviewedCards: 1, reliableFirstAttempts: 1, correctFirstAttempts: 0, recallRate: 0 })
    })

    it('correction IA indisponible (503) - aucune tentative journalisée', async () => {
      const started = await startLeitnerStep()
      gradingService.grade.mockRejectedValueOnce(Object.assign(new Error('IA indisponible'), { statusCode: 503 }))
      const response = await reply(userA.userId, 0, started.runId)
      expect(response.status).toBe(503)
      expect(await LeitnerAttempt.count()).toBe(0)
    })
  })

  describe('erreurs système', () => {
    it('erreur inattendue - répond 500 avec un message générique sans fuite et la journalise', async () => {
      jest.spyOn(adaptiveRevisionService, 'getRun').mockRejectedValueOnce(new Error('détail interne sensible'))
      const response = await request(app).get(`${API}/1`).set(auth(userA.userId))
      expect(response.status).toBe(500)
      expect(response.body).toEqual({ message: 'Erreur lors de la lecture du parcours de révision.' })
      expect(logger.error).toHaveBeenCalledWith('détail interne sensible')
    })
  })
})
