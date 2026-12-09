// Suppression d'un système de cartes qui possède un historique : base SQLite en mémoire, contraintes de clé étrangère réelles.

process.env.AUTH_JWT_SECRET = 'test-secret'
process.env.NODE_ENV = 'test'
process.env.DB_STORAGE = ':memory:'

jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))
jest.mock('../../helpers/leitnerRightsCache', () => ({ invalidateRights: jest.fn().mockResolvedValue(undefined) }))

const db = require('../../models')
const leitnerSystemService = require('../../services/LeitnerSystem.service')
const leitnerReviewSessionService = require('../../services/LeitnerReviewSession.service')

let user
let other

async function createSystem(idUser) {
  const system = await db.LeitnerSystem.create({ name: 'Histoire', idUser })
  const box = await db.LeitnerBox.create({ idSystem: system.idSystem, level: 1, intervall: 86400, color: '#fff' })
  const question = await db.Question.create({ statement: 'Q', questionPosition: 0, type: 'text' })
  await db.LeitnerCard.create({ idBox: box.idBox, idQuestion: question.idQuestion })
  return system
}

beforeAll(async () => {
  await db.syncModels({ force: true })
  const role = await db.Role.create({ name: 'Étudiant' })
  const make = (email) => db.User.create({ name: email, email, password: 'x', roleId: role.roleId, hasValidatedEmail: true })
  user = await make('owner@test.fr')
  other = await make('other@test.fr')
})

afterAll(async () => {
  await db.instance.close()
})

describe('LeitnerSystemService.delete - historique', () => {
  test("supprime un système avec cartes, lots IA et historique : l'historique de tous les utilisateurs est conservé, détaché du système", async () => {
    const system = await createSystem(user.userId)
    await db.LeitnerReviewSession.create({
      userId: user.userId,
      idSystem: system.idSystem,
      cardsReviewed: 3,
      durationSeconds: 60,
      completedAt: new Date()
    })
    // Séance d'un autre utilisateur du système partagé : elle doit survivre elle aussi.
    await db.LeitnerReviewSession.create({
      userId: other.userId,
      idSystem: system.idSystem,
      cardsReviewed: 5,
      durationSeconds: 90,
      completedAt: new Date()
    })
    const batch = await db.AiGenerationBatch.create({
      userId: user.userId,
      idSystem: system.idSystem,
      status: 'done',
      model: 'm',
      cardsRequested: 1,
      cardsGenerated: 1
    })
    await db.AiGeneratedCard.create({ idBatch: batch.id, statement: 'S', type: 'text' })
    const log = await db.AiUsageLog.create({ userId: user.userId, idBatch: batch.id, provider: 'mistral', operation: 'chat_completion' })

    await expect(leitnerSystemService.delete(system.idSystem, user.userId)).resolves.toBe(true)

    expect(await db.LeitnerSystem.findByPk(system.idSystem)).toBeNull()
    const history = await db.LeitnerReviewSession.findAll({ where: { userId: [user.userId, other.userId] }, order: [['cardsReviewed', 'ASC']] })
    expect(history.map((h) => [h.userId, h.idSystem, h.systemName, h.cardsReviewed])).toEqual([
      [user.userId, null, 'Histoire', 3],
      [other.userId, null, 'Histoire', 5]
    ])
    expect(await db.AiGenerationBatch.count({ where: { idSystem: system.idSystem } })).toBe(0)
    expect(await db.AiGeneratedCard.count({ where: { idBatch: batch.id } })).toBe(0)
    expect((await db.AiUsageLog.findByPk(log.id)).idBatch).toBeNull()
  })

  test("refuse la suppression d'un système d'un autre utilisateur et ne touche à rien", async () => {
    const system = await createSystem(other.userId)
    await db.LeitnerReviewSession.create({ userId: other.userId, idSystem: system.idSystem, cardsReviewed: 1, durationSeconds: 10, completedAt: new Date() })

    await expect(leitnerSystemService.delete(system.idSystem, user.userId)).resolves.toBe(false)

    expect(await db.LeitnerSystem.findByPk(system.idSystem)).not.toBeNull()
    expect(await db.LeitnerReviewSession.count({ where: { idSystem: system.idSystem } })).toBe(1)
  })

  test('les séances conservées restent comptées dans les KPI, y compris filtrées par matière', async () => {
    const subject = await db.Subject.create({ name: 'Histoire' })
    const kept = await db.LeitnerSystem.create({ name: 'Garde', idUser: user.userId, subjectId: subject.subjectId })
    const removed = await db.LeitnerSystem.create({ name: 'Supprimé', idUser: user.userId, subjectId: subject.subjectId })
    await db.LeitnerReviewSession.destroy({ where: { userId: user.userId } })
    for (const s of [kept, removed]) {
      await leitnerReviewSessionService.create({ userId: user.userId, idSystem: s.idSystem, cardsReviewed: 2, durationSeconds: 30 })
    }

    await leitnerSystemService.delete(removed.idSystem, user.userId)

    expect(await leitnerReviewSessionService.findByUser(user.userId)).toHaveLength(2)
    expect(await leitnerReviewSessionService.findByUser(user.userId, [subject.subjectId])).toHaveLength(2)
    expect(await leitnerReviewSessionService.findByUser(user.userId, [subject.subjectId + 99])).toHaveLength(0)
  })
})
