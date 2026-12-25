// Tests du temps réel du tableau blanc (WB 1.0) : vrai serveur HTTP + Socket.IO, base SQLite en mémoire,
// clients socket.io-client. Les écritures passent par l'API REST, le socket ne fait que diffuser.

process.env.AUTH_JWT_SECRET = 'test-secret'
process.env.NODE_ENV = 'test'
process.env.VITE_FRONT_URL = 'http://localhost:5173'
process.env.DB_STORAGE = ':memory:'

jest.mock('../../jobs/fifo.cron', () => ({ startFifoCron: jest.fn() }))
jest.mock('../../jobs/reminder.worker', () => ({ startReminderWorker: jest.fn() }))
jest.mock('../../jobs/reminder.queue', () => ({ getReminderQueue: jest.fn(), closeReminderQueue: jest.fn() }))
jest.mock('../../jobs/kpiAlert.cron', () => ({ startKpiAlertCron: jest.fn() }))
jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))

const crypto = require('crypto')
const http = require('http')
const request = require('supertest')
const jwt = require('jsonwebtoken')
const { io: connect } = require('socket.io-client')
const app = require('../../app')
const db = require('../../models')
const realtime = require('../../services/WhiteboardRealtime.service')

const BASE = '/api/v1/whiteboards'
const uuid = () => crypto.randomUUID()

let server
let url
let teacher
let student
let stranger
let tokens
let classGroupId
const clients = []

const makeToken = (id, options = { expiresIn: '1d' }) => jwt.sign({ id }, 'test-secret', options)
const api = (method, path, token, body) => {
  const req = request(app)[method](`${BASE}${path}`).set('Authorization', `Bearer ${token}`)
  return body === undefined ? req : req.send(body)
}
const createBoard = async (title = 'Cours') => (await api('post', '', tokens.teacher, { title })).body.data
const createZone = async (boardId) =>
  (await api('post', `/${boardId}/zones`, tokens.teacher, { name: 'Zone', x: 0, y: 0, width: 400, height: 300 })).body.data
const strokeOp = (zoneId, objectId = uuid()) => ({
  operationId: uuid(),
  kind: 'object.create',
  objectId,
  zoneId,
  type: 'stroke',
  geometry: { x: 10, y: 20, width: 30, height: 10 },
  style: { color: '#1e293b', width: 3 },
  payload: { points: [0, 0, 10, 5, 30, 10] }
})
const send = (boardId, operations, token = tokens.teacher) => api('post', `/${boardId}/operations`, token, { operations })
const grant = (zoneId, subjectType, subjectId, actions) =>
  db.WhiteboardZonePermission.create({ zoneId, subjectType, subjectId, actions })

/** Connecte un client ; les événements reçus sont mis de côté pour pouvoir les attendre ou vérifier leur absence. */
const open = (token) =>
  new Promise((resolve, reject) => {
    const socket = connect(url, { path: '/api/socket.io', transports: ['websocket'], auth: { token }, reconnection: false })
    socket.received = []
    socket.onAny((event, payload) => socket.received.push({ event, payload }))
    clients.push(socket)
    socket.on('connect', () => resolve(socket))
    socket.on('connect_error', reject)
  })
const join = (socket, boardId) => new Promise((resolve) => socket.emit('board:join', { boardId }, resolve))
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const eventsOf = (socket, name) => socket.received.filter((entry) => entry.event === name).map((entry) => entry.payload)
const waitFor = async (socket, name, count = 1) => {
  for (let i = 0; i < 100; i += 1) {
    if (eventsOf(socket, name).length >= count) return eventsOf(socket, name)
    await wait(20)
  }
  throw new Error(`Événement « ${name} » jamais reçu`)
}

