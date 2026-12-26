// Tests fonctionnels du parcours de révision adaptative (C-07.04).
// Base SQLite en mémoire, services et modèles réels : le moteur de décision, la machine à états, les droits et la
// concurrence sont exercés ensemble. Seule l'horloge du service est contrôlée.

process.env.AUTH_JWT_SECRET = 'test-secret'
process.env.NODE_ENV = 'test'
process.env.VITE_FRONT_URL = 'http://localhost:5173'
process.env.DB_STORAGE = ':memory:'

jest.mock('../../jobs/fifo.cron', () => ({ startFifoCron: jest.fn() }))
jest.mock('../../jobs/reminder.worker', () => ({ startReminderWorker: jest.fn() }))
jest.mock('../../jobs/reminder.queue', () => ({ getReminderQueue: jest.fn(), closeReminderQueue: jest.fn() }))
jest.mock('../../jobs/kpiAlert.cron', () => ({ startKpiAlertCron: jest.fn() }))
jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))

const bcrypt = require('bcryptjs')
const dayjs = require('dayjs')
const {
  syncModels,
  LeitnerSystem,
  LeitnerBox,
  LeitnerCard,
  Question,
  User,
  Role,
  Subject,
  Test,
  TestResult,
  Diagramme,
  RevisionSession,
  AdaptiveRevisionRun,
  AdaptiveRevisionStep,
  LeitnerAttempt,
  LeitnerReviewSession,
  instance
} = require('../../models')
const service = require('../../services/AdaptiveRevision.service')
const attemptService = require('../../services/LeitnerAttempt.service')
const leitnerReviewSessionService = require('../../services/LeitnerReviewSession.service')
const kpiService = require('../../services/Kpi.service')

const T0 = new Date('2026-12-03T09:00:00.000Z')
const at = (seconds) => new Date(T0.getTime() + seconds * 1000)

let userA
let userB
let system
let cards
let map
let subject
let exerciseTest
let clock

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
    idTest: null,
    ...overrides
  })

const stepsOf = async (runId) =>
  (await AdaptiveRevisionStep.findAll({ where: { runId }, order: [['sequence', 'ASC']] })).map((s) => s.get({ plain: true }))
const typesOf = async (runId) => (await stepsOf(runId)).map((s) => `${s.activityType}:${s.status}`)

// Joue `correctFlags.length` réponses sur les premières cartes : true = juste.
const answer = async (runId, correctFlags) => {
  for (let i = 0; i < correctFlags.length; i += 1) {
    await attemptService.recordAttempt({
      userId: userA.userId,
      idCard: cards[i].idCard,
      idSystem: system.idSystem,
      runId,
      isCorrect: correctFlags[i],
      isReliable: true
    })
  }
}

const startAndCompleteLeitner = async (flags) => {
  const session = await createSession()
  const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
  const stepId = started.nextActivity.stepId
  await service.applyStepEvent(started.runId, stepId, userA.userId, { event: 'start' })
  await answer(started.runId, flags)
  const view = await service.applyStepEvent(started.runId, stepId, userA.userId, { event: 'complete' })
  return { session, started, stepId, view }
}

