jest.mock('../../models/index', () => ({
  User: { findByPk: jest.fn() },
  Subject: { findOne: jest.fn() },
  Tag: { findOrCreate: jest.fn() },
  LeitnerSystem: { findAll: jest.fn(), create: jest.fn() },
  LeitnerBox: { create: jest.fn() },
  LeitnerCard: { create: jest.fn() },
  Question: { create: jest.fn(), findAll: jest.fn() },
  Response: { bulkCreate: jest.fn(), findAll: jest.fn(), create: jest.fn() },
  Diagramme: { findAll: jest.fn(), create: jest.fn() },
  Test: { findAll: jest.fn() },
  TestResult: { findAll: jest.fn() },
  LeitnerReviewSession: { findAll: jest.fn() },
  RevisionSession: { findAll: jest.fn() },
  Reminder: { findAll: jest.fn() },
  StudyPreference: { findOne: jest.fn() },
  ClassGroupUsers: { findAll: jest.fn() },
  ClassGroup: {},
  UserBadge: { findAll: jest.fn() },
  UserActivityDay: { findAll: jest.fn() },
  UserGamificationSettings: { findOne: jest.fn() },
  Whiteboard: { findAll: jest.fn().mockResolvedValue([]) },
  WhiteboardZone: { findAll: jest.fn().mockResolvedValue([]) },
  WhiteboardObject: { findAll: jest.fn().mockResolvedValue([]) },
  instance: { transaction: jest.fn() }
}))
jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))

const models = require('../../models/index')
const service = require('../../services/UserDataExport.service')