beforeAll(async () => {
  await db.syncModels({ force: true })
  server = http.createServer(app)
  realtime.attach(server, { corsOrigins: ['http://localhost:5173'] })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${server.address().port}`

  const role = await db.Role.create({ name: 'Utilisateur' })
  const makeUser = (name) =>
    db.User.create({ name, email: `${name}@test.fr`, password: 'x', roleId: role.roleId, hasValidatedEmail: true, createdAt: new Date(), updatedAt: new Date() })
  teacher = await makeUser('Prof')
  student = await makeUser('Eleve')
  stranger = await makeUser('Inconnu')
  tokens = { teacher: makeToken(teacher.userId), student: makeToken(student.userId), stranger: makeToken(stranger.userId) }
  const group = await db.ClassGroup.create({ name: 'Terminale', createdBy: teacher.userId })
  classGroupId = group.id
  await db.ClassGroupUsers.bulkCreate([
    { classGroupId, userId: teacher.userId, role: 'teacher' },
    { classGroupId, userId: student.userId, role: 'student' }
  ])
})

afterEach(async () => {
  clients.splice(0).forEach((socket) => socket.close())
  await db.WhiteboardZonePermission.destroy({ where: {} })
  await db.WhiteboardObject.destroy({ where: {} })
  await db.WhiteboardZone.destroy({ where: {} })
  await db.Whiteboard.destroy({ where: {} })
})

afterAll(async () => {
  await realtime.close()
  await new Promise((resolve) => server.close(resolve))
})

describe('connexion', () => {
  test('refuse un client sans jeton ou avec un jeton invalide', async () => {
    await expect(open(undefined)).rejects.toThrow('Authentification requise.')
    await expect(open('pas-un-jeton')).rejects.toThrow('Token invalide ou expiré.')
  })

  test('refuse un jeton expiré', async () => {
    await expect(open(makeToken(teacher.userId, { expiresIn: -10 }))).rejects.toThrow('Token invalide ou expiré.')
  })

  test('board:join - tableau inexistant ou inaccessible : même réponse « not_found »', async () => {
    const board = await createBoard()
    const outsider = await open(tokens.stranger)

    expect(await join(outsider, board.id)).toEqual({ ok: false, code: 'not_found' })
    expect(await join(outsider, 99999)).toEqual({ ok: false, code: 'not_found' })
    expect(await join(outsider, 'abc')).toEqual({ ok: false, code: 'invalid' })
  })
})

describe('diffusion des objets', () => {
  test('un trait créé par l\'enseignant arrive à l\'élève qui peut lire sa zone, pas à celui qui ne le peut pas', async () => {
    const board = await createBoard()
    const zone = await createZone(board.id)
    await grant(zone.id, 'user', student.userId, ['read'])
    const teacherSocket = await open(tokens.teacher)
    const studentSocket = await open(tokens.student)
    expect((await join(teacherSocket, board.id)).ok).toBe(true)
    expect((await join(studentSocket, board.id)).ok).toBe(true)

    const objectId = uuid()
    await send(board.id, [strokeOp(zone.id, objectId)])

    const [message] = await waitFor(studentSocket, 'objects:changed')
    expect(message.boardId).toBe(board.id)
    expect(message.created).toHaveLength(1)
    expect(message.created[0]).toMatchObject({ id: objectId, zoneId: zone.id, type: 'stroke', version: 1, createdBy: teacher.userId })
    expect(message.updated).toEqual([])
    expect(message.deleted).toEqual([])
  })

  test('une zone que l\'élève ne peut pas lire ne lui envoie rien', async () => {
    const board = await createBoard()
    const open1 = await createZone(board.id)
    const secret = await createZone(board.id)
    await grant(open1.id, 'user', student.userId, ['read'])
    const studentSocket = await open(tokens.student)
    await join(studentSocket, board.id)

    await send(board.id, [strokeOp(secret.id)])
    await send(board.id, [strokeOp(open1.id)])

    const messages = await waitFor(studentSocket, 'objects:changed')
    await wait(100)
    expect(eventsOf(studentSocket, 'objects:changed')).toHaveLength(1)
    expect(messages[0].created[0].zoneId).toBe(open1.id)
  })

  test('mise à jour (version incrémentée) et suppression sont diffusées', async () => {
    const board = await createBoard()
    const zone = await createZone(board.id)
    await grant(zone.id, 'user', student.userId, ['read'])
    const objectId = uuid()
    await send(board.id, [strokeOp(zone.id, objectId)])
    const studentSocket = await open(tokens.student)
    await join(studentSocket, board.id)

    await send(board.id, [{ operationId: uuid(), kind: 'object.transform', objectId, baseVersion: 1, changes: { x: 50 } }])
    const [moved] = await waitFor(studentSocket, 'objects:changed')
    expect(moved.updated[0]).toMatchObject({ id: objectId, x: 50, version: 2, zoneId: zone.id })

    await send(board.id, [{ operationId: uuid(), kind: 'object.delete', objectId }])
    const all = await waitFor(studentSocket, 'objects:changed', 2)
    expect(all[1].deleted).toEqual([objectId])
  })

  test('les opérations refusées ou rejouées ne diffusent rien', async () => {
    const board = await createBoard()
    const zone = await createZone(board.id)
    await grant(zone.id, 'user', student.userId, ['read'])
    const studentSocket = await open(tokens.student)
    await join(studentSocket, board.id)
    const objectId = uuid()

    await send(board.id, [strokeOp(zone.id, objectId)])
    await waitFor(studentSocket, 'objects:changed')
    await send(board.id, [strokeOp(zone.id, objectId)]) // rejeu : duplicate
    // l'élève n'a que `read` : sa création est refusée
    await send(board.id, [strokeOp(zone.id)], tokens.student)
    await wait(150)

    expect(eventsOf(studentSocket, 'objects:changed')).toHaveLength(1)
  })

  test('après un retrait de droit, l\'élève ne reçoit plus la zone et est prévenu de se resynchroniser', async () => {
    const board = await createBoard()
    const zone = await createZone(board.id)
    const stays = await createZone(board.id)
    await grant(stays.id, 'user', student.userId, ['read'])
    const rule = await grant(zone.id, 'user', student.userId, ['read'])
    const studentSocket = await open(tokens.student)
    await join(studentSocket, board.id)

    await send(board.id, [strokeOp(zone.id)])
    await waitFor(studentSocket, 'objects:changed')

    const res = await api('delete', `/${board.id}/zones/${zone.id}/permissions/${rule.id}`, tokens.teacher)
    expect(res.status).toBe(200)
    const [refresh] = await waitFor(studentSocket, 'board:refresh')
    expect(refresh).toEqual({ boardId: board.id, reason: 'permissions' })

    await send(board.id, [strokeOp(zone.id)])
    await wait(150)
    expect(eventsOf(studentSocket, 'objects:changed')).toHaveLength(1)
  })

  test('plus aucun droit de lecture : l\'élève est sorti du tableau et ne reçoit plus rien', async () => {
    const board = await createBoard()
    const zone = await createZone(board.id)
    const rule = await grant(zone.id, 'user', student.userId, ['read'])
    const studentSocket = await open(tokens.student)
    await join(studentSocket, board.id)

    await api('delete', `/${board.id}/zones/${zone.id}/permissions/${rule.id}`, tokens.teacher)

    const [closed] = await waitFor(studentSocket, 'board:closed')
    expect(closed).toEqual({ boardId: board.id, reason: 'forbidden' })
    await send(board.id, [strokeOp(zone.id)])
    await wait(150)
    expect(eventsOf(studentSocket, 'objects:changed')).toHaveLength(0)
  })

  test('un droit accordé en cours de séance ouvre la zone à l\'élève déjà connecté', async () => {
    const board = await createBoard()
    const zone = await createZone(board.id)
    const other = await createZone(board.id)
    await grant(other.id, 'user', student.userId, ['read'])
    const studentSocket = await open(tokens.student)
    await join(studentSocket, board.id)

    const res = await api('put', `/${board.id}/zones/${zone.id}/permissions`, tokens.teacher, {
      subjectType: 'user',
      subjectId: student.userId,
      actions: ['read']
    })
    expect([200, 201]).toContain(res.status)
    await waitFor(studentSocket, 'board:refresh')

    await send(board.id, [strokeOp(zone.id)])
    await waitFor(studentSocket, 'objects:changed')
  })

  test('tableau masqué aux élèves : l\'élève connecté est sorti du tableau', async () => {
    const board = (await api('post', '', tokens.teacher, { title: 'Classe', classGroupId })).body.data
    await api('patch', `/${board.id}`, tokens.teacher, { visible: true })
    const studentSocket = await open(tokens.student)
    expect((await join(studentSocket, board.id)).ok).toBe(true)

    await api('patch', `/${board.id}`, tokens.teacher, { visible: false })

    const [closed] = await waitFor(studentSocket, 'board:closed')
    expect(closed).toEqual({ boardId: board.id, reason: 'forbidden' })
  })

  test('tableau supprimé : tout le monde est prévenu', async () => {
    const board = await createBoard()
    const teacherSocket = await open(tokens.teacher)
    await join(teacherSocket, board.id)
    await api('post', `/${board.id}/archive`, tokens.teacher)
    await waitFor(teacherSocket, 'board:refresh')

    await api('delete', `/${board.id}`, tokens.teacher)

    const [closed] = await waitFor(teacherSocket, 'board:closed')
    expect(closed).toEqual({ boardId: board.id, reason: 'deleted' })
  })
})

describe('présence et curseurs', () => {
  test('la liste des participants est diffusée à l\'arrivée et au départ, un seul par utilisateur', async () => {
    const board = await createBoard()
    const zone = await createZone(board.id)
    await grant(zone.id, 'user', student.userId, ['read'])
    const teacherSocket = await open(tokens.teacher)
    const first = await join(teacherSocket, board.id)
    expect(first.participants).toEqual([{ userId: teacher.userId, name: 'Prof' }])

    const studentSocket = await open(tokens.student)
    const studentTab = await open(tokens.student)
    await join(studentSocket, board.id)
    await join(studentTab, board.id)
    await wait(100)
    const latest = eventsOf(teacherSocket, 'presence:state').at(-1)
    expect(latest.participants.map((p) => p.name).sort()).toEqual(['Eleve', 'Prof'])

    studentSocket.close()
    studentTab.close()
    await wait(200)
    expect(eventsOf(teacherSocket, 'presence:state').at(-1).participants).toEqual([{ userId: teacher.userId, name: 'Prof' }])
  })

  test('le curseur est relayé aux autres participants, pas à l\'émetteur, et les valeurs invalides sont ignorées', async () => {
    const board = await createBoard()
    const zone = await createZone(board.id)
    await grant(zone.id, 'user', student.userId, ['read'])
    const teacherSocket = await open(tokens.teacher)
    const studentSocket = await open(tokens.student)
    await join(teacherSocket, board.id)
    await join(studentSocket, board.id)

    teacherSocket.emit('presence:update', { x: 12.5, y: -3 })
    teacherSocket.emit('presence:update', { x: 'a', y: 1 })
    teacherSocket.emit('presence:update', { x: 1e12, y: 1 })
    const [cursor] = await waitFor(studentSocket, 'presence:update')
    await wait(100)

    expect(cursor).toEqual({ userId: teacher.userId, x: 12.5, y: -3 })
    expect(eventsOf(studentSocket, 'presence:update')).toHaveLength(1)
    expect(eventsOf(teacherSocket, 'presence:update')).toHaveLength(0)
  })

  test('un client qui n\'a pas rejoint le tableau ne peut pas y envoyer de curseur', async () => {
    const board = await createBoard()
    const teacherSocket = await open(tokens.teacher)
    await join(teacherSocket, board.id)
    const outsider = await open(tokens.stranger)

    outsider.emit('presence:update', { x: 1, y: 1 })
    await wait(150)

    expect(eventsOf(teacherSocket, 'presence:update')).toHaveLength(0)
  })

  test('plus de 30 curseurs par seconde : l\'excédent est ignoré', async () => {
    const board = await createBoard()
    const zone = await createZone(board.id)
    await grant(zone.id, 'user', student.userId, ['read'])
    const teacherSocket = await open(tokens.teacher)
    const studentSocket = await open(tokens.student)
    await join(teacherSocket, board.id)
    await join(studentSocket, board.id)

    for (let i = 0; i < 80; i += 1) teacherSocket.emit('presence:update', { x: i, y: i })
    await wait(300)

    expect(eventsOf(studentSocket, 'presence:update').length).toBeLessThanOrEqual(30)
  })
})

describe('sélections et activité partagées', () => {
  const setupBoard = async () => {
    const board = await createBoard()
    const zone = await createZone(board.id)
    const hidden = await createZone(board.id)
    await grant(zone.id, 'user', student.userId, ['read'])
    const teacherSocket = await open(tokens.teacher)
    const studentSocket = await open(tokens.student)
    await join(teacherSocket, board.id)
    await join(studentSocket, board.id)
    return { board, zone, hidden, teacherSocket, studentSocket }
  }
  const stroke = async (boardId, zoneId) => {
    const objectId = uuid()
    await send(boardId, [strokeOp(zoneId, objectId)])
    return objectId
  }

  test('la sélection est vue des lecteurs de la zone, pas de l\'émetteur, et se vide quand elle est vide', async () => {
    const { board, zone, teacherSocket, studentSocket } = await setupBoard()
    const objectId = await stroke(board.id, zone.id)

    teacherSocket.emit('presence:selection', { objectIds: [objectId] })
    const [selected] = await waitFor(studentSocket, 'selection:update')
    expect(selected).toEqual({ boardId: board.id, userId: teacher.userId, zoneId: zone.id, objectIds: [objectId] })

    teacherSocket.emit('presence:selection', { objectIds: [] })
    const all = await waitFor(studentSocket, 'selection:update', 2)
    expect(all[1]).toEqual({ boardId: board.id, userId: teacher.userId, zoneId: zone.id, objectIds: [] })
    expect(eventsOf(teacherSocket, 'selection:update')).toHaveLength(0)
  })

  test('une sélection dans une zone que l\'élève ne peut pas lire ne lui est pas annoncée', async () => {
    const { board, hidden, teacherSocket, studentSocket } = await setupBoard()
    const secret = await stroke(board.id, hidden.id)

    teacherSocket.emit('presence:selection', { objectIds: [secret] })
    await wait(250)

    expect(eventsOf(studentSocket, 'selection:update')).toHaveLength(0)
  })

  test('un participant ne peut pas annoncer la sélection d\'objets d\'une zone qu\'il ne peut pas lire', async () => {
    const { board, hidden, teacherSocket, studentSocket } = await setupBoard()
    const secret = await stroke(board.id, hidden.id)
    // les rôles s'inversent : l'élève (sans droit sur `hidden`) tente de désigner un objet qu'il ne devrait pas connaître
    studentSocket.emit('presence:selection', { objectIds: [secret, 42, 'x'.repeat(200)] })
    await wait(250)

    expect(eventsOf(teacherSocket, 'selection:update')).toHaveLength(0)
  })

  test('la sélection disparaît chez les autres quand le participant part ou perd l\'accès à la zone', async () => {
    const { board, zone, teacherSocket, studentSocket } = await setupBoard()
    const objectId = await stroke(board.id, zone.id)
    studentSocket.emit('presence:selection', { objectIds: [objectId] })
    await waitFor(teacherSocket, 'selection:update')

    studentSocket.close()
    const all = await waitFor(teacherSocket, 'selection:update', 2)
    expect(all[1]).toEqual({ boardId: board.id, userId: student.userId, zoneId: zone.id, objectIds: [] })
  })

  test('droit de lecture retiré : sa sélection est retirée chez les lecteurs de la zone', async () => {
    const { board, zone, teacherSocket, studentSocket } = await setupBoard()
    const stays = await createZone(board.id)
    await grant(stays.id, 'user', student.userId, ['read'])
    const objectId = await stroke(board.id, zone.id)
    studentSocket.emit('presence:selection', { objectIds: [objectId] })
    await waitFor(teacherSocket, 'selection:update')
    const rule = await db.WhiteboardZonePermission.findOne({ where: { zoneId: zone.id, subjectId: student.userId } })

    await api('delete', `/${board.id}/zones/${zone.id}/permissions/${rule.id}`, tokens.teacher)

    const all = await waitFor(teacherSocket, 'selection:update', 2)
    expect(all[1].objectIds).toEqual([])
  })

  test('l\'activité (tracer, déplacer, gommer) est diffusée aux lecteurs de la zone puis effacée', async () => {
    const { board, zone, teacherSocket, studentSocket } = await setupBoard()
    const objectId = await stroke(board.id, zone.id)

    teacherSocket.emit('presence:activity', { kind: 'move', zoneId: zone.id, objectIds: [objectId] })
    const [started] = await waitFor(studentSocket, 'activity:update')
    expect(started).toEqual({ boardId: board.id, userId: teacher.userId, zoneId: zone.id, kind: 'move', objectIds: [objectId] })

    teacherSocket.emit('presence:activity', { kind: null })
    const all = await waitFor(studentSocket, 'activity:update', 2)
    expect(all[1]).toEqual({ boardId: board.id, userId: teacher.userId, zoneId: zone.id, kind: null, objectIds: [] })
  })

  test('activité : genre inconnu, zone interdite ou client hors tableau - ignorés', async () => {
    const { hidden, teacherSocket, studentSocket } = await setupBoard()
    const outsider = await open(tokens.stranger)

    teacherSocket.emit('presence:activity', { kind: 'hack', zoneId: hidden.id })
    studentSocket.emit('presence:activity', { kind: 'draw', zoneId: hidden.id })
    outsider.emit('presence:activity', { kind: 'draw', zoneId: hidden.id })
    teacherSocket.emit('presence:activity', { kind: 'draw' })
    await wait(250)

    expect(eventsOf(studentSocket, 'activity:update')).toHaveLength(0)
    expect(eventsOf(teacherSocket, 'activity:update')).toHaveLength(0)
  })

  test('changer de zone en cours d\'activité efface l\'ancienne zone', async () => {
    const { board, zone, teacherSocket } = await setupBoard()
    const other = await createZone(board.id)
    const watcher = await open(tokens.teacher)
    await join(watcher, board.id)

    teacherSocket.emit('presence:activity', { kind: 'draw', zoneId: zone.id })
    await waitFor(watcher, 'activity:update')
    teacherSocket.emit('presence:activity', { kind: 'draw', zoneId: other.id })

    const all = await waitFor(watcher, 'activity:update', 3)
    expect(all.map((entry) => [entry.zoneId, entry.kind])).toEqual([
      [zone.id, 'draw'],
      [zone.id, null],
      [other.id, 'draw']
    ])
  })
})
