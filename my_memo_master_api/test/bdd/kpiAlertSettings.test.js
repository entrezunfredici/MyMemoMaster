// Tests de KpiAlertSettings.service sur base SQLite en mémoire (couches réelles).
process.env.AUTH_JWT_SECRET = 'test-secret'
process.env.NODE_ENV = 'test'
process.env.DB_STORAGE = ':memory:'

jest.mock('../../jobs/fifo.cron', () => ({ startFifoCron: jest.fn() }))
jest.mock('../../jobs/reminder.worker', () => ({ startReminderWorker: jest.fn() }))
jest.mock('../../jobs/reminder.queue', () => ({ getReminderQueue: jest.fn(), closeReminderQueue: jest.fn() }))
jest.mock('../../jobs/kpiAlert.cron', () => ({ startKpiAlertCron: jest.fn() }))
jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))

const db = require('../../models')
const service = require('../../services/KpiAlertSettings.service')

let userA
let userB

const makeUser = (roleId, name) =>
  db.User.create({
    name,
    email: `${name}@test.fr`,
    password: 'x',
    roleId,
    hasValidatedEmail: true,
    createdAt: new Date(),
    updatedAt: new Date()
  })

beforeAll(async () => {
  await db.syncModels({ force: true })
  const role = await db.Role.create({ name: 'Étudiant' })
  userA = (await makeUser(role.roleId, 'alerteA')).userId
  userB = (await makeUser(role.roleId, 'alerteB')).userId
})

describe('KpiAlertSettings.service', () => {
  test('getOrCreate : crée les valeurs par défaut au premier appel', async () => {
    const s = await service.getOrCreate(userA)
    expect(s).toMatchObject({
      userId: userA,
      enabled: true,
      inAppEnabled: true,
      emailEnabled: false,
      pushEnabled: false,
      streakAlertEnabled: true,
      disciplineAlertEnabled: true,
      scoreDropAlertEnabled: true,
      thresholdDiscipline: 40
    })
  })

  test('getOrCreate : idempotent, une seule ligne par utilisateur', async () => {
    await service.getOrCreate(userA)
    await service.getOrCreate(userA)
    expect(await db.UserKpiAlertSettings.count({ where: { userId: userA } })).toBe(1)
  })

  test('update : applique les champs autorisés et les persiste', async () => {
    await service.update(userA, { emailEnabled: true, thresholdDiscipline: 60 })
    const row = await db.UserKpiAlertSettings.findOne({ where: { userId: userA } })
    expect(row.emailEnabled).toBe(true)
    expect(row.thresholdDiscipline).toBe(60)
    expect(row.inAppEnabled).toBe(true)
  })

  test('update : une valeur false est bien appliquée (≠ undefined)', async () => {
    await service.update(userA, { enabled: false })
    expect((await service.getOrCreate(userA)).enabled).toBe(false)
  })

  test('update : les champs hors liste blanche sont ignorés (userId, id, inconnus)', async () => {
    const before = await service.getOrCreate(userA)
    await service.update(userA, { userId: userB, id: 9999, isAdmin: true, thresholdDiscipline: 55 })
    const after = await db.UserKpiAlertSettings.findOne({ where: { userId: userA } })
    expect(after.userId).toBe(userA)
    expect(after.id).toBe(before.id)
    expect(after.thresholdDiscipline).toBe(55)
    expect(await db.UserKpiAlertSettings.count({ where: { userId: userB } })).toBe(0)
  })

  test('update : objet vide, rien ne change', async () => {
    const before = (await service.getOrCreate(userA)).toJSON()
    await service.update(userA, {})
    expect((await service.getOrCreate(userA)).toJSON()).toEqual(before)
  })

  test('update : crée la ligne si elle n’existe pas encore', async () => {
    await service.update(userB, { pushEnabled: true })
    expect((await service.getOrCreate(userB)).pushEnabled).toBe(true)
  })

  test('les réglages de deux utilisateurs sont indépendants', async () => {
    await service.update(userA, { thresholdDiscipline: 10 })
    await service.update(userB, { thresholdDiscipline: 90 })
    expect((await service.getOrCreate(userA)).thresholdDiscipline).toBe(10)
    expect((await service.getOrCreate(userB)).thresholdDiscipline).toBe(90)
  })
})
