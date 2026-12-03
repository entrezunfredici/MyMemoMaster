const { LeitnerAttempt, AdaptiveRevisionRun, AdaptiveRevisionStep } = require('../../models/index')
const service = require('../../services/LeitnerAttempt.service')

jest.mock('../../models/index', () => ({
  LeitnerAttempt: { create: jest.fn(), findAll: jest.fn() },
  AdaptiveRevisionRun: { findOne: jest.fn() },
  AdaptiveRevisionStep: { findOne: jest.fn() }
}))

const row = (idCard, isCorrect, isReliable = true) => ({ idCard, isCorrect, isReliable })

describe('LeitnerAttemptService', () => {
  beforeEach(() => jest.clearAllMocks())

  describe('isReliableResult', () => {
    it('isReliableResult - correction normale - retourne true', () => {
      expect(service.isReliableResult({ success: true, score: 1 })).toBe(true)
    })

    it('isReliableResult - correction dégradée - retourne false', () => {
      expect(service.isReliableResult({ success: true, degraded: true })).toBe(false)
    })

    it('isReliableResult - aucun résultat - retourne false', () => {
      expect(service.isReliableResult(null)).toBe(false)
      expect(service.isReliableResult(undefined)).toBe(false)
    })
  })

  describe('assertRunAcceptsAnswer', () => {
    const params = { runId: 5, userId: 1, idSystem: 10, idCard: 7 }
    const activeRun = { id: 5, status: 'active', idSystem: 10 }
    const leitnerStep = { activityType: 'LEITNER', parameters: { cardIds: [7, 8] } }

    beforeEach(() => {
      AdaptiveRevisionRun.findOne.mockResolvedValue(activeRun)
      AdaptiveRevisionStep.findOne.mockResolvedValue(leitnerStep)
    })

    it('assertRunAcceptsAnswer - parcours actif avec bloc contenant la carte - retourne le parcours', async () => {
      expect(await service.assertRunAcceptsAnswer(params)).toBe(activeRun)
      expect(AdaptiveRevisionRun.findOne).toHaveBeenCalledWith({ where: { id: 5, userId: 1 } })
      expect(AdaptiveRevisionStep.findOne).toHaveBeenCalledWith({
        where: { runId: 5, status: 'in_progress', activityType: ['LEITNER', 'TARGETED_RECALL'] }
      })
    })

    it('assertRunAcceptsAnswer - parcours introuvable ou d\'un autre utilisateur - 404', async () => {
      AdaptiveRevisionRun.findOne.mockResolvedValue(null)
      await expect(service.assertRunAcceptsAnswer(params)).rejects.toMatchObject({ statusCode: 404 })
    })

    it('assertRunAcceptsAnswer - utilisateur absent - 404 sans interroger la base', async () => {
      await expect(service.assertRunAcceptsAnswer({ ...params, userId: null })).rejects.toMatchObject({ statusCode: 404 })
      expect(AdaptiveRevisionRun.findOne).not.toHaveBeenCalled()
    })

    it.each(['paused', 'completed', 'abandoned'])('assertRunAcceptsAnswer - parcours %s - 409', async (status) => {
      AdaptiveRevisionRun.findOne.mockResolvedValue({ ...activeRun, status })
      await expect(service.assertRunAcceptsAnswer(params)).rejects.toMatchObject({ statusCode: 409 })
    })

    it('assertRunAcceptsAnswer - carte d\'un autre système - 400', async () => {
      await expect(service.assertRunAcceptsAnswer({ ...params, idSystem: 99 })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('assertRunAcceptsAnswer - aucun rappel en cours - 409', async () => {
      AdaptiveRevisionStep.findOne.mockResolvedValue(null)
      await expect(service.assertRunAcceptsAnswer(params)).rejects.toMatchObject({ statusCode: 409 })
    })

    it('assertRunAcceptsAnswer - carte hors du bloc Leitner - 400', async () => {
      await expect(service.assertRunAcceptsAnswer({ ...params, idCard: 99 })).rejects.toMatchObject({ statusCode: 400 })
    })

    it('assertRunAcceptsAnswer - rappel ciblé avec liste - refuse une carte absente de la liste', async () => {
      AdaptiveRevisionStep.findOne.mockResolvedValue({ activityType: 'TARGETED_RECALL', parameters: { officialReview: true, cardIds: [7] } })
      await expect(service.assertRunAcceptsAnswer({ ...params, idCard: 99 })).rejects.toMatchObject({ statusCode: 400 })
      expect(await service.assertRunAcceptsAnswer(params)).toBe(activeRun)
    })

    it('assertRunAcceptsAnswer - rappel ciblé sans liste de cartes - accepte toute carte du système', async () => {
      AdaptiveRevisionStep.findOne.mockResolvedValue({ activityType: 'TARGETED_RECALL', parameters: { officialReview: true } })
      expect(await service.assertRunAcceptsAnswer({ ...params, idCard: 99 })).toBe(activeRun)
    })

    it('assertRunAcceptsAnswer - bloc sans paramètres - n\'impose pas de liste de cartes', async () => {
      AdaptiveRevisionStep.findOne.mockResolvedValue({ activityType: 'LEITNER', parameters: null })
      expect(await service.assertRunAcceptsAnswer({ ...params, idCard: 99 })).toBe(activeRun)
    })
  })

  describe('recordAttempt', () => {
    const data = { userId: 1, idCard: 2, idSystem: 3, runId: 4, isCorrect: true, isReliable: true }

    it('recordAttempt - données valides - crée la ligne avec les bons champs', async () => {
      LeitnerAttempt.create.mockResolvedValue({ id: 9, ...data })
      const created = await service.recordAttempt(data)
      expect(LeitnerAttempt.create).toHaveBeenCalledWith(data)
      expect(created.id).toBe(9)
    })

    it('recordAttempt - champs superflus - ne les transmet pas au modèle', async () => {
      LeitnerAttempt.create.mockResolvedValue({})
      await service.recordAttempt({ ...data, attemptedAt: '2000-01-01', id: 99 })
      expect(LeitnerAttempt.create).toHaveBeenCalledWith(data)
    })

    it.each(['userId', 'idCard', 'idSystem', 'runId'])('recordAttempt - %s absent - lève une TypeError sans écrire', async (field) => {
      await expect(service.recordAttempt({ ...data, [field]: undefined })).rejects.toThrow(TypeError)
      expect(LeitnerAttempt.create).not.toHaveBeenCalled()
    })

    it('recordAttempt - indicateur non booléen - lève une TypeError', async () => {
      await expect(service.recordAttempt({ ...data, isCorrect: 'oui' })).rejects.toThrow('booléens')
      await expect(service.recordAttempt({ ...data, isReliable: undefined })).rejects.toThrow('booléens')
      expect(LeitnerAttempt.create).not.toHaveBeenCalled()
    })

    it('recordAttempt - aucune donnée - lève une TypeError', async () => {
      await expect(service.recordAttempt()).rejects.toThrow(TypeError)
    })

    it('recordAttempt - erreur de la base - propage l\'erreur', async () => {
      LeitnerAttempt.create.mockRejectedValue(new Error('base indisponible'))
      await expect(service.recordAttempt(data)).rejects.toThrow('base indisponible')
    })
  })

  describe('getRunAttempts', () => {
    it('getRunAttempts - parcours avec réponses - filtre par parcours et utilisateur, trie par date', async () => {
      LeitnerAttempt.findAll.mockResolvedValue([row(1, false), row(2, true), row(1, true)])
      const result = await service.getRunAttempts(7, 3)
      expect(LeitnerAttempt.findAll).toHaveBeenCalledWith({
        where: { runId: 7, userId: 3 },
        order: [['attemptedAt', 'ASC'], ['id', 'ASC']]
      })
      expect(result.firstAttempts).toEqual([
        { cardId: 1, correct: false, reliable: true },
        { cardId: 2, correct: true, reliable: true },
        { cardId: 1, correct: true, reliable: true }
      ])
      expect(result.attemptedCardIds).toEqual([1, 2])
    })

    it('getRunAttempts - aucune réponse - retourne des listes vides', async () => {
      LeitnerAttempt.findAll.mockResolvedValue([])
      expect(await service.getRunAttempts(7, 3)).toEqual({ firstAttempts: [], attemptedCardIds: [] })
    })
  })

  describe('getRunMetrics', () => {
    it('getRunMetrics - échec puis réussite sur la même carte - seule la première tentative compte', async () => {
      LeitnerAttempt.findAll.mockResolvedValue([row(1, false), row(2, true), row(1, true)])
      expect(await service.getRunMetrics(7, 3)).toEqual({
        reviewedCards: 2,
        reliableFirstAttempts: 2,
        correctFirstAttempts: 1,
        recallRate: 50,
        excludedUnreliableAttempts: 0,
        failedCardIds: [1]
      })
    })

    it('getRunMetrics - corrections dégradées - exclues du taux et comptées à part', async () => {
      LeitnerAttempt.findAll.mockResolvedValue([row(1, true, false), row(2, true, false), row(3, false, true)])
      expect(await service.getRunMetrics(7, 3)).toEqual({
        reviewedCards: 3,
        reliableFirstAttempts: 1,
        correctFirstAttempts: 0,
        recallRate: 0,
        excludedUnreliableAttempts: 2,
        failedCardIds: [3]
      })
    })

    it('getRunMetrics - aucune réponse - taux null et non 0', async () => {
      LeitnerAttempt.findAll.mockResolvedValue([])
      const metrics = await service.getRunMetrics(7, 3)
      expect(metrics.recallRate).toBeNull()
      expect(metrics.reviewedCards).toBe(0)
    })
  })
})
