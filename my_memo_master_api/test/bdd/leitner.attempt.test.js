// Tests fonctionnels du journal de tentatives Leitner (C-07.02).
// Base SQLite en mémoire, modèle et service réels : vérifie les contraintes, l'isolement entre utilisateurs
// et l'alimentation du taux de rappel du moteur de décision.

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
const { syncModels, LeitnerSystem, LeitnerBox, LeitnerCard, Question, Response, User, Role, LeitnerAttempt, AdaptiveRevisionRun } = require('../../models')
const leitnerCardService = require('../../services/LeitnerCard.service')
const mistralGradingService = require('../../services/MistralGrading.service')
const attemptService = require('../../services/LeitnerAttempt.service')
const { nextActivity, reliableFirstAttemptRate } = require('../../helpers/adaptiveRevisionPolicy')

let userA
let userB
let system
let cards

// Parcours réels : la clé étrangère LeitnerAttempt.runId l'exige depuis C-07.04.
let RUN
let OTHER_RUN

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

const record = (idCard, isCorrect, extra = {}) =>
  attemptService.recordAttempt({
    userId: userA.userId,
    idCard: cards[idCard].idCard,
    idSystem: system.idSystem,
    runId: RUN,
    isCorrect,
    isReliable: true,
    ...extra
  })

