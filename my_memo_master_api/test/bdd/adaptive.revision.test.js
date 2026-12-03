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
  instance
} = require('../../models')
const service = require('../../services/AdaptiveRevision.service')
const attemptService = require('../../services/LeitnerAttempt.service')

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
      expect(done.nextActivity).toMatchObject({ type: 'TARGETED_RECALL', reasonCode: 'TARGETED_RETRY', parameters: { officialReview: true } })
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
      expect((await RevisionSession.findOne({ where: { userId: userA.userId } })).isDone).toBe(false)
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
})
