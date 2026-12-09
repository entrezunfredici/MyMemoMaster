jest.mock('../../models/index', () => ({
  // Transaction simulée : exécute le travail avec un objet transaction factice.
  instance: { sync: jest.fn(), getDialect: () => 'sqlite', transaction: jest.fn((work) => work({ id: 'tx' })) },
  User: {},
  LeitnerSystem: {},
  Test: {},
  RevisionSession: {
    findAll: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    update: jest.fn()
  },
  AdaptiveRevisionRun: { findAll: jest.fn().mockResolvedValue([]) }
}))

jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))

const dayjs = require('dayjs')
const models = require('../../models/index')
const RevisionSessionService = require('../../services/RevisionSession.service')

const TODAY = dayjs().format('YYYY-MM-DD')

const mockSession = {
  id: 1,
  name: 'Révision maths',
  date: TODAY,
  startTime: '09:00',
  endTime: '11:00',
  userId: 1,
  update: jest.fn(),
  destroy: jest.fn(),
  reload: jest.fn().mockResolvedValue({ id: 1, name: 'Révision maths', leitnerSystem: null, test: null })
}

describe('RevisionSession Service', () => {
  beforeEach(() => jest.clearAllMocks())

  // ── findAll ───────────────────────────────────────────────────────────────
  describe('findAll', () => {
    it("retourne les séances de l'utilisateur triées par date", async () => {
      models.RevisionSession.findAll.mockResolvedValue([mockSession])

      const result = await RevisionSessionService.findAll(1)

      expect(models.RevisionSession.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 1 } })
      )
      expect(result).toHaveLength(1)
    })

    it('retourne une liste vide si aucune séance', async () => {
      models.RevisionSession.findAll.mockResolvedValue([])

      const result = await RevisionSessionService.findAll(1)

      expect(result).toEqual([])
    })
  })

  // ── findToday ─────────────────────────────────────────────────────────────
  describe('findToday', () => {
    it('retourne uniquement les séances du jour', async () => {
      models.RevisionSession.findAll.mockResolvedValue([mockSession])

      const result = await RevisionSessionService.findToday(1)

      expect(models.RevisionSession.findAll).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ userId: 1, date: TODAY })
        })
      )
      expect(result).toHaveLength(1)
    })

    it("retourne une liste vide si aucune séance aujourd'hui", async () => {
      models.RevisionSession.findAll.mockResolvedValue([])

      const result = await RevisionSessionService.findToday(1)

      expect(result).toEqual([])
    })
  })

  // ── findOne ───────────────────────────────────────────────────────────────
  describe('findOne', () => {
    it("retourne la séance si elle appartient à l'utilisateur", async () => {
      models.RevisionSession.findOne.mockResolvedValue(mockSession)

      const result = await RevisionSessionService.findOne(1, 1)

      expect(models.RevisionSession.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 1, userId: 1 } })
      )
      expect(result).toEqual(mockSession)
    })

    it("retourne null si la séance n'appartient pas à l'utilisateur", async () => {
      models.RevisionSession.findOne.mockResolvedValue(null)

      const result = await RevisionSessionService.findOne(1, 99)

      expect(result).toBeNull()
    })
  })

  // ── create ────────────────────────────────────────────────────────────────
  describe('create', () => {
    it("crée la séance avec l'userId attaché automatiquement", async () => {
      models.RevisionSession.create.mockResolvedValue(mockSession)

      const result = await RevisionSessionService.create(1, {
        name: 'Révision maths',
        date: TODAY,
        startTime: '09:00',
        endTime: '11:00'
      })

      expect(models.RevisionSession.create).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 1 }),
        { transaction: { id: 'tx' } }
      )
      expect(result).toEqual(mockSession)
    })
  })

  // ── update ────────────────────────────────────────────────────────────────
  describe('update', () => {
    it("met à jour la séance si elle appartient à l'utilisateur", async () => {
      mockSession.update.mockResolvedValue(mockSession)
      models.RevisionSession.findOne.mockResolvedValue(mockSession)

      const result = await RevisionSessionService.update(1, 1, { name: 'Révision physique' })

      expect(mockSession.update).toHaveBeenCalledWith({ name: 'Révision physique' }, { transaction: { id: 'tx' } })
      expect(result).toBeTruthy()
    })

    it('retourne null si la séance est introuvable ou non propriétaire', async () => {
      models.RevisionSession.findOne.mockResolvedValue(null)

      const result = await RevisionSessionService.update(99, 1, { name: 'X' })

      expect(result).toBeNull()
    })
  })

  // ── chevauchement (RM-04) ─────────────────────────────────────────────────
  describe('chevauchement de créneaux', () => {
    const existing = (id, startTime, endTime, name = 'Autre séance') => ({ id, name, startTime, endTime })
    const slot = (startTime, endTime) => ({ name: 'Nouvelle', date: TODAY, startTime, endTime })

    beforeEach(() => {
      models.RevisionSession.create.mockResolvedValue(mockSession)
      models.RevisionSession.findAll.mockResolvedValue([existing(5, '10:00:00', '11:00:00')])
    })

    it('refuse (409) une séance qui empiète sur une autre, avec un message en français', async () => {
      await expect(RevisionSessionService.create(1, slot('10:30', '11:30'))).rejects.toMatchObject({
        statusCode: 409,
        message: expect.stringContaining('Autre séance')
      })
      expect(models.RevisionSession.create).not.toHaveBeenCalled()
    })

    it('refuse une séance qui en contient une autre', async () => {
      await expect(RevisionSessionService.create(1, slot('09:00', '12:00'))).rejects.toMatchObject({ statusCode: 409 })
    })

    it('accepte deux séances contiguës (intervalles demi-ouverts)', async () => {
      await RevisionSessionService.create(1, slot('11:00', '11:30'))
      await RevisionSessionService.create(1, slot('09:30', '10:00'))
      expect(models.RevisionSession.create).toHaveBeenCalledTimes(2)
    })

    it('ne contrôle que les séances du même utilisateur et du même jour (requête filtrée)', async () => {
      await RevisionSessionService.create(7, slot('12:00', '12:30'))
      expect(models.RevisionSession.findAll).toHaveBeenCalledWith({ where: { userId: 7, date: TODAY }, transaction: { id: 'tx' } })
    })

    it("à la modification, ignore la séance elle-même mais refuse l'empiètement sur une autre", async () => {
      const own = { ...mockSession, id: 1, date: TODAY, startTime: '10:00:00', endTime: '11:00:00', update: jest.fn() }
      own.reload = jest.fn().mockResolvedValue(own)
      models.RevisionSession.findOne.mockResolvedValue(own)
      models.RevisionSession.findAll.mockResolvedValue([existing(1, '10:00:00', '11:00:00'), existing(5, '12:00:00', '13:00:00')])

      await RevisionSessionService.update(1, 1, { endTime: '11:30' }) // agrandit sa propre plage : autorisé
      expect(own.update).toHaveBeenCalledWith({ endTime: '11:30' }, { transaction: { id: 'tx' } })

      await expect(RevisionSessionService.update(1, 1, { endTime: '12:30' })).rejects.toMatchObject({ statusCode: 409 })
    })

    it("à la modification, ne contrôle rien si ni la date ni les heures ne changent", async () => {
      const own = { ...mockSession, id: 1, update: jest.fn() }
      own.reload = jest.fn().mockResolvedValue(own)
      models.RevisionSession.findOne.mockResolvedValue(own)
      models.RevisionSession.findAll.mockClear()

      await RevisionSessionService.update(1, 1, { name: 'Renommée' })

      expect(models.RevisionSession.findAll).not.toHaveBeenCalled()
    })
  })

  // ── delete ────────────────────────────────────────────────────────────────
  describe('delete', () => {
    it("supprime la séance si elle appartient à l'utilisateur", async () => {
      mockSession.destroy.mockResolvedValue()
      models.RevisionSession.findOne.mockResolvedValue(mockSession)

      const result = await RevisionSessionService.delete(1, 1)

      expect(mockSession.destroy).toHaveBeenCalledTimes(1)
      expect(result).toBe(true)
    })

    it('retourne false si la séance est introuvable ou non propriétaire', async () => {
      models.RevisionSession.findOne.mockResolvedValue(null)

      const result = await RevisionSessionService.delete(99, 1)

      expect(result).toBe(false)
    })
  })

  // ── validateMatchingSessions ─────────────────────────────────────────────────
  // Auto-validation d'une séance planifiée par une pratique réelle correspondante
  // (2026-09-04, demande explicite de l'utilisateur).
  describe('validateMatchingSessions', () => {
    it('idSystem fourni — valide les séances du jour non faites liées à ce système', async () => {
      models.RevisionSession.update.mockResolvedValue([2])

      const count = await RevisionSessionService.validateMatchingSessions({ userId: 1, idSystem: 5 })

      expect(models.RevisionSession.update).toHaveBeenCalledWith(
        { isDone: true },
        { where: { userId: 1, date: TODAY, isDone: false, idSystem: 5 } }
      )
      expect(count).toBe(2)
    })

    it('idTest fourni — valide les séances du jour non faites liées à ce test', async () => {
      models.RevisionSession.update.mockResolvedValue([1])

      const count = await RevisionSessionService.validateMatchingSessions({ userId: 1, idTest: 7 })

      expect(models.RevisionSession.update).toHaveBeenCalledWith(
        { isDone: true },
        { where: { userId: 1, date: TODAY, isDone: false, idTest: 7 } }
      )
      expect(count).toBe(1)
    })

    it('ni idSystem ni idTest — ne fait aucune requête, retourne 0', async () => {
      const count = await RevisionSessionService.validateMatchingSessions({ userId: 1 })

      expect(models.RevisionSession.update).not.toHaveBeenCalled()
      expect(models.AdaptiveRevisionRun.findAll).not.toHaveBeenCalled()
      expect(count).toBe(0)
    })

    // C-07.07 : un créneau couvert par un parcours adaptatif ouvert attend la clôture du parcours.
    it('parcours adaptatifs ouverts — exclut leurs créneaux de la validation, par identifiant', async () => {
      models.AdaptiveRevisionRun.findAll.mockResolvedValueOnce([{ revisionSessionId: 3 }, { revisionSessionId: 8 }])
      models.RevisionSession.update.mockResolvedValue([1])

      const count = await RevisionSessionService.validateMatchingSessions({ userId: 1, idSystem: 5 })

      expect(models.AdaptiveRevisionRun.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ userId: 1, status: ['active', 'paused'] }) })
      )
      const where = models.RevisionSession.update.mock.calls[0][1].where
      expect(where).toMatchObject({ userId: 1, date: TODAY, isDone: false, idSystem: 5 })
      const notIn = Object.getOwnPropertySymbols(where.id).map((symbol) => where.id[symbol])
      expect(notIn).toEqual([[3, 8]])
      expect(count).toBe(1)
    })

    it('aucun parcours ouvert — la requête reste exactement celle du mode libre', async () => {
      models.AdaptiveRevisionRun.findAll.mockResolvedValueOnce([])
      models.RevisionSession.update.mockResolvedValue([1])

      await RevisionSessionService.validateMatchingSessions({ userId: 1, idTest: 7 })

      expect(models.RevisionSession.update.mock.calls[0][1].where).toEqual({ userId: 1, date: TODAY, isDone: false, idTest: 7 })
    })

    it('aucune séance correspondante — retourne 0', async () => {
      models.RevisionSession.update.mockResolvedValue([0])

      const count = await RevisionSessionService.validateMatchingSessions({ userId: 1, idSystem: 99 })

      expect(count).toBe(0)
    })
  })
})