describe('Leitner — journal de tentatives (base réelle)', () => {
  beforeAll(async () => {
    await syncModels({ force: true })
    const role = await Role.create({ name: 'Étudiant' })
    userA = await createUser(role, 'a@test.fr')
    userB = await createUser(role, 'b@test.fr')
    system = await LeitnerSystem.create({ name: 'Système ARE', idUser: userA.userId })
    const box = await LeitnerBox.create({ level: 1, intervall: 10, color: 111111, idSystem: system.idSystem })
    cards = []
    for (let i = 0; i < 6; i += 1) {
      const question = await Question.create({ statement: `Question ${i}`, questionPosition: i + 1, type: 'text' })
      cards.push(await LeitnerCard.create({ idQuestion: question.idQuestion, idBox: box.idBox }))
    }
    const base = { userId: userA.userId, allocatedSeconds: 1800, policyVersion: 'are-v1.0' }
    RUN = (await AdaptiveRevisionRun.create(base)).id
    OTHER_RUN = (await AdaptiveRevisionRun.create(base)).id
  })

  beforeEach(async () => {
    await LeitnerAttempt.destroy({ where: {} })
  })

  it('recordAttempt - réponse valide - persiste la ligne avec une date', async () => {
    const created = await record(0, true)
    const stored = await LeitnerAttempt.findByPk(created.id)
    expect(stored).toMatchObject({ userId: userA.userId, runId: RUN, isCorrect: true, isReliable: true })
    expect(stored.attemptedAt).toBeInstanceOf(Date)
  })

  it('recordAttempt - carte inexistante - rejetée par la clé étrangère', async () => {
    await expect(
      attemptService.recordAttempt({ userId: userA.userId, idCard: 99999, idSystem: system.idSystem, runId: RUN, isCorrect: true, isReliable: true })
    ).rejects.toThrow()
    expect(await LeitnerAttempt.count()).toBe(0)
  })

  it('recordAttempt - suppression de la carte - supprime ses tentatives', async () => {
    const temp = await LeitnerCard.create({ idQuestion: cards[0].idQuestion, idBox: cards[0].idBox })
    await attemptService.recordAttempt({ userId: userA.userId, idCard: temp.idCard, idSystem: system.idSystem, runId: RUN, isCorrect: true, isReliable: true })
    expect(await LeitnerAttempt.count()).toBe(1)
    await temp.destroy()
    expect(await LeitnerAttempt.count()).toBe(0)
  })

  it('getRunAttempts - parcours d\'un autre utilisateur - ne retourne rien', async () => {
    await record(0, false)
    const result = await attemptService.getRunAttempts(RUN, userB.userId)
    expect(result).toEqual({ firstAttempts: [], attemptedCardIds: [] })
  })

  it('getRunAttempts - deux parcours distincts - ne mélange pas leurs réponses', async () => {
    await record(0, false)
    await record(1, true, { runId: OTHER_RUN })
    const result = await attemptService.getRunAttempts(RUN, userA.userId)
    expect(result.attemptedCardIds).toEqual([cards[0].idCard])
  })

  it('getRunMetrics - échec puis réussite sur la même carte - la première tentative reste la seule comptée', async () => {
    await record(0, false)
    await record(1, true)
    await record(0, true)
    expect(await attemptService.getRunMetrics(RUN, userA.userId)).toEqual({
      reviewedCards: 2,
      reliableFirstAttempts: 2,
      correctFirstAttempts: 1,
      recallRate: 50,
      excludedUnreliableAttempts: 0,
      failedCardIds: [cards[0].idCard]
    })
  })

  it('journal + moteur - 6 premières réponses dont 3 justes - R = 50 % déclenche la remédiation', async () => {
    for (let i = 0; i < 6; i += 1) await record(i, i < 3)
    const { firstAttempts, attemptedCardIds } = await attemptService.getRunAttempts(RUN, userA.userId)
    expect(reliableFirstAttemptRate(firstAttempts)).toBe(50)

    const decision = nextActivity(
      { remainingSeconds: 1800, resources: { hasMindMap: true, hasLeitner: true }, dueCards: cards.map((c) => c.idCard) },
      { hasStartedActivity: true, hasNewPracticeResult: true, firstAttempts, attemptedCardIds }
    )
    expect(decision).toMatchObject({ type: 'REMEDIATION', reasonCode: 'PRACTICE_DIFFICULTIES' })
  })

  it('journal + moteur - toutes les cartes dues déjà traitées - plus de bloc Leitner', async () => {
    for (let i = 0; i < 6; i += 1) await record(i, true)
    const { firstAttempts, attemptedCardIds } = await attemptService.getRunAttempts(RUN, userA.userId)
    const decision = nextActivity(
      { remainingSeconds: 1800, resources: { hasMindMap: true, hasLeitner: true }, dueCards: cards.map((c) => c.idCard) },
      { hasStartedActivity: true, firstAttempts, attemptedCardIds }
    )
    expect(decision.type).toBe('SUMMARY')
  })

  describe('correctResponse avec runId — atomicité carte + tentative (base réelle)', () => {
    const answerWith = async (runId) => {
      const card = cards[5]
      await Response.destroy({ where: { idQuestion: card.idQuestion } })
      await Response.create({ content: 'Paris', correction: true, idQuestion: card.idQuestion })
      jest.spyOn(mistralGradingService, 'grade').mockResolvedValue({ is_correct: true, score: 1, explanation: 'ok', decision_zone: 'high' })
      // Le contrôle du parcours est isolé : seule l'écriture (carte + tentative) est éprouvée ici
      jest.spyOn(attemptService, 'assertRunAcceptsAnswer').mockResolvedValue({ id: runId })
      return leitnerCardService.correctResponse(card.idCard, 'Paris', userA.userId, runId)
    }
    afterEach(() => jest.restoreAllMocks())

    it('écriture réussie - la carte avance ET la tentative est journalisée', async () => {
      const before = (await LeitnerCard.findByPk(cards[5].idCard)).review_count
      await answerWith(RUN)
      expect((await LeitnerCard.findByPk(cards[5].idCard)).review_count).toBe(before + 1)
      expect(await LeitnerAttempt.count({ where: { runId: RUN, idCard: cards[5].idCard } })).toBe(1)
    })

    it('tentative refusée par la base (parcours inexistant) - la carte n’a PAS avancé et aucune tentative n’existe', async () => {
      const before = (await LeitnerCard.findByPk(cards[5].idCard)).review_count
      await expect(answerWith(99999)).rejects.toThrow()
      expect((await LeitnerCard.findByPk(cards[5].idCard)).review_count).toBe(before)
      expect(await LeitnerAttempt.count()).toBe(0)
    })
  })
})