describe('Parcours de révision adaptative (base réelle)', () => {
  beforeAll(async () => {
    await syncModels({ force: true })
    const role = await Role.create({ name: 'Étudiant' })
    userA = await createUser(role, 'a@test.fr')
    userB = await createUser(role, 'b@test.fr')
    subject = await Subject.create({ name: 'Histoire' })
    map = await Diagramme.create({ mmName: 'Carte', mindMapJson: {}, subjectId: subject.subjectId, userId: userA.userId })
    system = await LeitnerSystem.create({ name: 'Système ARE', idUser: userA.userId, idMindMap: map.idMindMap })
    const box = await LeitnerBox.create({ level: 1, intervall: 10, color: 111111, idSystem: system.idSystem })
    cards = []
    for (let i = 0; i < 6; i += 1) {
      const question = await Question.create({ statement: `Question ${i}`, questionPosition: i + 1, type: 'text' })
      cards.push(await LeitnerCard.create({ idQuestion: question.idQuestion, idBox: box.idBox }))
    }
    exerciseTest = await Test.create({ name: 'Série liée', subjectId: subject.subjectId, userId: userA.userId })
  })

  beforeEach(async () => {
    clock = jest.spyOn(service, '_now').mockReturnValue(T0)
    await LeitnerAttempt.destroy({ where: {} })
    await AdaptiveRevisionStep.destroy({ where: {} })
    await AdaptiveRevisionRun.destroy({ where: {} })
    await RevisionSession.destroy({ where: {} })
    await TestResult.destroy({ where: {} })
    await LeitnerReviewSession.destroy({ where: {} })
    await system.update({ idMindMap: map.idMindMap })
  })

  afterEach(() => clock.mockRestore())

  describe('startRun', () => {
    it('startRun - séance avec cartes dues - propose le rappel Leitner borné et conserve les indicateurs initiaux', async () => {
      const session = await createSession()
      const view = await service.startRun(userA.userId, { revisionSessionId: session.id })
      expect(view).toMatchObject({ status: 'active', version: 1, allocatedSeconds: 1800, remainingSeconds: 1800 })
      expect(view.nextActivity).toMatchObject({ type: 'LEITNER', reasonCode: 'DUE_CARDS', resourceId: system.idSystem, status: 'offered' })
      expect(view.nextActivity.parameters.cardIds).toHaveLength(6)
      const run = await AdaptiveRevisionRun.findByPk(view.runId)
      expect(run.initialMetrics).toMatchObject({ totalCards: 6, mastery: 0, masteryLevel: 'low', coverage: 0 })
      expect(run.policyVersion).toBe('are-v1.0')
    })

    it('startRun - nouveau chapitre - propose d\'abord la carte mentale', async () => {
      const session = await createSession()
      const view = await service.startRun(userA.userId, { revisionSessionId: session.id, chapterIsNew: true })
      expect(view.nextActivity).toMatchObject({ type: 'MINDMAP', reasonCode: 'INITIAL_LEARNING', resourceId: map.idMindMap })
    })

    it('startRun - même séance démarrée deux fois - retrouve le même parcours sans doublon', async () => {
      const session = await createSession()
      const first = await service.startRun(userA.userId, { revisionSessionId: session.id })
      const second = await service.startRun(userA.userId, { revisionSessionId: session.id })
      expect(second.runId).toBe(first.runId)
      expect([first.resumed, second.resumed]).toEqual([false, true])
      expect(await AdaptiveRevisionRun.count()).toBe(1)
      expect(await AdaptiveRevisionStep.count()).toBe(1)
    })

    it('startRun - démarrage concurrent qui passe le contrôle initial - index unique rattrapé et parcours gagnant retourné', async () => {
      const session = await createSession()
      const first = await service.startRun(userA.userId, { revisionSessionId: session.id })
      // Simule la course : le contrôle « parcours déjà ouvert » ne voit rien, l'insertion se heurte à l'index unique.
      jest.spyOn(service, '_findOpenRun').mockResolvedValueOnce(null)
      const second = await service.startRun(userA.userId, { revisionSessionId: session.id })
      expect(second.runId).toBe(first.runId)
      expect(await AdaptiveRevisionRun.count()).toBe(1)
      expect(await AdaptiveRevisionStep.count()).toBe(1)
    })

    it('startRun - séance d\'un autre utilisateur - répond 404', async () => {
      const session = await createSession()
      await expect(service.startRun(userB.userId, { revisionSessionId: session.id })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('startRun - séance inexistante ou absente - répond 404 puis 400', async () => {
      await expect(service.startRun(userA.userId, { revisionSessionId: 99999 })).rejects.toMatchObject({ statusCode: 404 })
      await expect(service.startRun(userA.userId, {})).rejects.toMatchObject({ statusCode: 400 })
      await expect(service.startRun(userA.userId)).rejects.toMatchObject({ statusCode: 400 })
    })

    it('startRun - durée explicite - bornée entre 60 et 14400 secondes', async () => {
      const session = await createSession()
      await expect(service.startRun(userA.userId, { revisionSessionId: session.id, allocatedSeconds: 10 })).rejects.toMatchObject({ statusCode: 400 })
      await expect(service.startRun(userA.userId, { revisionSessionId: session.id, allocatedSeconds: 99999 })).rejects.toMatchObject({ statusCode: 400 })
      await expect(service.startRun(userA.userId, { revisionSessionId: session.id, allocatedSeconds: 'abc' })).rejects.toMatchObject({ statusCode: 400 })
      const ok = await service.startRun(userA.userId, { revisionSessionId: session.id, allocatedSeconds: 600 })
      expect(ok.allocatedSeconds).toBe(600)
    })

    it('startRun - créneau vide sans durée explicite - répond 400', async () => {
      const session = await createSession({ startTime: '09:00:00', endTime: '09:00:00' })
      await expect(service.startRun(userA.userId, { revisionSessionId: session.id })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('startRun - séance sans aucune ressource - bilan avec motif explicite', async () => {
      const session = await createSession({ idSystem: null })
      const view = await service.startRun(userA.userId, { revisionSessionId: session.id })
      expect(view.nextActivity).toMatchObject({ type: 'SUMMARY', reasonCode: 'NO_RESOURCE' })
    })

    it('startRun - système d\'un autre utilisateur non partagé - ressource ignorée, aucune fuite', async () => {
      const session = await createSession({ userId: userB.userId })
      const view = await service.startRun(userB.userId, { revisionSessionId: session.id })
      expect(view.nextActivity.reasonCode).toBe('NO_RESOURCE')
      expect((await AdaptiveRevisionRun.findByPk(view.runId)).idSystem).toBeNull()
    })

    it('startRun - créneau très court - bilan plutôt qu\'un bloc qui ne tient pas', async () => {
      const session = await createSession()
      const view = await service.startRun(userA.userId, { revisionSessionId: session.id, allocatedSeconds: 60 })
      expect(view.nextActivity).toMatchObject({ type: 'SUMMARY', reasonCode: 'NO_PRIORITY_ACTIVITY' })
    })
  })

  describe('contraintes de la base', () => {
    it('index unique partiel - deuxième parcours actif pour le même créneau - refusé', async () => {
      const session = await createSession()
      const base = { userId: userA.userId, revisionSessionId: session.id, allocatedSeconds: 600, policyVersion: 'x' }
      await AdaptiveRevisionRun.create({ ...base, status: 'active' })
      await expect(AdaptiveRevisionRun.create({ ...base, status: 'paused' })).rejects.toThrow()
    })

    it('index unique partiel - nouveau parcours après un parcours terminé - autorisé', async () => {
      const session = await createSession()
      const base = { userId: userA.userId, revisionSessionId: session.id, allocatedSeconds: 600, policyVersion: 'x' }
      await AdaptiveRevisionRun.create({ ...base, status: 'completed' })
      await expect(AdaptiveRevisionRun.create({ ...base, status: 'active' })).resolves.toBeTruthy()
    })

    it('journal de tentatives - parcours inexistant - rejeté par la clé étrangère', async () => {
      await expect(
        attemptService.recordAttempt({ userId: userA.userId, idCard: cards[0].idCard, idSystem: system.idSystem, runId: 99999, isCorrect: true, isReliable: true })
      ).rejects.toThrow()
    })

    it('suppression d\'un parcours - supprime ses étapes et ses tentatives', async () => {
      const session = await createSession()
      const view = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await answer(view.runId, [true, false])
      await AdaptiveRevisionRun.destroy({ where: { id: view.runId } })
      expect(await AdaptiveRevisionStep.count()).toBe(0)
      expect(await LeitnerAttempt.count()).toBe(0)
    })
  })

  describe('getRun', () => {
    it('getRun - parcours d\'un autre utilisateur - répond 404 sans révéler son existence', async () => {
      const session = await createSession()
      const view = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await expect(service.getRun(view.runId, userB.userId)).rejects.toMatchObject({ statusCode: 404 })
      await expect(service.getRun(99999, userA.userId)).rejects.toMatchObject({ statusCode: 404 })
    })
  })

  describe('applyStepEvent', () => {
    it('applyStepEvent - bloc Leitner terminé avec rappel faible - métriques calculées par le serveur puis remédiation', async () => {
      const { started, stepId, view } = await startAndCompleteLeitner([true, true, false, false, false, false])
      const [leitner] = await stepsOf(started.runId)
      expect(leitner).toMatchObject({ id: stepId, status: 'completed' })
      expect(leitner.metrics).toMatchObject({ reviewedCards: 6, reliableFirstAttempts: 6, correctFirstAttempts: 2, excludedUnreliableAttempts: 0 })
      expect(leitner.metrics.recallRate).toBeCloseTo(33.33, 1)
      expect(view.nextActivity).toMatchObject({ type: 'REMEDIATION', reasonCode: 'PRACTICE_DIFFICULTIES', parameters: { severity: 'high' } })
      expect(view.version).toBeGreaterThan(started.version)
    })

    it('applyStepEvent - bon rappel - pas de remédiation, bilan quand tout est traité', async () => {
      const { view } = await startAndCompleteLeitner([true, true, true, true, true, true])
      expect(view.nextActivity).toMatchObject({ type: 'SUMMARY', reasonCode: 'NO_FURTHER_USEFUL_ACTIVITY' })
    })

    it('applyStepEvent - même événement rejoué - retourne le même état sans nouvelle étape ni changement de version', async () => {
      const { started, stepId, view } = await startAndCompleteLeitner([true, false, false, false, false, false])
      const replay = await service.applyStepEvent(started.runId, stepId, userA.userId, { event: 'complete' })
      expect(replay).toEqual(view)
      expect(await AdaptiveRevisionStep.count({ where: { runId: started.runId } })).toBe(2)
    })

    it('applyStepEvent - version périmée - répond 409 avec l\'état actuel pour resynchroniser', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start', expectedVersion: 1 })
      const stale = service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'skip', expectedVersion: 1 })
      await expect(stale).rejects.toMatchObject({ statusCode: 409, currentState: expect.objectContaining({ runId: started.runId, version: 2 }) })
    })

    it('mise à jour conditionnelle - parcours modifié entre lecture et écriture - refusée (409) sans rien écrire', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      const staleRun = await AdaptiveRevisionRun.findByPk(started.runId) // version 1
      await service.pauseRun(started.runId, userA.userId) // une autre requête passe avant : version 2
      await expect(
        instance.transaction((transaction) => service._bumpRun(staleRun, { status: 'completed' }, transaction))
      ).rejects.toMatchObject({ statusCode: 409, currentState: expect.objectContaining({ status: 'paused', version: 2 }) })
      expect((await AdaptiveRevisionRun.findByPk(started.runId)).status).toBe('paused')
    })

    it('applyStepEvent - terminer une étape non démarrée - répond 409', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await expect(service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'complete' })).rejects.toMatchObject({ statusCode: 409 })
    })

    it('applyStepEvent - événement inconnu - répond 400 ; étape d\'un autre parcours - répond 404', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await expect(service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'exploser' })).rejects.toMatchObject({ statusCode: 400 })
      await expect(service.applyStepEvent(started.runId, 99999, userA.userId, { event: 'start' })).rejects.toMatchObject({ statusCode: 404 })
      await expect(service.applyStepEvent(started.runId, started.nextActivity.stepId, userB.userId, { event: 'start' })).rejects.toMatchObject({ statusCode: 404 })
    })

    it('applyStepEvent - remédiation passée - jamais reproposée', async () => {
      const { started, view } = await startAndCompleteLeitner([true, false, false, false, false, false])
      expect(view.nextActivity.type).toBe('REMEDIATION')
      const next = await service.applyStepEvent(started.runId, view.nextActivity.stepId, userA.userId, { event: 'skip' })
      expect(next.nextActivity.type).toBe('SUMMARY')
      expect(await typesOf(started.runId)).toEqual(['LEITNER:completed', 'REMEDIATION:skipped', 'SUMMARY:offered'])
    })

    it('applyStepEvent - remédiation consultée - rappel ciblé des cartes échouées encore dues, puis bilan sans nouvelle remédiation', async () => {
      const { started, view } = await startAndCompleteLeitner([true, false, false, false, false, false])
      const stepId = view.nextActivity.stepId
      await service.applyStepEvent(started.runId, stepId, userA.userId, { event: 'start' })
      const done = await service.applyStepEvent(started.runId, stepId, userA.userId, { event: 'complete' })
      expect(done.nextActivity).toMatchObject({
        type: 'TARGETED_RECALL',
        reasonCode: 'TARGETED_RETRY',
        parameters: { officialReview: true, cardIds: cards.slice(1).map((c) => c.idCard) }
      })
      const last = await service.applyStepEvent(started.runId, done.nextActivity.stepId, userA.userId, { event: 'skip' })
      expect(last.nextActivity.type).toBe('SUMMARY')
      expect(await typesOf(started.runId)).toEqual(['LEITNER:completed', 'REMEDIATION:completed', 'TARGETED_RECALL:skipped', 'SUMMARY:offered'])
    })

    it('applyStepEvent - bloc passé sans carte traitée - pas relancé avec les mêmes cartes', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      const stepId = started.nextActivity.stepId
      await service.applyStepEvent(started.runId, stepId, userA.userId, { event: 'start' })
      const view = await service.applyStepEvent(started.runId, stepId, userA.userId, { event: 'complete' })
      expect(view.nextActivity.type).not.toBe('LEITNER')
    })

    it('applyStepEvent - bloc Leitner refusé - pas reproposé', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      const view = await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'skip' })
      expect(view.nextActivity.type).toBe('SUMMARY')
    })

    it('applyStepEvent - carte mentale passée - pas reproposée en boucle', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id, chapterIsNew: true })
      expect(started.nextActivity.type).toBe('MINDMAP')
      const view = await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'skip' })
      expect(view.nextActivity.type).toBe('LEITNER')
      expect(await typesOf(started.runId)).toEqual(['MINDMAP:skipped', 'LEITNER:offered'])
    })
  })

  describe('exercices', () => {
    const startExercise = async () => {
      const session = await createSession({ idSystem: null, idTest: exerciseTest.testId })
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start' })
      return started
    }

    it('applyStepEvent - série liée seule - propose l\'exercice', async () => {
      const session = await createSession({ idSystem: null, idTest: exerciseTest.testId })
      const view = await service.startRun(userA.userId, { revisionSessionId: session.id })
      expect(view.nextActivity).toMatchObject({ type: 'EXERCISE', resourceId: exerciseTest.testId })
    })

    it('applyStepEvent - exercice terminé sans résultat enregistré - répond 400', async () => {
      const started = await startExercise()
      await expect(service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'complete' })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('applyStepEvent - résultat d\'un autre utilisateur ou d\'une autre série - répond 400', async () => {
      const started = await startExercise()
      const foreign = await TestResult.create({ testId: exerciseTest.testId, userId: userB.userId, score: 9, total: 10 })
      const otherTest = await Test.create({ name: 'Autre', subjectId: subject.subjectId, userId: userA.userId })
      const wrongTest = await TestResult.create({ testId: otherTest.testId, userId: userA.userId, score: 9, total: 10 })
      for (const resultReference of [foreign.resultId, wrongTest.resultId, 99999]) {
        await expect(
          service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'complete', resultReference })
        ).rejects.toMatchObject({ statusCode: 400 })
      }
    })

    it('applyStepEvent - résultat valide - enregistre la référence et le score réel puis propose le bilan', async () => {
      const started = await startExercise()
      const result = await TestResult.create({ testId: exerciseTest.testId, userId: userA.userId, score: 7, total: 10, completedAt: at(10) })
      clock.mockReturnValue(at(20))
      const view = await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'complete', resultReference: result.resultId })
      const [step] = await stepsOf(started.runId)
      expect(step).toMatchObject({ status: 'completed', resultReference: result.resultId })
      expect(step.metrics).toEqual({ score: 7, total: 10, rate: 70 })
      expect(view.nextActivity.type).toBe('SUMMARY')
    })

    it('startRun - exercice déjà réussi à plus de 85 % - pas reproposé', async () => {
      await TestResult.create({ testId: exerciseTest.testId, userId: userA.userId, score: 9, total: 10 })
      const session = await createSession({ idSystem: null, idTest: exerciseTest.testId })
      const view = await service.startRun(userA.userId, { revisionSessionId: session.id })
      expect(view.nextActivity.type).toBe('SUMMARY')
    })
  })

  describe('pause, reprise, clôture', () => {
    it('pauseRun puis resumeRun - le temps passé en pause n\'est pas décompté', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start' })

      clock.mockReturnValue(at(100))
      const paused = await service.pauseRun(started.runId, userA.userId)
      expect(paused).toMatchObject({ status: 'paused', remainingSeconds: 1700, nextActivity: null })
      expect((await stepsOf(started.runId))[0].status).toBe('interrupted')

      clock.mockReturnValue(at(500))
      expect((await service.getRun(started.runId, userA.userId)).remainingSeconds).toBe(1700)
      const resumed = await service.resumeRun(started.runId, userA.userId)
      expect(resumed.status).toBe('active')
      expect(resumed.remainingSeconds).toBe(1700)

      clock.mockReturnValue(at(600))
      expect((await service.getRun(started.runId, userA.userId)).remainingSeconds).toBe(1600)
    })

    it('pauseRun - répétée - idempotente ; resumeRun sur un parcours actif - idempotente', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      const first = await service.pauseRun(started.runId, userA.userId)
      expect(await service.pauseRun(started.runId, userA.userId)).toEqual(first)
      const resumed = await service.resumeRun(started.runId, userA.userId)
      expect(await service.resumeRun(started.runId, userA.userId)).toEqual(resumed)
    })

    it('resumeRun - activité proposée non démarrée et toujours réalisable - conservée', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await service.pauseRun(started.runId, userA.userId)
      const resumed = await service.resumeRun(started.runId, userA.userId)
      expect(resumed.nextActivity.stepId).toBe(started.nextActivity.stepId)
    })

    it('resumeRun - carte mentale en cours, même mise en pause deux fois - reproposée puis suite normale', async () => {
      const session = await createSession()
      let view = await service.startRun(userA.userId, { revisionSessionId: session.id, chapterIsNew: true })
      const send = (event) => service.applyStepEvent(view.runId, view.nextActivity.stepId, userA.userId, { event })
      for (let i = 0; i < 2; i += 1) {
        await send('start')
        await service.pauseRun(view.runId, userA.userId)
        view = await service.resumeRun(view.runId, userA.userId)
        expect(view.nextActivity).toMatchObject({ type: 'MINDMAP', reasonCode: 'INITIAL_LEARNING', status: 'offered' })
      }
      await send('start')
      view = await send('complete')
      expect(view.nextActivity.type).toBe('LEITNER')
      const summary = await service.getSummary(view.runId, userA.userId)
      expect(summary.effort.completedActivities).toBe(1)
    })

    it('resumeRun - exercice en cours - reproposé, exigé une seule fois, créneau validé à la clôture', async () => {
      const session = await createSession({ idSystem: null, idTest: exerciseTest.testId })
      let view = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await service.applyStepEvent(view.runId, view.nextActivity.stepId, userA.userId, { event: 'start' })
      await service.pauseRun(view.runId, userA.userId)
      view = await service.resumeRun(view.runId, userA.userId)
      expect(view.nextActivity).toMatchObject({ type: 'EXERCISE', resourceId: exerciseTest.testId })

      const stepId = view.nextActivity.stepId
      await service.applyStepEvent(view.runId, stepId, userA.userId, { event: 'start' })
      const result = await TestResult.create({ testId: exerciseTest.testId, userId: userA.userId, score: 9, total: 10, completedAt: at(10) })
      await service.applyStepEvent(view.runId, stepId, userA.userId, { event: 'complete', resultReference: result.resultId })
      const finished = await service.finishRun(view.runId, userA.userId)
      expect(finished).toMatchObject({ outcome: 'completed', slotValidated: true })
      expect(finished.requirements).toMatchObject({ exercisesRequired: 1, exercisesDone: 1 })
    })

    it('séance liée à un système et à une série - l\'exercice est proposé après les cartes', async () => {
      const session = await createSession({ idTest: exerciseTest.testId })
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      expect(started.nextActivity.type).toBe('LEITNER')
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start' })
      await answer(started.runId, [true, true, true, true, true, true])
      const view = await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'complete' })
      expect(view.nextActivity).toMatchObject({ type: 'EXERCISE', resourceId: exerciseTest.testId })
    })

    it('resumeRun - bloc Leitner interrompu - ne repropose que les cartes sans réponse', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start' })
      await answer(started.runId, [true, true])
      await service.pauseRun(started.runId, userA.userId)
      const resumed = await service.resumeRun(started.runId, userA.userId)
      expect(resumed.nextActivity.type).toBe('LEITNER')
      expect(resumed.nextActivity.parameters.cardIds).toEqual(cards.slice(2).map((c) => c.idCard))
    })

    it('resumeRun - carte mentale supprimée pendant la pause - activité invalidée et décision refaite', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id, chapterIsNew: true })
      expect(started.nextActivity.type).toBe('MINDMAP')
      await service.pauseRun(started.runId, userA.userId)
      await Diagramme.destroy({ where: { idMindMap: map.idMindMap } })
      const resumed = await service.resumeRun(started.runId, userA.userId)
      expect(resumed.nextActivity.type).toBe('LEITNER')
      expect(await typesOf(started.runId)).toEqual(['MINDMAP:failed', 'LEITNER:offered'])
      map = await Diagramme.create({ mmName: 'Carte', mindMapJson: {}, subjectId: subject.subjectId, userId: userA.userId })
    })

    it('resumeRun - accès au système révoqué pendant la pause - bilan avec motif explicite', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await service.pauseRun(started.runId, userA.userId)
      await system.update({ idUser: userB.userId })
      try {
        const resumed = await service.resumeRun(started.runId, userA.userId)
        expect(resumed.nextActivity).toMatchObject({ type: 'SUMMARY', reasonCode: 'NO_RESOURCE' })
      } finally {
        await system.update({ idUser: userA.userId })
      }
    })

    it('finishRun - clôture le parcours, fige le temps et marque le bilan terminé ; rejouée, retourne le même état', async () => {
      const { started, view } = await startAndCompleteLeitner([true, true, true, true, true, true])
      expect(view.nextActivity.type).toBe('SUMMARY')
      clock.mockReturnValue(at(300))
      const finished = await service.finishRun(started.runId, userA.userId)
      expect(finished).toMatchObject({ status: 'completed', endReason: 'user_finished', nextActivity: null, remainingSeconds: 1500 })
      expect(await service.finishRun(started.runId, userA.userId)).toEqual(finished)
      expect((await stepsOf(started.runId)).pop()).toMatchObject({ activityType: 'SUMMARY', status: 'completed' })
      // C-07.07 : un travail réel a eu lieu, la clôture valide donc le créneau d'origine.
      expect(finished).toMatchObject({ outcome: 'completed', workDone: true, slotValidated: true })
      expect((await RevisionSession.findOne({ where: { userId: userA.userId } })).isDone).toBe(true)
    })

    it('finishRun - motif fourni - conservé', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      const finished = await service.finishRun(started.runId, userA.userId, { endReason: 'time_limit' })
      expect(finished.endReason).toBe('time_limit')
    })

    it('abandonRun - conserve les résultats enregistrés ; actions suivantes refusées', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await answer(started.runId, [true, false])
      const abandoned = await service.abandonRun(started.runId, userA.userId)
      expect(abandoned).toMatchObject({ status: 'abandoned', nextActivity: null })
      expect(await LeitnerAttempt.count({ where: { runId: started.runId } })).toBe(2)
      await expect(service.resumeRun(started.runId, userA.userId)).rejects.toMatchObject({ statusCode: 409 })
      await expect(service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start' })).rejects.toMatchObject({ statusCode: 409 })
    })

    it('finishRun - parcours terminé puis nouveau démarrage pour la même séance - crée un nouveau parcours', async () => {
      const session = await createSession()
      const first = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await service.finishRun(first.runId, userA.userId)
      const second = await service.startRun(userA.userId, { revisionSessionId: session.id })
      expect(second.runId).not.toBe(first.runId)
    })

    it('pauseRun / finishRun - version périmée - répond 409 avec l\'état actuel', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await service.pauseRun(started.runId, userA.userId, 1)
      await expect(service.finishRun(started.runId, userA.userId, { expectedVersion: 1 })).rejects.toMatchObject({
        statusCode: 409,
        currentState: expect.objectContaining({ status: 'paused', version: 2 })
      })
    })
  })

  describe('validation du créneau planifié (C-07.07)', () => {
    const today = () => dayjs().format('YYYY-MM-DD')
    const slotDone = async (id) => (await RevisionSession.findByPk(id)).isDone
    const startRun = async (overrides = {}, body = {}) => {
      const session = await createSession({ date: today(), ...overrides })
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id, ...body })
      return { session, started }
    }
    const playBlock = async (started, flags) => {
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start' })
      await answer(started.runId, flags)
    }
    const ALL_RIGHT = [true, true, true, true, true, true]
    // Bloc Leitner entièrement validé puis bilan atteint : le parcours est réellement terminé.
    const playWholeBlock = async (started, flags = ALL_RIGHT) => {
      await playBlock(started, flags)
      return service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'complete' })
    }

    it('démarrer ou avancer dans un parcours - ne valide jamais le créneau', async () => {
      const { session, started } = await startRun()
      expect(await slotDone(session.id)).toBe(false)
      await playBlock(started, [true, true, true, true, true, true])
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'complete' })
      expect(await slotDone(session.id)).toBe(false)
    })

    it('finishRun - travail Leitner réel - valide le créneau d\'origine par identifiant, pas les autres créneaux du système', async () => {
      const { session, started } = await startRun()
      const sibling = await createSession({ date: today(), name: 'Autre créneau, même système' })
      await playWholeBlock(started)

      const finished = await service.finishRun(started.runId, userA.userId)

      expect(finished).toMatchObject({ status: 'completed', outcome: 'completed', workDone: true, slotValidated: true })
      expect(await slotDone(session.id)).toBe(true)
      expect(await slotDone(sibling.id)).toBe(false)
    })

    it('finishRun - quelques cartes seulement validées - ne valide pas le créneau, indique ce qui reste', async () => {
      const { session, started } = await startRun()
      await playBlock(started, [true, false])
      const finished = await service.finishRun(started.runId, userA.userId)
      expect(finished).toMatchObject({ outcome: 'partial', workDone: true, slotValidated: false })
      expect(finished.requirements).toMatchObject({ cardsRequired: 6, cardsAnswered: 2, exercisesRequired: 0 })
      expect(await slotDone(session.id)).toBe(false)
    })

    it('finishRun - bloc Leitner passé sans répondre - ne valide pas le créneau', async () => {
      const { session, started } = await startRun()
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'skip' })
      const finished = await service.finishRun(started.runId, userA.userId)
      expect(finished.slotValidated).toBe(false)
      expect(await slotDone(session.id)).toBe(false)
    })

    it('finishRun - un système de 3 cartes se termine avec 3 cartes, sans seuil fixe', async () => {
      const small = await LeitnerSystem.create({ name: 'Petit', idUser: userA.userId, subjectId: subject.subjectId })
      const box = await LeitnerBox.create({ level: 1, intervall: 86400, color: 1, idSystem: small.idSystem })
      const smallCards = []
      for (let i = 0; i < 3; i += 1) {
        smallCards.push(await LeitnerCard.create({ idQuestion: cards[0].idQuestion, idBox: box.idBox, fifo: true, next_review_at: null }))
      }
      const { session, started } = await startRun({ idSystem: small.idSystem })
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start' })
      for (const card of smallCards) {
        await attemptService.recordAttempt({ userId: userA.userId, idCard: card.idCard, idSystem: small.idSystem, runId: started.runId, isCorrect: false, isReliable: true })
      }
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'complete' })
      const finished = await service.finishRun(started.runId, userA.userId)
      expect(finished).toMatchObject({ outcome: 'completed', slotValidated: true })
      expect(await slotDone(session.id)).toBe(true)
    })

    describe('clôture avant que le moteur ait proposé la suite', () => {
      it('toutes les cartes validées, bloc non terminé, aucun exercice lié - valide le créneau et enregistre le bilan', async () => {
        const { session, started } = await startRun()
        await playBlock(started, ALL_RIGHT) // bloc encore « en cours » : l'étudiant clique sur Terminer la séance
        const finished = await service.finishRun(started.runId, userA.userId)
        expect(finished).toMatchObject({ outcome: 'completed', slotValidated: true })
        expect(await slotDone(session.id)).toBe(true)
        const steps = await stepsOf(started.runId)
        expect(steps[steps.length - 1]).toMatchObject({ activityType: 'SUMMARY', status: 'completed' })
        // Le verdict ne dépend pas d'une relecture : la clôture a figé le bilan.
        expect(await service.getRun(started.runId, userA.userId)).toMatchObject({ outcome: 'completed', slotValidated: true })
      })

      it('cartes validées mais le moteur aurait proposé la série d\'exercices - ne valide pas le créneau', async () => {
        const { session, started } = await startRun({ idTest: exerciseTest.testId })
        await playBlock(started, ALL_RIGHT)
        const finished = await service.finishRun(started.runId, userA.userId)
        expect(finished).toMatchObject({ outcome: 'partial', workDone: true, slotValidated: false })
        expect(await slotDone(session.id)).toBe(false)
        expect((await typesOf(started.runId)).some((t) => t.startsWith('SUMMARY'))).toBe(false)
      })

      it('série liée déjà maîtrisée (le moteur ne la propose pas) - valide le créneau', async () => {
        await TestResult.create({ testId: exerciseTest.testId, userId: userA.userId, score: 9, total: 10, completedAt: new Date(Date.now() - 60000) })
        const { session, started } = await startRun({ idTest: exerciseTest.testId })
        await playBlock(started, ALL_RIGHT)
        const finished = await service.finishRun(started.runId, userA.userId)
        expect(finished).toMatchObject({ outcome: 'completed', slotValidated: true })
        expect(await slotDone(session.id)).toBe(true)
      })

      it('carte mentale seulement ouverte, rien d\'autre fait - aucun travail réel, le créneau n\'est pas validé', async () => {
        const { session, started } = await startRun({}, { chapterIsNew: true })
        expect(started.nextActivity.type).toBe('MINDMAP')
        await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start' })
        const finished = await service.finishRun(started.runId, userA.userId)
        expect(finished).toMatchObject({ outcome: 'no_work', slotValidated: false })
        expect(await slotDone(session.id)).toBe(false)
      })
    })

    it('finishRun - rejoué - ne revalide rien et retourne le même état', async () => {
      const { session, started } = await startRun()
      await playWholeBlock(started)
      const first = await service.finishRun(started.runId, userA.userId)
      await RevisionSession.update({ isDone: false }, { where: { id: session.id } }) // l'étudiant décoche le créneau
      expect(await service.finishRun(started.runId, userA.userId)).toMatchObject({ runId: first.runId, status: 'completed' })
      expect(await slotDone(session.id)).toBe(false)
    })

    it('finishRun - aucun travail effectué - ne valide rien', async () => {
      const { session, started } = await startRun()
      const finished = await service.finishRun(started.runId, userA.userId)
      expect(finished).toMatchObject({ outcome: 'no_work', workDone: false, slotValidated: false })
      expect(await slotDone(session.id)).toBe(false)
    })

    it('finishRun - bloc Leitner terminé sans aucune carte répondue - ne compte pas comme du travail', async () => {
      const { session, started } = await startRun()
      await playBlock(started, [])
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'complete' })
      const finished = await service.finishRun(started.runId, userA.userId)
      expect(finished.workDone).toBe(false)
      expect(await slotDone(session.id)).toBe(false)
    })

    it('finishRun - motif no_activity - ne valide pas, même s\'il y a eu du travail', async () => {
      const { session, started } = await startRun()
      await playWholeBlock(started)
      const finished = await service.finishRun(started.runId, userA.userId, { endReason: 'no_activity' })
      expect(finished).toMatchObject({ workDone: true, slotValidated: false })
      expect(await slotDone(session.id)).toBe(false)
    })

    it('finishRun - motif time_limit avec parcours réellement terminé - valide le créneau ; avec cartes restantes - non', async () => {
      const done = await startRun()
      await playWholeBlock(done.started)
      await service.finishRun(done.started.runId, userA.userId, { endReason: 'time_limit' })
      expect(await slotDone(done.session.id)).toBe(true)

      const cut = await startRun({ name: 'Coupé par le temps' })
      await playBlock(cut.started, [true])
      await service.finishRun(cut.started.runId, userA.userId, { endReason: 'time_limit' })
      expect(await slotDone(cut.session.id)).toBe(false)
    })

    it('finishRun - carte mentale consultée mais Leitner proposé ensuite et non fait - ne valide pas le créneau', async () => {
      const { session, started } = await startRun({}, { chapterIsNew: true })
      expect(started.nextActivity.type).toBe('MINDMAP')
      const stepId = started.nextActivity.stepId
      await service.applyStepEvent(started.runId, stepId, userA.userId, { event: 'start' })
      await service.applyStepEvent(started.runId, stepId, userA.userId, { event: 'complete' })
      const finished = await service.finishRun(started.runId, userA.userId)
      expect(finished).toMatchObject({ outcome: 'partial', workDone: true, slotValidated: false })
      expect(await slotDone(session.id)).toBe(false)
    })

    it('finishRun - exercice terminé avec un résultat enregistré - valide le créneau', async () => {
      const { session, started } = await startRun({ idSystem: null, idTest: exerciseTest.testId })
      const stepId = started.nextActivity.stepId
      await service.applyStepEvent(started.runId, stepId, userA.userId, { event: 'start' })
      const result = await TestResult.create({ testId: exerciseTest.testId, userId: userA.userId, score: 5, total: 10, completedAt: new Date(Date.now() + 1000) })
      await service.applyStepEvent(started.runId, stepId, userA.userId, { event: 'complete', resultReference: result.resultId })
      await service.finishRun(started.runId, userA.userId)
      expect(await slotDone(session.id)).toBe(true)
    })

    it('abandonRun - même avec du travail - ne valide pas le créneau et conserve les résultats', async () => {
      const { session, started } = await startRun()
      await playBlock(started, [true, true])
      const abandoned = await service.abandonRun(started.runId, userA.userId)
      expect(abandoned).toMatchObject({ status: 'abandoned', outcome: 'abandoned', workDone: true, slotValidated: false })
      expect(await slotDone(session.id)).toBe(false)
      expect(await LeitnerAttempt.count({ where: { runId: started.runId } })).toBe(2)
    })

    it('pauseRun puis resumeRun - ne valident pas le créneau', async () => {
      const { session, started } = await startRun()
      await playBlock(started, [true])
      await service.pauseRun(started.runId, userA.userId)
      expect(await slotDone(session.id)).toBe(false)
      await service.resumeRun(started.runId, userA.userId)
      expect(await slotDone(session.id)).toBe(false)
    })

    it('séance Leitner journalisée pendant un parcours ouvert - le créneau n\'est pas validé avant la clôture', async () => {
      const { session, started } = await startRun()
      await playWholeBlock(started)
      // Ce que fait la page de session Leitner à la fin d'un bloc (completed: true).
      await leitnerReviewSessionService.create({ userId: userA.userId, idSystem: system.idSystem, cardsReviewed: 2, durationSeconds: 60, completed: true })
      expect(await slotDone(session.id)).toBe(false)

      await service.finishRun(started.runId, userA.userId)
      expect(await slotDone(session.id)).toBe(true)
    })

    it('pratique libre du jour - valide les créneaux sans parcours, jamais celui d\'un parcours ouvert', async () => {
      const { session: guarded } = await startRun()
      const free = await createSession({ date: today(), name: 'Créneau sans parcours' })

      await leitnerReviewSessionService.create({ userId: userA.userId, idSystem: system.idSystem, cardsReviewed: 1, durationSeconds: 30, completed: true })

      expect(await slotDone(free.id)).toBe(true)
      expect(await slotDone(guarded.id)).toBe(false)
    })

    it('parcours en pause - protège aussi son créneau de la validation automatique', async () => {
      const { session, started } = await startRun()
      await service.pauseRun(started.runId, userA.userId)
      await leitnerReviewSessionService.create({ userId: userA.userId, idSystem: system.idSystem, cardsReviewed: 1, durationSeconds: 30, completed: true })
      expect(await slotDone(session.id)).toBe(false)
    })

    it('après un parcours clôturé sans travail - une pratique libre valide le créneau (comportement historique)', async () => {
      const { session, started } = await startRun()
      await service.finishRun(started.runId, userA.userId)
      expect(await slotDone(session.id)).toBe(false)

      await leitnerReviewSessionService.create({ userId: userA.userId, idSystem: system.idSystem, cardsReviewed: 1, durationSeconds: 30, completed: true })
      expect(await slotDone(session.id)).toBe(true)
    })

    it('mode libre sans aucun parcours - la pratique valide le créneau du jour comme avant', async () => {
      const session = await createSession({ date: today() })
      await leitnerReviewSessionService.create({ userId: userA.userId, idSystem: system.idSystem, cardsReviewed: 1, durationSeconds: 30, completed: true })
      expect(await slotDone(session.id)).toBe(true)
    })
  })

  describe('révision lancée maintenant, sans séance planifiée', () => {
    const slotDone = async (id) => (await RevisionSession.findByPk(id)).isDone

    // Système supplémentaire (retiré après le test) avec `count` cartes dues.
    const withExtraSystem = async (count, work) => {
      const extra = await LeitnerSystem.create({ name: 'Système plus chargé', idUser: userA.userId })
      const box = await LeitnerBox.create({ level: 1, intervall: 10, color: 222222, idSystem: extra.idSystem })
      const extraCards = []
      for (let i = 0; i < count; i += 1) {
        extraCards.push(await LeitnerCard.create({ idQuestion: cards[0].idQuestion, idBox: box.idBox }))
      }
      try {
        return await work(extra)
      } finally {
        await LeitnerAttempt.destroy({ where: {} })
        await AdaptiveRevisionStep.destroy({ where: {} })
        await AdaptiveRevisionRun.destroy({ where: {} })
        await RevisionSession.destroy({ where: {} })
        await LeitnerCard.destroy({ where: { idCard: extraCards.map((c) => c.idCard) } })
        await box.destroy()
        await extra.destroy()
      }
    }

    it('startNowRun - cartes dues - crée la séance du jour et démarre le parcours dessus', async () => {
      const view = await service.startNowRun(userA.userId, {})
      expect(view).toMatchObject({ status: 'active', resumed: false, remainingSeconds: 1800 })
      const run = await AdaptiveRevisionRun.findByPk(view.runId)
      expect(run.idSystem).toBe(system.idSystem)
      const session = await RevisionSession.findByPk(run.revisionSessionId)
      expect(session).toMatchObject({ userId: userA.userId, idSystem: system.idSystem, date: dayjs(T0).format('YYYY-MM-DD'), startTime: dayjs(T0).format('HH:mm:ss'), endTime: dayjs(T0).add(30, 'minute').format('HH:mm:ss'), isDone: false })
    })

    it('startNowRun - plusieurs systèmes - choisit celui qui a le plus de cartes dues', async () => {
      await withExtraSystem(9, async (extra) => {
        const view = await service.startNowRun(userA.userId, { allocatedSeconds: 600 })
        const run = await AdaptiveRevisionRun.findByPk(view.runId)
        expect(run.idSystem).toBe(extra.idSystem)
        expect(run.allocatedSeconds).toBe(600)
      })
    })

    it('startNowRun - aucune carte due - 400 sans rien créer', async () => {
      await LeitnerCard.update({ next_review_at: new Date('2030-01-01') }, { where: {} }) // y compris les systèmes laissés par d’autres tests
      try {
        await expect(service.startNowRun(userA.userId, {})).rejects.toMatchObject({ statusCode: 400, message: 'Aucune carte à réviser maintenant.' })
        expect(await RevisionSession.count()).toBe(0)
        expect(await AdaptiveRevisionRun.count()).toBe(0)
      } finally {
        await LeitnerCard.update({ next_review_at: null }, { where: {} })
      }
    })

    it('startNowRun - un autre utilisateur sans système - 400 (jamais les cartes d’autrui)', async () => {
      await expect(service.startNowRun(userB.userId, {})).rejects.toMatchObject({ statusCode: 400 })
    })

    it.each([[30], [99999], [1.5]])('startNowRun - durée %p invalide - 400 sans séance créée', async (seconds) => {
      await expect(service.startNowRun(userA.userId, { allocatedSeconds: seconds })).rejects.toMatchObject({ statusCode: 400 })
      expect(await RevisionSession.count()).toBe(0)
    })

    it('startNowRun - tard le soir - la séance reste sur la même date', async () => {
      clock.mockReturnValue(new Date(2026, 11, 3, 23, 50, 0))
      const view = await service.startNowRun(userA.userId, {})
      const run = await AdaptiveRevisionRun.findByPk(view.runId)
      const session = await RevisionSession.findByPk(run.revisionSessionId)
      expect(session.date).toBe(dayjs(new Date(2026, 11, 3, 23, 50, 0)).format('YYYY-MM-DD'))
      expect(session.endTime > session.startTime).toBe(true)
    })

    it('parcours complet puis clôture - valide la séance créée à la volée', async () => {
      const view = await service.startNowRun(userA.userId, {})
      const stepId = view.nextActivity.stepId
      await service.applyStepEvent(view.runId, stepId, userA.userId, { event: 'start' })
      await answer(view.runId, [true, true, true, true, true, true])
      await service.applyStepEvent(view.runId, stepId, userA.userId, { event: 'complete' })
      const finished = await service.finishRun(view.runId, userA.userId)
      expect(finished).toMatchObject({ outcome: 'completed', slotValidated: true })
      const run = await AdaptiveRevisionRun.findByPk(view.runId)
      expect(await slotDone(run.revisionSessionId)).toBe(true)
    })
  })

  describe('issue du parcours et bilan', () => {
    const run = async (overrides = {}, body = {}) => {
      const session = await createSession({ date: '2026-12-03', ...overrides })
      return service.startRun(userA.userId, { revisionSessionId: session.id, ...body })
    }

    it('parcours ouvert - aucune issue', async () => {
      const started = await run()
      expect(started.outcome).toBeUndefined()
      expect((await service.getSummary(started.runId, userA.userId)).outcome).toBeNull()
    })

    it('travail terminé puis bilan atteint - issue « completed »', async () => {
      const { started } = { started: await run() }
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start' })
      await answer(started.runId, [true, true, true, true, true, true])
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'complete' })
      await service.finishRun(started.runId, userA.userId)
      const summary = await service.getSummary(started.runId, userA.userId)
      expect(summary).toMatchObject({ status: 'completed', outcome: 'completed', workDone: true, slotValidated: true })
    })

    it('travail réel mais clôture avant la fin des activités - issue « partial »', async () => {
      const started = await run()
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start' })
      await answer(started.runId, [true, false])
      const finished = await service.finishRun(started.runId, userA.userId)
      expect(finished).toMatchObject({ outcome: 'partial', workDone: true, slotValidated: false })
    })

    it('rien d\'utile à proposer - issue « no_activity_needed », créneau non validé', async () => {
      const started = await run({}, { allocatedSeconds: 60 })
      expect(started.nextActivity).toMatchObject({ type: 'SUMMARY', reasonCode: 'NO_PRIORITY_ACTIVITY' })
      const finished = await service.finishRun(started.runId, userA.userId)
      expect(finished).toMatchObject({ outcome: 'no_activity_needed', workDone: false, slotValidated: false })
    })

    it('séance sans ressource - issue « no_work », pas « no_activity_needed »', async () => {
      const started = await run({ idSystem: null })
      const finished = await service.finishRun(started.runId, userA.userId)
      expect(finished.outcome).toBe('no_work')
    })

    it('GET du parcours terminé - expose l\'issue sans recalcul de décision', async () => {
      const started = await run()
      await answer(started.runId, [true])
      await service.finishRun(started.runId, userA.userId)
      expect(await service.getRun(started.runId, userA.userId)).toMatchObject({ outcome: 'partial', workDone: true, slotValidated: false })
    })
  })

  describe('KPI de temps de révision', () => {
    it('un parcours et ses étapes - n\'ajoutent aucune minute : seules les mesures réelles comptent', async () => {
      await LeitnerReviewSession.create({ userId: userA.userId, idSystem: system.idSystem, cardsReviewed: 3, durationSeconds: 120, completed: true })
      const before = (await kpiService.getMyKpis(userA.userId)).revision.totalMinutes
      expect(before).toBe(2)

      const session = await createSession({ date: '2026-12-03' })
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id, allocatedSeconds: 1800 })
      await answer(started.runId, [true, false])
      expect((await kpiService.getMyKpis(userA.userId)).revision.totalMinutes).toBe(2)

      await service.finishRun(started.runId, userA.userId)
      expect((await kpiService.getMyKpis(userA.userId)).revision.totalMinutes).toBe(2)
    })
  })

  describe('pause automatique pour inactivité', () => {
    const IDLE = 600 // ADAPTIVE_IDLE_PAUSE_SECONDS par défaut : 10 minutes

    it('getRun - inactivité dépassée - parcours mis en pause, temps compté jusqu’au dernier signe de vie seulement', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      clock.mockReturnValue(at(120))
      await service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start' })

      clock.mockReturnValue(at(120 + IDLE + 5000)) // l'étudiant a fermé l'onglet : des heures plus tard
      const view = await service.getRun(started.runId, userA.userId)

      expect(view.status).toBe('paused')
      expect(view.nextActivity).toBeNull()
      // 120 s de travail avant le dernier signe de vie : l'absence ne consomme pas le créneau
      expect(view.remainingSeconds).toBe(1800 - 120)
      const [step] = await stepsOf(started.runId)
      expect(step.status).toBe('interrupted')
    })

    it('getRun - activité récente - reste actif', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      clock.mockReturnValue(at(IDLE - 1))
      expect((await service.getRun(started.runId, userA.userId)).status).toBe('active')
    })

    it('heartbeat - repousse l’échéance sans changer la version', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      clock.mockReturnValue(at(IDLE - 60))
      const beat = await service.heartbeat(started.runId, userA.userId)
      expect(beat.version).toBe(started.version)

      clock.mockReturnValue(at(IDLE - 60 + IDLE - 1)) // plus de 10 min après le départ, mais < 10 min après le battement
      expect((await service.getRun(started.runId, userA.userId)).status).toBe('active')
      clock.mockReturnValue(at(IDLE - 60 + IDLE + 1))
      expect((await service.getRun(started.runId, userA.userId)).status).toBe('paused')
    })

    it('heartbeat - parcours déjà mis en pause pour inactivité - renvoyé en pause, jamais réactivé', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      clock.mockReturnValue(at(IDLE * 3))
      const beat = await service.heartbeat(started.runId, userA.userId)
      expect(beat.status).toBe('paused')
      expect((await service.getRun(started.runId, userA.userId)).status).toBe('paused')
    })

    it('heartbeat - parcours d’un autre utilisateur - 404', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      await expect(service.heartbeat(started.runId, userB.userId)).rejects.toMatchObject({ statusCode: 404 })
    })

    it('listOpenRuns - parcours abandonné sans pause - listé en pause', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      clock.mockReturnValue(at(IDLE * 2))
      const [run] = await service.listOpenRuns(userA.userId)
      expect(run).toMatchObject({ runId: started.runId, status: 'paused' })
    })

    it('resumeRun - après une pause automatique - reprend et propose de nouveau une activité', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      clock.mockReturnValue(at(IDLE * 2))
      const paused = await service.getRun(started.runId, userA.userId)
      expect(paused.status).toBe('paused')

      const resumed = await service.resumeRun(started.runId, userA.userId, paused.version)
      expect(resumed.status).toBe('active')
      expect(resumed.nextActivity).not.toBeNull()
      expect(resumed.remainingSeconds).toBe(1800) // le temps d'absence n'a pas été décompté
    })

    it('version périmée envoyée après une pause automatique - 409 avec l’état courant (l’écran se resynchronise)', async () => {
      const session = await createSession()
      const started = await service.startRun(userA.userId, { revisionSessionId: session.id })
      clock.mockReturnValue(at(IDLE * 2))
      await expect(
        service.applyStepEvent(started.runId, started.nextActivity.stepId, userA.userId, { event: 'start', expectedVersion: started.version })
      ).rejects.toMatchObject({ statusCode: 409 })
    })
  })
})