describe('UserDataExportService', () => {
  describe('exportUserData', () => {
    it('exportUserData - utilisateur inconnu - retourne null', async () => {
      models.User.findByPk.mockResolvedValue(null)
      await expect(service.exportUserData(1)).resolves.toBeNull()
    })

    it('exportUserData - utilisateur existant - retourne le document sans secret', async () => {
      models.User.findByPk.mockResolvedValue({ get: () => ({ userId: 1, name: 'Bob', email: 'b@x.fr' }) })
      models.LeitnerSystem.findAll.mockResolvedValue([])
      models.Diagramme.findAll.mockResolvedValue([])
      models.Test.findAll.mockResolvedValue([])
      for (const m of ['TestResult', 'LeitnerReviewSession', 'RevisionSession', 'Reminder', 'ClassGroupUsers', 'UserBadge', 'UserActivityDay']) {
        models[m].findAll.mockResolvedValue([])
      }

      const data = await service.exportUserData(1)

      expect(data).toMatchObject({ format: 'mymemomaster-export', version: 1, profile: { userId: 1 } })
      expect(data.profile.password).toBeUndefined()
      expect(models.User.findByPk.mock.calls[0][1].attributes).not.toContain('password')
    })

    it('exportUserData - tableaux blancs - exporte zones et objets sans droits ni auteurs', async () => {
      models.User.findByPk.mockResolvedValue({ get: () => ({ userId: 1 }) })
      models.LeitnerSystem.findAll.mockResolvedValue([])
      models.Diagramme.findAll.mockResolvedValue([])
      models.Test.findAll.mockResolvedValue([])
      for (const m of ['TestResult', 'LeitnerReviewSession', 'RevisionSession', 'Reminder', 'ClassGroupUsers', 'UserBadge', 'UserActivityDay']) {
        models[m].findAll.mockResolvedValue([])
      }
      models.Whiteboard.findAll.mockResolvedValueOnce([{ id: 7, ownerId: 1, title: 'Physique', settings: {}, archivedAt: null }])
      models.WhiteboardZone.findAll.mockResolvedValueOnce([
        { id: 'z1', whiteboardId: 7, name: 'Zone par défaut', isDefault: true, createdBy: 1 },
        { id: 'z2', whiteboardId: 8, name: 'Autre tableau', isDefault: false }
      ])
      models.WhiteboardObject.findAll.mockResolvedValueOnce([
        { id: 'o1', whiteboardId: 7, zoneId: 'z1', type: 'stroke', payload: { points: [0, 0] }, createdBy: 1, version: 3 }
      ])

      const { whiteboards } = (await service.exportUserData(1)).activity

      expect(whiteboards).toHaveLength(1)
      expect(whiteboards[0].title).toBe('Physique')
      expect(whiteboards[0].zones.map((z) => z.id)).toEqual(['z1'])
      expect(whiteboards[0].objects[0]).toMatchObject({ id: 'o1', type: 'stroke' })
      expect(whiteboards[0].objects[0].createdBy).toBeUndefined()
      expect(whiteboards[0].zones[0].createdBy).toBeUndefined()
      expect(models.Whiteboard.findAll.mock.calls.at(-1)[0].where).toEqual({ ownerId: 1 })
    })

    it('exportUserData - question à plusieurs réponses - exporte toutes les réponses', async () => {
      models.User.findByPk.mockResolvedValue({ get: () => ({ userId: 1 }) })
      // Question.response est un hasOne : l'include ne fournit jamais de tableau
      const card = { question: { idQuestion: 5, statement: 'Q ?', type: 'mcq', content: null, questionPosition: 1 } }
      models.LeitnerSystem.findAll.mockResolvedValue([
        {
          get: () => ({
            name: 'Géo',
            sujet: null,
            subject: { name: 'Géographie' },
            tags: [],
            leitnerBoxes: [{ level: 1, intervall: 86400, color: 1, leitnerCards: [card] }]
          })
        }
      ])
      models.Response.findAll.mockResolvedValue([
        { idQuestion: 5, content: 'A', correction: true },
        { idQuestion: 5, content: 'B', correction: false }
      ])
      models.Diagramme.findAll.mockResolvedValue([])
      models.Test.findAll.mockResolvedValue([])
      for (const m of ['TestResult', 'LeitnerReviewSession', 'RevisionSession', 'Reminder', 'ClassGroupUsers', 'UserBadge', 'UserActivityDay']) {
        models[m].findAll.mockResolvedValue([])
      }

      const data = await service.exportUserData(1)

      expect(data.leitnerSystems[0].boxes[0].cards[0].question.responses).toEqual([
        { content: 'A', correction: true },
        { content: 'B', correction: false }
      ])
      expect(models.Response.findAll).toHaveBeenCalledWith(expect.objectContaining({ where: { idQuestion: [5] } }))
    })

    it("exportUserData - badges et jours d'activité - exportés sans le contexte interne", async () => {
      models.User.findByPk.mockResolvedValue({ get: () => ({ userId: 1 }) })
      models.LeitnerSystem.findAll.mockResolvedValue([])
      models.Diagramme.findAll.mockResolvedValue([])
      models.Test.findAll.mockResolvedValue([])
      for (const m of ['TestResult', 'LeitnerReviewSession', 'RevisionSession', 'Reminder', 'ClassGroupUsers']) {
        models[m].findAll.mockResolvedValue([])
      }
      const earnedAt = new Date('2026-11-01T10:00:00Z')
      models.UserBadge.findAll.mockResolvedValue([{ badgeCode: 'streak7', earnedAt, seenAt: null }])
      models.UserActivityDay.findAll.mockResolvedValue([{ date: '2026-11-01' }, { date: '2026-11-02' }])

      const data = await service.exportUserData(1)

      expect(data.activity.badges).toEqual([{ badgeCode: 'streak7', earnedAt, seenAt: null }])
      expect(data.activity.activityDays).toEqual(['2026-11-01', '2026-11-02'])
      expect(models.UserBadge.findAll.mock.calls[0][0].attributes).not.toContain('context')
    })

    it('exportUserData - réglages de gamification - exportés sans identifiants, null si jamais modifiés', async () => {
      models.Diagramme.findAll.mockResolvedValue([])
      models.Test.findAll.mockResolvedValue([])
      for (const m of ['TestResult', 'LeitnerReviewSession', 'RevisionSession', 'Reminder', 'ClassGroupUsers', 'UserBadge', 'UserActivityDay']) {
        models[m].findAll.mockResolvedValue([])
      }
      const settings = { titleCode: 'streak7', showcaseCodes: ['streak7'], zenMode: false }
      models.UserGamificationSettings.findOne.mockResolvedValueOnce(settings)

      expect((await service.exportUserData(1)).activity.gamificationSettings).toEqual(settings)
      expect(models.UserGamificationSettings.findOne.mock.calls[0][0].attributes).toEqual({ exclude: ['id', 'userId'] })
      expect((await service.exportUserData(1)).activity.gamificationSettings).toBeNull()
    })
  })
})
