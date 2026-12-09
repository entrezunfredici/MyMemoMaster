const { Op } = require('sequelize')
const { LeitnerReviewSession, LeitnerSystem } = require('../../models/index')
const LeitnerReviewSessionService = require('../../services/LeitnerReviewSession.service')

jest.mock('../../models/index', () => ({
  LeitnerReviewSession: { create: jest.fn(), findAll: jest.fn() },
  LeitnerSystem: { findByPk: jest.fn() }
}))

jest.mock('../../services/RevisionSession.service', () => ({
  validateMatchingSessions: jest.fn()
}))
const revisionSessionService = require('../../services/RevisionSession.service')

describe('LeitnerReviewSessionService', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    LeitnerSystem.findByPk.mockResolvedValue({ name: 'Histoire', subjectId: 3 })
  })

  describe('create', () => {
    it('journalise une session avec les bons champs (completed par défaut à true)', async () => {
      const mockSession = { id: 1, userId: 1, idSystem: 2, cardsReviewed: 5, durationSeconds: 120, completed: true }
      LeitnerReviewSession.create.mockResolvedValue(mockSession)

      const session = await LeitnerReviewSessionService.create({ userId: 1, idSystem: 2, cardsReviewed: 5, durationSeconds: 120 })

      // Instantané du système : l'historique reste lisible et rattaché à sa matière si le système est supprimé.
      expect(LeitnerReviewSession.create).toHaveBeenCalledWith({
        userId: 1,
        idSystem: 2,
        cardsReviewed: 5,
        durationSeconds: 120,
        completed: true,
        systemName: 'Histoire',
        subjectId: 3
      })
      expect(session).toEqual(mockSession)
    })

    it('système introuvable — journalise quand même, sans instantané', async () => {
      LeitnerSystem.findByPk.mockResolvedValue(null)
      LeitnerReviewSession.create.mockResolvedValue({ id: 1 })

      await LeitnerReviewSessionService.create({ userId: 1, idSystem: 2, cardsReviewed: 5, durationSeconds: 120 })

      expect(LeitnerReviewSession.create).toHaveBeenCalledWith(expect.objectContaining({ systemName: null, subjectId: null }))
    })

    it('session complète (completed: true) — valide en plus la séance planifiée correspondante', async () => {
      LeitnerReviewSession.create.mockResolvedValue({ id: 1 })

      await LeitnerReviewSessionService.create({ userId: 1, idSystem: 2, cardsReviewed: 5, durationSeconds: 120, completed: true })

      expect(revisionSessionService.validateMatchingSessions).toHaveBeenCalledWith({ userId: 1, idSystem: 2 })
    })

    it('session partielle (completed: false) — ne valide aucune séance planifiée', async () => {
      LeitnerReviewSession.create.mockResolvedValue({ id: 1 })

      await LeitnerReviewSessionService.create({ userId: 1, idSystem: 2, cardsReviewed: 2, durationSeconds: 40, completed: false })

      expect(LeitnerReviewSession.create).toHaveBeenCalledWith(
        expect.objectContaining({ completed: false })
      )
      expect(revisionSessionService.validateMatchingSessions).not.toHaveBeenCalled()
    })
  })

  describe('findByUser', () => {
    it('sans subjectIds — interroge par utilisateur, sans exclure les séances dont le système a été supprimé', async () => {
      LeitnerReviewSession.findAll.mockResolvedValue([])

      await LeitnerReviewSessionService.findByUser(1)

      expect(LeitnerReviewSession.findAll).toHaveBeenCalledWith({
        where: { userId: 1 },
        include: [expect.objectContaining({ as: 'system', required: false })]
      })
    })

    it('avec subjectIds — restreint via le système, ou via la matière conservée si le système a disparu', async () => {
      LeitnerReviewSession.findAll.mockResolvedValue([])

      await LeitnerReviewSessionService.findByUser(1, [3, 4])

      const { where } = LeitnerReviewSession.findAll.mock.calls[0][0]
      expect(where).toEqual({
        userId: 1,
        [Op.or]: [{ '$system.subjectId$': { [Op.in]: [3, 4] } }, { idSystem: null, subjectId: { [Op.in]: [3, 4] } }]
      })
    })
  })
})
