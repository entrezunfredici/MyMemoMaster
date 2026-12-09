const {
  LeitnerSystem,
  LeitnerBox,
  LeitnerSystemsUsers,
  LeitnerReviewSession,
  AiGenerationBatch,
  AiGeneratedCard,
  AiUsageLog,
  Subject,
  Tag,
  instance
} = require('../../models/index')
const LeitnerSystemService = require('../../services/LeitnerSystem.service')
const rightsCache = require('../../helpers/leitnerRightsCache')

const mockTransaction = { commit: jest.fn(), rollback: jest.fn() }

const mockSubject = { subjectId: 1, name: 'Maths' }

jest.mock('../../models/index', () => ({
  LeitnerSystem: {
    findAll: jest.fn(),
    findByPk: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    destroy: jest.fn()
  },
  LeitnerBox: {
    bulkCreate: jest.fn()
  },
  LeitnerSystemsUsers: {
    findOne: jest.fn(),
    upsert: jest.fn()
  },
  LeitnerReviewSession: { update: jest.fn() },
  AiGenerationBatch: { findAll: jest.fn(), destroy: jest.fn() },
  AiGeneratedCard: { destroy: jest.fn() },
  AiUsageLog: { update: jest.fn() },
  Subject: {},
  Tag: {},
  instance: {
    transaction: jest.fn()
  }
}))

jest.mock('../../helpers/leitnerRightsCache', () => ({
  invalidateRights: jest.fn().mockResolvedValue(undefined)
}))

const SUBJECT_INCLUDE = { model: Subject, as: 'subject', attributes: ['subjectId', 'name'] }
const TAG_INCLUDE = { model: Tag, as: 'tags', attributes: ['tagId', 'name'], through: { attributes: [] } }

