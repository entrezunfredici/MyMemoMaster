// Suppression d'un système de cartes qui possède un historique : base SQLite en mémoire, contraintes de clé étrangère réelles.

process.env.AUTH_JWT_SECRET = 'test-secret'
process.env.NODE_ENV = 'test'
process.env.DB_STORAGE = ':memory:'

jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))
jest.mock('../../helpers/leitnerRightsCache', () => ({ invalidateRights: jest.fn().mockResolvedValue(undefined) }))

const db = require('../../models')
const leitnerSystemService = require('../../services/LeitnerSystem.service')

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
  test('supprime un système avec cartes, historique de révision et lots IA, et conserve le journal de consommation', async () => {
    const system = await createSystem(user.userId)
    await db.LeitnerReviewSession.create({
      userId: user.userId,
      idSystem: system.idSystem,
      cardsReviewed: 3,
      durationSeconds: 60,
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
    expect(await db.LeitnerReviewSession.count({ where: { idSystem: system.idSystem } })).toBe(0)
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
})