describe('LeitnerSystemService', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockTransaction.commit.mockResolvedValue()
    mockTransaction.rollback.mockResolvedValue()
  })

  test('findAll - userId valide - retourne les systèmes de l\'utilisateur', async () => {
    const mockSystems = [
      { idSystem: 1, name: 'Système Leitner Mathématiques', idUser: 1, subject: mockSubject },
      { idSystem: 2, name: 'Système Leitner Physique', idUser: 1, subject: null }
    ]
    LeitnerSystem.findAll.mockResolvedValue(mockSystems)

    const systems = await LeitnerSystemService.findAll(1)

    expect(LeitnerSystem.findAll).toHaveBeenCalledWith({
      where: { idUser: 1 },
      include: [SUBJECT_INCLUDE, TAG_INCLUDE]
    })
    expect(systems).toEqual(mockSystems)
  })

  test('findBySubject - subjectId + userId valides - retourne les systèmes filtrés', async () => {
    const mockSystems = [
      { idSystem: 1, name: 'Système Leitner Mathématiques', idUser: 1, subject: mockSubject }
    ]
    LeitnerSystem.findAll.mockResolvedValue(mockSystems)

    const systems = await LeitnerSystemService.findBySubject(1, 1)

    expect(LeitnerSystem.findAll).toHaveBeenCalledWith({
      where: { subjectId: 1, idUser: 1 },
      include: [SUBJECT_INCLUDE, TAG_INCLUDE]
    })
    expect(systems).toEqual(mockSystems)
  })

  test('findOne - id valide - retourne le système avec le sujet inclus', async () => {
    const mockSystem = { idSystem: 1, name: 'Système Leitner Mathématiques', subject: mockSubject }
    LeitnerSystem.findByPk.mockResolvedValue(mockSystem)

    const system = await LeitnerSystemService.findOne(1)

    expect(LeitnerSystem.findByPk).toHaveBeenCalledWith(1, { include: [SUBJECT_INCLUDE, TAG_INCLUDE] })
    expect(system).toEqual(mockSystem)
  })

  test('findOne - id inexistant - retourne null', async () => {
    LeitnerSystem.findByPk.mockResolvedValue(null)

    const system = await LeitnerSystemService.findOne(99)

    expect(LeitnerSystem.findByPk).toHaveBeenCalledWith(99, { include: [SUBJECT_INCLUDE, TAG_INCLUDE] })
    expect(system).toBeNull()
  })

  test('create - données valides - crée le système avec 5 boîtes par défaut et retourne avec sujet', async () => {
    const mockCreated = { idSystem: 3, name: 'Système Leitner Chimie', idUser: 3, subjectId: 1 }
    const mockWithSubject = { ...mockCreated, subject: mockSubject }

    instance.transaction.mockResolvedValue(mockTransaction)
    LeitnerSystem.create.mockResolvedValue(mockCreated)
    LeitnerBox.bulkCreate.mockResolvedValue([])
    LeitnerSystem.findByPk.mockResolvedValue(mockWithSubject)

    const system = await LeitnerSystemService.create({
      name: 'Système Leitner Chimie',
      idUser: 3,
      subjectId: 1
    })

    expect(instance.transaction).toHaveBeenCalled()
    expect(LeitnerSystem.create).toHaveBeenCalledWith(
      { name: 'Système Leitner Chimie', idUser: 3, subjectId: 1 },
      { transaction: mockTransaction }
    )
    expect(LeitnerBox.bulkCreate).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ idSystem: 3, level: 1 })]),
      { transaction: mockTransaction }
    )
    expect(LeitnerBox.bulkCreate).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ level: 5 })]),
      expect.anything()
    )
    expect(mockTransaction.commit).toHaveBeenCalled()
    expect(LeitnerSystem.findByPk).toHaveBeenCalledWith(3, { include: [SUBJECT_INCLUDE, TAG_INCLUDE] })
    expect(system).toEqual(mockWithSubject)
  })

  // Régression : les 5 boîtes par défaut portaient des raccourcis de test (5/10/15/20/30 s)
  // appliqués tels quels en prod (intervall est en secondes dans tous les environnements,
  // aucun branchement dev/prod dans le code — voir DECISIONS.md 2026-06-06). Passage aux
  // valeurs de répétition espacée réelles une fois le fonctionnement validé.
  test('create - les 5 boîtes par défaut portent les intervalles réels (1j/3j/7j/14j/30j en secondes)', async () => {
    instance.transaction.mockResolvedValue(mockTransaction)
    LeitnerSystem.create.mockResolvedValue({ idSystem: 3, idUser: 3, subjectId: 1 })
    LeitnerBox.bulkCreate.mockResolvedValue([])
    LeitnerSystem.findByPk.mockResolvedValue({})

    await LeitnerSystemService.create({ name: 'Test', idUser: 3, subjectId: 1 })

    const [boxes] = LeitnerBox.bulkCreate.mock.calls[0]
    expect(boxes.map((b) => b.intervall)).toEqual([86400, 259200, 604800, 1209600, 2592000])
  })

  test('create - les 5 boîtes par défaut ont chacune une couleur distincte : rouge, orange, vert, turquoise, bleu', async () => {
    instance.transaction.mockResolvedValue(mockTransaction)
    LeitnerSystem.create.mockResolvedValue({ idSystem: 3, idUser: 3, subjectId: 1 })
    LeitnerBox.bulkCreate.mockResolvedValue([])
    LeitnerSystem.findByPk.mockResolvedValue({})

    await LeitnerSystemService.create({ name: 'Test', idUser: 3, subjectId: 1 })

    const [boxes] = LeitnerBox.bulkCreate.mock.calls[0]
    expect(boxes.map((b) => b.color)).toEqual([0xe40101, 0xfb9609, 0x01b207, 0x0affce, 0x001eff])
    expect(new Set(boxes.map((b) => b.color)).size).toBe(5)
  })

  test('create - erreur DB - rollback et propage l\'erreur', async () => {
    instance.transaction.mockResolvedValue(mockTransaction)
    LeitnerSystem.create.mockRejectedValue(new Error('DB error'))

    await expect(
      LeitnerSystemService.create({ name: 'Test', idUser: 1, subjectId: null })
    ).rejects.toThrow('DB error')

    expect(mockTransaction.rollback).toHaveBeenCalled()
    expect(mockTransaction.commit).not.toHaveBeenCalled()
  })

  test('update - utilisateur propriétaire - met à jour et retourne true', async () => {
    const mockSystem = { idSystem: 1, idUser: 2, update: jest.fn() }
    LeitnerSystem.findByPk.mockResolvedValue(mockSystem)

    const result = await LeitnerSystemService.update({
      idSystem: 1,
      idUser: 2,
      name: 'Système mis à jour',
      subjectId: 1
    })

    expect(LeitnerSystem.findByPk).toHaveBeenCalledWith(1)
    expect(mockSystem.update).toHaveBeenCalledWith({ name: 'Système mis à jour', subjectId: 1 })
    expect(result).toBe(true)
  })

  test('update - utilisateur non propriétaire - ne met pas à jour et retourne false', async () => {
    const mockSystem = { idSystem: 1, idUser: 3, update: jest.fn() }
    LeitnerSystem.findByPk.mockResolvedValue(mockSystem)

    const result = await LeitnerSystemService.update({
      idSystem: 1,
      idUser: 2,
      name: 'Système mis à jour'
    })

    expect(LeitnerSystem.findByPk).toHaveBeenCalledWith(1)
    expect(mockSystem.update).not.toHaveBeenCalled()
    expect(result).toBe(false)
  })

  test('delete - utilisateur propriétaire - supprime et retourne true', async () => {
    const mockSystem = { idSystem: 1, idUser: 2, name: 'Histoire', subjectId: 4, destroy: jest.fn() }
    LeitnerSystem.findByPk.mockResolvedValue(mockSystem)
    instance.transaction.mockImplementation((work) => work(mockTransaction))
    AiGenerationBatch.findAll.mockResolvedValue([])

    const result = await LeitnerSystemService.delete(1, 2)

    expect(LeitnerSystem.findByPk).toHaveBeenCalledWith(1)
    // L'historique de révision est détaché (nom et matière conservés), jamais supprimé.
    expect(LeitnerReviewSession.update).toHaveBeenCalledWith(
      { idSystem: null, systemName: 'Histoire', subjectId: 4 },
      { where: { idSystem: 1 }, transaction: mockTransaction }
    )
    expect(mockSystem.destroy).toHaveBeenCalledWith({ transaction: mockTransaction })
    expect(AiGenerationBatch.destroy).not.toHaveBeenCalled()
    expect(result).toBe(true)
  })

  test('delete - système avec lots IA - détache les journaux, supprime cartes IA et lots, détache l\'historique, puis supprime le système', async () => {
    const order = []
    const mockSystem = { idSystem: 1, idUser: 2, destroy: jest.fn(async () => order.push('system')) }
    LeitnerSystem.findByPk.mockResolvedValue(mockSystem)
    instance.transaction.mockImplementation((work) => work(mockTransaction))
    AiGenerationBatch.findAll.mockResolvedValue([{ id: 7 }, { id: 8 }])
    AiUsageLog.update.mockImplementation(async () => order.push('usage'))
    AiGeneratedCard.destroy.mockImplementation(async () => order.push('cards'))
    AiGenerationBatch.destroy.mockImplementation(async () => order.push('batches'))
    LeitnerReviewSession.update.mockImplementation(async () => order.push('reviews'))

    const result = await LeitnerSystemService.delete(1, 2)

    expect(AiUsageLog.update).toHaveBeenCalledWith(
      { idBatch: null },
      expect.objectContaining({ transaction: mockTransaction })
    )
    expect(order).toEqual(['usage', 'cards', 'batches', 'reviews', 'system'])
    expect(result).toBe(true)
  })

  test('delete - échec en cours de suppression - propage l\'erreur (transaction annulée par Sequelize)', async () => {
    const mockSystem = { idSystem: 1, idUser: 2, destroy: jest.fn().mockRejectedValue(new Error('FK')) }
    LeitnerSystem.findByPk.mockResolvedValue(mockSystem)
    instance.transaction.mockImplementation((work) => work(mockTransaction))
    AiGenerationBatch.findAll.mockResolvedValue([])

    await expect(LeitnerSystemService.delete(1, 2)).rejects.toThrow('FK')
  })

  test('delete - utilisateur non propriétaire - ne supprime pas et retourne false', async () => {
    const mockSystem = { idSystem: 1, idUser: 3, destroy: jest.fn() }
    LeitnerSystem.findByPk.mockResolvedValue(mockSystem)

    const result = await LeitnerSystemService.delete(1, 2)

    expect(LeitnerSystem.findByPk).toHaveBeenCalledWith(1)
    expect(mockSystem.destroy).not.toHaveBeenCalled()
    expect(instance.transaction).not.toHaveBeenCalled()
    expect(result).toBe(false)
  })

  // ─── share ──────────────────────────────────────────────────────────────────

  test('share - propriétaire avec shareRight - upsert le partage et invalide le cache de droits (R5)', async () => {
    LeitnerSystemsUsers.findOne.mockResolvedValue({ shareRight: true })
    LeitnerSystemsUsers.upsert.mockResolvedValue([{}, true])

    const result = await LeitnerSystemService.share({
      idUserOwner: 1,
      idUserShared: 2,
      idSystem: 10,
      writeRight: true,
      shareRight: false,
      shareWithWriteRightRight: false,
      shareWithAllRights: true
    })

    expect(LeitnerSystemsUsers.upsert).toHaveBeenCalledWith({
      idUser: 2,
      idSystem: 10,
      writeRight: true,
      shareRight: false,
      shareWithWriteRightRight: false,
      shareWithAllRights: true
    })
    expect(rightsCache.invalidateRights).toHaveBeenCalledWith(2, 10)
    expect(result).toEqual({ message: 'Système partagé avec succès.' })
  })

  test('share - sans droit de partage - lève une erreur sans écrire ni invalider le cache', async () => {
    LeitnerSystemsUsers.findOne.mockResolvedValue({ shareRight: false })

    await expect(
      LeitnerSystemService.share({ idUserOwner: 1, idUserShared: 2, idSystem: 10 })
    ).rejects.toThrow("Vous n'avez pas les droits pour partager ce système.")

    expect(LeitnerSystemsUsers.upsert).not.toHaveBeenCalled()
    expect(rightsCache.invalidateRights).not.toHaveBeenCalled()
  })

  test("share - aucune relation existante pour l'auteur du partage - lève une erreur", async () => {
    LeitnerSystemsUsers.findOne.mockResolvedValue(null)

    await expect(
      LeitnerSystemService.share({ idUserOwner: 1, idUserShared: 2, idSystem: 10 })
    ).rejects.toThrow("Vous n'avez pas les droits pour partager ce système.")

    expect(LeitnerSystemsUsers.upsert).not.toHaveBeenCalled()
  })
})
