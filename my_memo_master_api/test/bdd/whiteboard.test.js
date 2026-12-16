// Tests fonctionnels du module Whiteboard (WB 0.1) : base SQLite en mémoire, couches réelles (routes → services → modèles).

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
const request = require('supertest')
const jwt = require('jsonwebtoken')
const app = require('../../app')
const db = require('../../models')

const BASE = '/api/v1/whiteboards'
const uuid = () => crypto.randomUUID()

let teacher
let student
let stranger
let teacherToken
let studentToken
let strangerToken
let classGroupId
let mindMapId

const makeToken = (id) => jwt.sign({ id }, 'test-secret', { expiresIn: '1d' })
const as = (req, token) => req.set('Authorization', `Bearer ${token}`)
const get = (path, token = teacherToken) => as(request(app).get(`${BASE}${path}`), token)
const post = (path, body, token = teacherToken) => as(request(app).post(`${BASE}${path}`), token).send(body)
const patch = (path, body, token = teacherToken) => as(request(app).patch(`${BASE}${path}`), token).send(body)
const del = (path, token = teacherToken) => as(request(app).delete(`${BASE}${path}`), token)

const createBoard = async (title = 'Cours de physique', token = teacherToken) =>
  (await post('', { title }, token)).body.data
const defaultZone = (board) => board.zones.find((zone) => zone.isDefault)
const createZone = async (boardId, body = {}, token = teacherToken) =>
  post(`/${boardId}/zones`, { name: 'Exercice 1', x: 0, y: 0, width: 400, height: 300, ...body }, token)

const op = (kind, fields = {}) => ({ operationId: uuid(), kind, objectId: uuid(), ...fields })
const strokeOp = (zoneId, fields = {}) =>
  op('object.create', {
    zoneId,
    type: 'stroke',
    geometry: { x: 10, y: 20, width: 30, height: 10 },
    style: { color: '#1e293b', width: 3 },
    payload: { points: [0, 0, 10, 5, 30, 10] },
    ...fields
  })
const textOp = (zoneId, fields = {}) =>
  op('object.create', { zoneId, type: 'text', payload: { source: 'F = ma' }, ...fields })
const send = async (boardId, operations, token = teacherToken) => post(`/${boardId}/operations`, { operations }, token)
const grant = (zoneId, subjectType, subjectId, actions) =>
  db.WhiteboardZonePermission.create({ zoneId, subjectType, subjectId, actions })

beforeAll(async () => {
  await db.syncModels({ force: true })
  const role = await db.Role.create({ name: 'Utilisateur' })
  const makeUser = (email) =>
    db.User.create({ name: email, email, password: 'x', roleId: role.roleId, hasValidatedEmail: true, createdAt: new Date(), updatedAt: new Date() })
  teacher = await makeUser('prof@test.fr')
  student = await makeUser('eleve@test.fr')
  stranger = await makeUser('inconnu@test.fr')
  teacherToken = makeToken(teacher.userId)
  studentToken = makeToken(student.userId)
  strangerToken = makeToken(stranger.userId)

  const group = await db.ClassGroup.create({ name: 'Terminale', createdBy: teacher.userId })
  classGroupId = group.id
  await db.ClassGroupUsers.create({ classGroupId, userId: student.userId, role: 'student' })

  const subject = await db.Subject.create({ name: 'Physique' })
  const map = await db.Diagramme.create({ mmName: 'Newton', mindMapJson: {}, userId: teacher.userId, subjectId: subject.subjectId })
  mindMapId = map.idMindMap
})

afterEach(async () => {
  await db.WhiteboardZonePermission.destroy({ where: {} })
  await db.WhiteboardObject.destroy({ where: {} })
  await db.WhiteboardZone.destroy({ where: {} })
  await db.Whiteboard.destroy({ where: {} })
})

describe('tableaux - création et bibliothèque', () => {
  test('POST / - crée le tableau avec sa zone par défaut illimitée', async () => {
    const res = await post('', { title: '  Cours de physique ', description: 'Chapitre 1', settings: { background: 'grid' } })

    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ title: 'Cours de physique', ownerId: teacher.userId, isOwner: true })
    expect(res.body.data.settings).toEqual({ background: 'grid' })
    expect(res.body.data.zones).toHaveLength(1)
    expect(res.body.data.zones[0]).toMatchObject({ isDefault: true, parentZoneId: null, x: null, width: null })
  })

  test('POST / - titre manquant, réglage inconnu, matière inexistante - 400', async () => {
    expect((await post('', {})).status).toBe(400)
    expect((await post('', { title: 'A', settings: { background: 'rose' } })).status).toBe(400)
    expect((await post('', { title: 'A', settings: { script: '1' } })).status).toBe(400)
    expect((await post('', { title: 'A', subjectId: 9999 })).status).toBe(400)
  })

  test('POST / - sans authentification - 401', async () => {
    expect((await request(app).post(BASE).send({ title: 'A' })).status).toBe(401)
  })

  test('GET / - ne liste que les tableaux de l\'utilisateur, filtrables', async () => {
    await createBoard('Maths')
    await createBoard('Physique')
    await createBoard('Secret de l\'étranger', strangerToken)

    const all = await get('')
    expect(all.body.data.map((b) => b.title).sort()).toEqual(['Maths', 'Physique'])
    expect((await get('?search=Phy')).body.data).toHaveLength(1)
    expect((await get('', strangerToken)).body.data).toHaveLength(1)
  })

  test('GET /:id - un autre utilisateur reçoit 404 (l\'existence n\'est pas révélée)', async () => {
    const board = await createBoard()

    expect((await get(`/${board.id}`)).status).toBe(200)
    expect((await get(`/${board.id}`, strangerToken)).status).toBe(404)
    expect((await get('/99999')).status).toBe(404)
    expect((await get('/abc')).status).toBe(400)
  })

  test('PATCH /:id - propriétaire : met à jour ; fusionne les réglages', async () => {
    const board = await createBoard()
    await patch(`/${board.id}`, { settings: { background: 'dark' } })

    const res = await patch(`/${board.id}`, { title: 'Nouveau titre', settings: { grid: true } })

    expect(res.status).toBe(200)
    expect(res.body.data.title).toBe('Nouveau titre')
    expect(res.body.data.settings).toEqual({ background: 'dark', grid: true })
  })

  test('PATCH /:id - un lecteur reçoit 403, un étranger 404', async () => {
    const board = await createBoard()
    await grant(defaultZone(board).id, 'user', student.userId, ['read'])

    expect((await patch(`/${board.id}`, { title: 'X' }, studentToken)).status).toBe(403)
    expect((await patch(`/${board.id}`, { title: 'X' }, strangerToken)).status).toBe(404)
  })
})

describe('tableaux - archivage, suppression, duplication', () => {
  test('archiver puis restaurer : l\'archive sort de la liste par défaut', async () => {
    const board = await createBoard()

    expect((await post(`/${board.id}/archive`, {})).body.data.archivedAt).not.toBeNull()
    expect((await get('')).body.data).toHaveLength(0)
    expect((await get('?archived=true')).body.data).toHaveLength(1)

    expect((await post(`/${board.id}/restore`, {})).body.data.archivedAt).toBeNull()
    expect((await get('')).body.data).toHaveLength(1)
  })

  test('DELETE /:id - refusé tant que le tableau n\'est pas archivé, puis supprime tout en cascade', async () => {
    const board = await createBoard()
    await send(board.id, [textOp(defaultZone(board).id)])

    const refused = await del(`/${board.id}`)
    expect(refused.status).toBe(400)
    expect(refused.body.code).toBe('not_archived')

    await post(`/${board.id}/archive`, {})
    expect((await del(`/${board.id}`)).status).toBe(200)
    expect(await db.Whiteboard.count()).toBe(0)
    expect(await db.WhiteboardZone.count()).toBe(0)
    expect(await db.WhiteboardObject.count()).toBe(0)
  })

  test('POST /:id/duplicate - copie zones imbriquées, objets et parentés avec de nouveaux identifiants, sans les partages', async () => {
    const board = await createBoard('Modèle')
    const zone = (await createZone(board.id)).body.data
    const child = (await createZone(board.id, { name: 'Sous-zone', parentZoneId: zone.id })).body.data
    const textId = uuid()
    await send(board.id, [
      textOp(zone.id, { objectId: textId }),
      strokeOp(zone.id, { parentObjectId: textId }),
      strokeOp(child.id)
    ])
    await grant(zone.id, 'user', student.userId, ['read'])

    const res = await post(`/${board.id}/duplicate`, {})

    expect(res.status).toBe(201)
    const copyId = res.body.data.id
    expect(copyId).not.toBe(board.id)
    expect(res.body.data.title).toBe('Copie de Modèle')
    const zones = await db.WhiteboardZone.findAll({ where: { whiteboardId: copyId } })
    expect(zones).toHaveLength(3)
    const copiedChild = zones.find((z) => z.name === 'Sous-zone')
    expect(zones.find((z) => z.id === copiedChild.parentZoneId).name).toBe('Exercice 1')
    expect(zones.some((z) => [zone.id, child.id].includes(z.id))).toBe(false)

    const objects = await db.WhiteboardObject.findAll({ where: { whiteboardId: copyId } })
    expect(objects).toHaveLength(3)
    const copiedText = objects.find((o) => o.type === 'text')
    expect(copiedText.id).not.toBe(textId)
    expect(objects.filter((o) => o.parentObjectId === copiedText.id)).toHaveLength(1)
    expect(await db.WhiteboardZonePermission.count({ where: { zoneId: zones.map((z) => z.id) } })).toBe(0)
  })

  test('POST /:id/duplicate - réservé au propriétaire', async () => {
    const board = await createBoard()
    await grant(defaultZone(board).id, 'user', student.userId, ['read'])

    expect((await post(`/${board.id}/duplicate`, {}, studentToken)).status).toBe(403)
  })
})

describe('zones', () => {
  test('POST /:id/zones - crée une zone avec position et taille', async () => {
    const board = await createBoard()

    const res = await createZone(board.id, { x: -200, y: 50, width: 640, height: 480 })

    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ name: 'Exercice 1', x: -200, y: 50, width: 640, height: 480, isDefault: false, parentZoneId: null })
  })

  test('POST /:id/zones - géométrie manquante ou invalide - 400', async () => {
    const board = await createBoard()

    expect((await post(`/${board.id}/zones`, { name: 'Sans taille' })).status).toBe(400)
    expect((await createZone(board.id, { width: 0 })).status).toBe(400)
    expect((await createZone(board.id, { width: -5 })).status).toBe(400)
    expect((await createZone(board.id, { x: 1e12 })).status).toBe(400)
  })

  test('POST /:id/zones - zones imbriquées, parent d\'un autre tableau refusé', async () => {
    const board = await createBoard()
    const other = await createBoard('Autre')
    const parent = (await createZone(board.id)).body.data

    const nested = await createZone(board.id, { name: 'Fille', parentZoneId: parent.id })
    expect(nested.status).toBe(201)
    expect(nested.body.data.parentZoneId).toBe(parent.id)
    expect((await createZone(other.id, { parentZoneId: parent.id })).status).toBe(400)
  })

  test('POST /:id/zones - profondeur limitée à 5 niveaux', async () => {
    const board = await createBoard()
    let parentZoneId = null
    for (let level = 0; level < 6; level += 1) {
      const res = await createZone(board.id, { name: `N${level}`, parentZoneId })
      expect(res.status).toBe(201)
      parentZoneId = res.body.data.id
    }

    expect((await createZone(board.id, { name: 'Trop profonde', parentZoneId })).status).toBe(400)
  })

  test('PATCH zone - déplacer, redimensionner, incrémente la version ; version périmée - 409', async () => {
    const board = await createBoard()
    const zone = (await createZone(board.id)).body.data

    const moved = await patch(`/${board.id}/zones/${zone.id}`, { x: 100, width: 900, baseVersion: 1 })
    expect(moved.status).toBe(200)
    expect(moved.body.data).toMatchObject({ x: 100, width: 900, version: 2 })

    const stale = await patch(`/${board.id}/zones/${zone.id}`, { x: 5, baseVersion: 1 })
    expect(stale.status).toBe(409)
    expect(stale.body.code).toBe('version_conflict')
  })

  test('PATCH zone - cycle (zone dans sa fille ou dans elle-même) - 400', async () => {
    const board = await createBoard()
    const parent = (await createZone(board.id, { name: 'Parent' })).body.data
    const child = (await createZone(board.id, { name: 'Enfant', parentZoneId: parent.id })).body.data

    expect((await patch(`/${board.id}/zones/${parent.id}`, { parentZoneId: child.id })).status).toBe(400)
    expect((await patch(`/${board.id}/zones/${parent.id}`, { parentZoneId: parent.id })).status).toBe(400)
    expect((await patch(`/${board.id}/zones/${child.id}`, { parentZoneId: null })).status).toBe(200)
  })

  test('zone par défaut - renommable, mais ni déplaçable ni supprimable', async () => {
    const board = await createBoard()
    const zone = defaultZone(board)

    expect((await patch(`/${board.id}/zones/${zone.id}`, { name: 'Tableau' })).status).toBe(200)
    expect((await patch(`/${board.id}/zones/${zone.id}`, { x: 10 })).status).toBe(400)
    expect((await patch(`/${board.id}/zones/${zone.id}`, { parentZoneId: null })).status).toBe(400)
    expect((await del(`/${board.id}/zones/${zone.id}`)).status).toBe(400)
  })

  test('DELETE zone - supprime ses zones filles et leurs objets', async () => {
    const board = await createBoard()
    const parent = (await createZone(board.id)).body.data
    const child = (await createZone(board.id, { parentZoneId: parent.id })).body.data
    await send(board.id, [strokeOp(parent.id), strokeOp(child.id), strokeOp(defaultZone(board).id)])

    expect((await del(`/${board.id}/zones/${parent.id}`)).status).toBe(200)

    expect(await db.WhiteboardZone.count({ where: { whiteboardId: board.id } })).toBe(1)
    expect(await db.WhiteboardObject.count({ where: { whiteboardId: board.id } })).toBe(1)
  })

  test('PATCH et DELETE zone - zone d\'un autre tableau - 404', async () => {
    const board = await createBoard()
    const other = await createBoard('Autre')
    const zone = (await createZone(other.id)).body.data

    expect((await patch(`/${board.id}/zones/${zone.id}`, { name: 'X' })).status).toBe(404)
    expect((await del(`/${board.id}/zones/${zone.id}`)).status).toBe(404)
  })

  test('création de zone par un non-propriétaire - 403 (lecteur) / 404 (étranger)', async () => {
    const board = await createBoard()
    await grant(defaultZone(board).id, 'user', student.userId, ['read', 'create'])

    expect((await createZone(board.id, {}, studentToken)).status).toBe(403)
    expect((await createZone(board.id, {}, strangerToken)).status).toBe(404)
  })

  test('tableau archivé - zones non modifiables (409)', async () => {
    const board = await createBoard()
    await post(`/${board.id}/archive`, {})

    expect((await createZone(board.id)).status).toBe(409)
  })
})

describe('objets - création et lecture', () => {
  test('crée un trait léger avec sa forme, sa couleur et sa géométrie', async () => {
    const board = await createBoard()
    const zone = defaultZone(board)
    const operation = strokeOp(zone.id)

    const res = await send(board.id, [operation])

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual([
      { operationId: operation.operationId, status: 'applied', objectId: operation.objectId, objectVersion: 1 }
    ])
    const list = await get(`/${board.id}/objects`)
    expect(list.body.data).toHaveLength(1)
    expect(list.body.data[0]).toMatchObject({
      id: operation.objectId,
      zoneId: zone.id,
      type: 'stroke',
      x: 10,
      y: 20,
      version: 1,
      createdBy: teacher.userId,
      style: { color: '#1e293b', width: 3 },
      payload: { points: [0, 0, 10, 5, 30, 10] }
    })
  })

  test('l\'auteur est l\'utilisateur authentifié, jamais une valeur du corps', async () => {
    const board = await createBoard()
    const res = await send(board.id, [textOp(defaultZone(board).id, { createdBy: stranger.userId })])

    expect(res.body.data[0].status).toBe('applied')
    expect((await db.WhiteboardObject.findAll())[0].createdBy).toBe(teacher.userId)
  })

  test('crée texte, forme, note et carte mentale (la sienne)', async () => {
    const board = await createBoard()
    const zoneId = defaultZone(board).id

    const res = await send(board.id, [
      textOp(zoneId),
      op('object.create', { zoneId, type: 'shape', payload: { kind: 'ellipse' } }),
      op('object.create', { zoneId, type: 'sticky', payload: { text: 'À réviser' } }),
      op('object.create', { zoneId, type: 'mindmap', payload: { idMindMap: mindMapId } })
    ])

    expect(res.body.data.map((r) => r.status)).toEqual(['applied', 'applied', 'applied', 'applied'])
  })

  test('une carte mentale d\'un autre utilisateur ne peut pas être insérée (403)', async () => {
    const board = await createBoard('À l\'étranger', strangerToken)

    const res = await send(
      board.id,
      [op('object.create', { zoneId: defaultZone(board).id, type: 'mindmap', payload: { idMindMap: mindMapId } })],
      strangerToken
    )

    expect(res.body.data[0]).toMatchObject({ status: 'rejected', code: 'forbidden' })
  })

  test('rejeu d\'une création - succès idempotent, aucun doublon', async () => {
    const board = await createBoard()
    const operation = strokeOp(defaultZone(board).id)

    await send(board.id, [operation])
    const replay = await send(board.id, [{ ...operation, operationId: uuid() }])

    expect(replay.body.data[0]).toMatchObject({ status: 'applied', duplicate: true, objectVersion: 1 })
    expect(await db.WhiteboardObject.count()).toBe(1)
  })

  test('identifiant d\'objet déjà pris par un autre tableau ou un autre auteur - conflit', async () => {
    const board = await createBoard()
    const other = await createBoard('Autre', strangerToken)
    const operation = strokeOp(defaultZone(board).id)
    await send(board.id, [operation])

    const res = await send(other.id, [{ ...operation, zoneId: defaultZone(other).id }], strangerToken)

    expect(res.body.data[0]).toMatchObject({ status: 'rejected', code: 'conflict' })
  })

  test('contenu invalide - rejeté avec le code invalid, les autres opérations passent', async () => {
    const board = await createBoard()
    const zoneId = defaultZone(board).id

    const res = await send(board.id, [
      strokeOp(zoneId, { payload: { points: [0, 0, 5] } }),
      strokeOp(zoneId, { style: { onclick: 'x' } }),
      strokeOp(zoneId, { geometry: { x: NaN } }),
      op('object.create', { zoneId, type: 'video', payload: {} }),
      textOp(zoneId)
    ])

    expect(res.body.data.map((r) => r.status)).toEqual(['rejected', 'rejected', 'rejected', 'rejected', 'applied'])
    expect(res.body.data.slice(0, 4).every((r) => r.code === 'invalid')).toBe(true)
    expect(await db.WhiteboardObject.count()).toBe(1)
  })

  test('zone inconnue ou d\'un autre tableau - rejet zone_not_found', async () => {
    const board = await createBoard()
    const other = await createBoard('Autre')

    const res = await send(board.id, [strokeOp(uuid()), strokeOp(defaultZone(other).id)])

    expect(res.body.data.map((r) => r.code)).toEqual(['zone_not_found', 'zone_not_found'])
  })

  test('GET /:id/objects?zoneId - filtre par zone', async () => {
    const board = await createBoard()
    const zone = (await createZone(board.id)).body.data
    await send(board.id, [strokeOp(zone.id), strokeOp(defaultZone(board).id)])

    expect((await get(`/${board.id}/objects`)).body.data).toHaveLength(2)
    expect((await get(`/${board.id}/objects?zoneId=${zone.id}`)).body.data).toHaveLength(1)
    expect((await get(`/${board.id}/objects?zoneId=pas-un-uuid`)).status).toBe(400)
  })
})

describe('objets - un trait lié à l\'objet qui le contient', () => {
  test('un trait rattaché à un texte de la même zone est accepté', async () => {
    const board = await createBoard()
    const zoneId = defaultZone(board).id
    const textId = uuid()

    const res = await send(board.id, [textOp(zoneId, { objectId: textId }), strokeOp(zoneId, { parentObjectId: textId })])

    expect(res.body.data.map((r) => r.status)).toEqual(['applied', 'applied'])
    expect((await db.WhiteboardObject.findOne({ where: { type: 'stroke' } })).parentObjectId).toBe(textId)
  })

  test('parent inexistant, d\'une autre zone, ou ne pouvant pas contenir - rejeté', async () => {
    const board = await createBoard()
    const zone = (await createZone(board.id)).body.data
    const defaultId = defaultZone(board).id
    const textId = uuid()
    const strokeId = uuid()
    await send(board.id, [textOp(defaultId, { objectId: textId }), strokeOp(defaultId, { objectId: strokeId })])

    const res = await send(board.id, [
      strokeOp(defaultId, { parentObjectId: uuid() }),
      strokeOp(zone.id, { parentObjectId: textId }),
      strokeOp(defaultId, { parentObjectId: strokeId }),
      textOp(defaultId, { parentObjectId: textId })
    ])

    expect(res.body.data.map((r) => r.code)).toEqual(['parent_not_found', 'invalid', 'invalid', 'invalid'])
  })

  test('supprimer l\'objet supprime les traits qu\'il contient', async () => {
    const board = await createBoard()
    const zoneId = defaultZone(board).id
    const textId = uuid()
    await send(board.id, [textOp(zoneId, { objectId: textId }), strokeOp(zoneId, { parentObjectId: textId }), strokeOp(zoneId)])

    const res = await send(board.id, [op('object.delete', { objectId: textId })])

    expect(res.body.data[0].status).toBe('applied')
    expect(await db.WhiteboardObject.count()).toBe(1)
  })
})

describe('objets - modification, déplacement, suppression', () => {
  const setup = async () => {
    const board = await createBoard()
    const zoneId = defaultZone(board).id
    const objectId = uuid()
    await send(board.id, [textOp(zoneId, { objectId })])
    return { board, zoneId, objectId }
  }

  test('object.update - modifie le contenu et incrémente la version', async () => {
    const { board, objectId } = await setup()

    const res = await send(board.id, [
      op('object.update', { objectId, baseVersion: 1, changes: { payload: { source: 'E = mc^2' } } })
    ])

    expect(res.body.data[0]).toMatchObject({ status: 'applied', objectVersion: 2 })
    expect((await db.WhiteboardObject.findByPk(objectId)).payload).toEqual({ source: 'E = mc^2' })
  })

  test('object.transform - déplace sans toucher au contenu', async () => {
    const { board, objectId } = await setup()

    const res = await send(board.id, [op('object.transform', { objectId, baseVersion: 1, changes: { x: -280, y: 190, rotation: 15 } })])

    expect(res.body.data[0]).toMatchObject({ status: 'applied', objectVersion: 2 })
    expect(await db.WhiteboardObject.findByPk(objectId)).toMatchObject({ x: -280, y: 190, rotation: 15, payload: { source: 'F = ma' } })
  })

  test('update ne peut pas déplacer, transform ne peut pas changer le contenu', async () => {
    const { board, objectId } = await setup()

    const res = await send(board.id, [
      op('object.update', { objectId, baseVersion: 1, changes: { x: 5 } }),
      op('object.transform', { objectId, baseVersion: 1, changes: { payload: { source: 'x' } } }),
      op('object.update', { objectId, baseVersion: 1, changes: { zoneId: uuid() } })
    ])

    expect(res.body.data.map((r) => r.code)).toEqual(['invalid', 'invalid', 'invalid'])
    expect((await db.WhiteboardObject.findByPk(objectId)).version).toBe(1)
  })

  test('baseVersion périmée - conflit explicite avec l\'état courant, pas d\'écrasement silencieux', async () => {
    const { board, objectId } = await setup()
    await send(board.id, [op('object.transform', { objectId, baseVersion: 1, changes: { x: 50 } })])

    const res = await send(board.id, [op('object.transform', { objectId, baseVersion: 1, changes: { x: 99 } })])

    expect(res.body.data[0]).toMatchObject({ status: 'rejected', code: 'version_conflict' })
    expect(res.body.data[0].currentObject).toMatchObject({ id: objectId, version: 2, x: 50 })
    expect((await db.WhiteboardObject.findByPk(objectId)).x).toBe(50)
  })

  test('deux modifications avec la même baseVersion dans un lot - la première gagne, la seconde est en conflit', async () => {
    const { board, objectId } = await setup()

    const res = await send(board.id, [
      op('object.transform', { objectId, baseVersion: 1, changes: { x: 1 } }),
      op('object.transform', { objectId, baseVersion: 1, changes: { x: 2 } })
    ])

    expect(res.body.data.map((r) => r.status)).toEqual(['applied', 'rejected'])
    expect((await db.WhiteboardObject.findByPk(objectId)).x).toBe(1)
  })

  test('baseVersion absente sur update / transform - rejeté', async () => {
    const { board, objectId } = await setup()

    const res = await send(board.id, [op('object.transform', { objectId, changes: { x: 1 } })])

    expect(res.body.data[0]).toMatchObject({ status: 'rejected', code: 'invalid' })
  })

  test('objet inexistant - not_found ; suppression rejouée - succès idempotent', async () => {
    const { board, objectId } = await setup()

    const res = await send(board.id, [
      op('object.update', { baseVersion: 1, changes: { style: { color: '#ffffff' } } }),
      op('object.delete', { objectId }),
      op('object.delete', { objectId })
    ])

    expect(res.body.data[0]).toMatchObject({ status: 'rejected', code: 'not_found' })
    expect(res.body.data[1].status).toBe('applied')
    expect(res.body.data[2]).toMatchObject({ status: 'applied', duplicate: true })
  })

  test('un objet d\'un autre tableau n\'est pas atteignable', async () => {
    const { objectId } = await setup()
    const other = await createBoard('Autre')

    const res = await send(other.id, [op('object.transform', { objectId, baseVersion: 1, changes: { x: 1 } })])

    expect(res.body.data[0]).toMatchObject({ status: 'rejected', code: 'not_found' })
  })

  test('un objet reste dans sa zone : le déplacement de zone est impossible, la copie est possible', async () => {
    const board = await createBoard()
    const zone = (await createZone(board.id)).body.data
    const objectId = uuid()
    await send(board.id, [textOp(defaultZone(board).id, { objectId })])

    const move = await send(board.id, [op('object.transform', { objectId, baseVersion: 1, changes: { zoneId: zone.id } })])
    const paste = await send(board.id, [textOp(zone.id)])

    expect(move.body.data[0]).toMatchObject({ status: 'rejected', code: 'invalid' })
    expect(paste.body.data[0].status).toBe('applied')
    expect((await db.WhiteboardObject.findByPk(objectId)).zoneId).toBe(defaultZone(board).id)
  })

  test('tableau archivé - lot refusé (409)', async () => {
    const { board, zoneId } = await setup()
    await post(`/${board.id}/archive`, {})

    expect((await send(board.id, [textOp(zoneId)])).status).toBe(409)
  })

  test('lot vide, trop grand, ou mal formé - 400', async () => {
    const board = await createBoard()
    const zoneId = defaultZone(board).id

    expect((await send(board.id, [])).status).toBe(400)
    expect((await send(board.id, Array.from({ length: 201 }, () => textOp(zoneId)))).status).toBe(400)
    expect((await send(board.id, [{ kind: 'object.create' }])).status).toBe(400)
    expect((await send(board.id, [op('object.explode')])).status).toBe(400)
  })
})

describe('droits par zone', () => {
  test('lecture seule : voit le contenu, ne peut ni créer, ni modifier, ni déplacer, ni supprimer', async () => {
    const board = await createBoard()
    const zoneId = defaultZone(board).id
    const objectId = uuid()
    await send(board.id, [textOp(zoneId, { objectId })])
    await grant(zoneId, 'user', student.userId, ['read'])

    expect((await get(`/${board.id}/objects`, studentToken)).body.data).toHaveLength(1)
    const res = await send(
      board.id,
      [
        textOp(zoneId),
        op('object.update', { objectId, baseVersion: 1, changes: { payload: { source: 'piraté' } } }),
        op('object.transform', { objectId, baseVersion: 1, changes: { x: 5 } }),
        op('object.delete', { objectId })
      ],
      studentToken
    )

    expect(res.body.data.map((r) => r.code)).toEqual(['forbidden', 'forbidden', 'forbidden', 'forbidden'])
    expect((await db.WhiteboardObject.findByPk(objectId)).payload).toEqual({ source: 'F = ma' })
  })

  test('édition du contenu sans déplacement ni suppression (énoncé modifiable, mais fixe)', async () => {
    const board = await createBoard()
    const zoneId = defaultZone(board).id
    const objectId = uuid()
    await send(board.id, [textOp(zoneId, { objectId })])
    await grant(zoneId, 'user', student.userId, ['read', 'edit_content'])

    const res = await send(
      board.id,
      [
        op('object.update', { objectId, baseVersion: 1, changes: { payload: { source: 'Réponse' } } }),
        op('object.transform', { objectId, baseVersion: 2, changes: { x: 5 } }),
        op('object.delete', { objectId })
      ],
      studentToken
    )

    expect(res.body.data.map((r) => r.status)).toEqual(['applied', 'rejected', 'rejected'])
  })

  test('droit de créer : l\'auteur modifie, déplace et efface ses propres objets, pas ceux des autres', async () => {
    const board = await createBoard()
    const zoneId = defaultZone(board).id
    const teacherObject = uuid()
    const ownStroke = uuid()
    const ownText = uuid()
    await send(board.id, [textOp(zoneId, { objectId: teacherObject })])
    await grant(zoneId, 'user', student.userId, ['read', 'create'])
    await send(board.id, [strokeOp(zoneId, { objectId: ownStroke }), textOp(zoneId, { objectId: ownText })], studentToken)

    const res = await send(
      board.id,
      [
        op('object.transform', { objectId: ownStroke, baseVersion: 1, changes: { x: 50 } }),
        op('object.update', { objectId: ownText, baseVersion: 1, changes: { payload: { source: 'Corrigé' } } }),
        op('object.delete', { objectId: ownStroke }),
        op('object.transform', { objectId: teacherObject, baseVersion: 1, changes: { x: 50 } }),
        op('object.delete', { objectId: teacherObject })
      ],
      studentToken
    )

    expect(res.body.data.map((r) => r.status)).toEqual(['applied', 'applied', 'applied', 'rejected', 'rejected'])
    expect(await db.WhiteboardObject.findByPk(ownStroke)).toBeNull()
    expect(await db.WhiteboardObject.findByPk(teacherObject)).not.toBeNull()
  })

  test('droit de créer retiré : l\'auteur ne peut plus effacer ce qu\'il avait tracé', async () => {
    const board = await createBoard()
    const zoneId = defaultZone(board).id
    const ownStroke = uuid()
    const rule = await grant(zoneId, 'user', student.userId, ['read', 'create'])
    await send(board.id, [strokeOp(zoneId, { objectId: ownStroke })], studentToken)
    await rule.update({ actions: ['read'] })

    const res = await send(board.id, [op('object.delete', { objectId: ownStroke })], studentToken)

    expect(res.body.data[0].code).toBe('forbidden')
    expect(await db.WhiteboardObject.findByPk(ownStroke)).not.toBeNull()
  })

  test('une action sans `read` est inopérante (read requis pour toute action)', async () => {
    const board = await createBoard()
    const zone = defaultZone(board)
    await grant(zone.id, 'user', student.userId, ['create'])

    expect((await get(`/${board.id}`, studentToken)).status).toBe(404)
    expect((await send(board.id, [textOp(zone.id)], studentToken)).status).toBe(404)
  })

  test('droits donnés à un groupe classe - appliqués à ses membres seulement', async () => {
    const board = await createBoard()
    const zoneId = defaultZone(board).id
    await grant(zoneId, 'classGroup', classGroupId, ['read', 'create'])

    expect((await send(board.id, [strokeOp(zoneId)], studentToken)).body.data[0].status).toBe('applied')
    expect((await get(`/${board.id}`, strangerToken)).status).toBe(404)
  })

  test('une zone sans règle hérite de sa zone parente ; une règle propre prime sur le parent', async () => {
    const board = await createBoard()
    const parent = (await createZone(board.id, { name: 'Parent' })).body.data
    const child = (await createZone(board.id, { name: 'Fille', parentZoneId: parent.id })).body.data
    const grandChild = (await createZone(board.id, { name: 'Petite-fille', parentZoneId: child.id })).body.data
    await grant(parent.id, 'user', student.userId, ['read', 'create'])
    await grant(grandChild.id, 'user', student.userId, ['read'])

    const res = await send(board.id, [strokeOp(parent.id), strokeOp(child.id), strokeOp(grandChild.id)], studentToken)

    expect(res.body.data.map((r) => r.status)).toEqual(['applied', 'applied', 'rejected'])
  })

  test('zones et objets non lisibles ne sont jamais renvoyés (ni zones, ni objets, ni listes)', async () => {
    const board = await createBoard()
    const open = (await createZone(board.id, { name: 'Ouverte' })).body.data
    const hidden = (await createZone(board.id, { name: 'Correction' })).body.data
    await send(board.id, [strokeOp(open.id), strokeOp(hidden.id), strokeOp(defaultZone(board).id)])
    await grant(open.id, 'user', student.userId, ['read'])

    const detail = await get(`/${board.id}`, studentToken)
    const zones = await get(`/${board.id}/zones`, studentToken)
    const objects = await get(`/${board.id}/objects`, studentToken)
    const forced = await get(`/${board.id}/objects?zoneId=${hidden.id}`, studentToken)

    expect(detail.body.data.zones.map((z) => z.name)).toEqual(['Ouverte'])
    expect(zones.body.data.map((z) => z.name)).toEqual(['Ouverte'])
    expect(objects.body.data).toHaveLength(1)
    expect(forced.body.data).toEqual([])
    expect(detail.body.data.isOwner).toBe(false)
  })

  test('GET / - un tableau partagé en lecture apparaît dans la liste de son destinataire', async () => {
    const board = await createBoard('Partagé')
    await createBoard('Privé')
    await grant(defaultZone(board).id, 'classGroup', classGroupId, ['read'])

    const list = await get('', studentToken)

    expect(list.body.data.map((b) => b.title)).toEqual(['Partagé'])
    expect(list.body.data[0].isOwner).toBe(false)
  })
})

describe('droits par zone - octroi par le propriétaire (WB 0.3)', () => {
  const perms = (boardId, zoneId) => `/${boardId}/zones/${zoneId}/permissions`
  const put = (path, body, token = teacherToken) => as(request(app).put(`${BASE}${path}`), token).send(body)

  it('accorde des droits à une classe, qui peut alors lire et dessiner', async () => {
    const board = await createBoard('Partage classe')
    const zone = (await createZone(board.id)).body.data

    const res = await put(perms(board.id, zone.id), { subjectType: 'classGroup', subjectId: classGroupId, actions: ['create', 'read'] })
    expect(res.status).toBe(201)
    expect(res.body.data.actions).toEqual(['read', 'create'])

    expect((await get(`/${board.id}`, studentToken)).status).toBe(200)
    const write = await send(board.id, [strokeOp(zone.id)], studentToken)
    expect(write.body.data[0].status).toBe('applied')
  })

  it('remplace la règle existante (200) sans en créer une seconde', async () => {
    const board = await createBoard()
    const zone = (await createZone(board.id)).body.data
    const body = { subjectType: 'user', subjectId: student.userId }
    await put(perms(board.id, zone.id), { ...body, actions: ['read'] })
    const res = await put(perms(board.id, zone.id), { ...body, actions: ['read', 'create'] })
    expect(res.status).toBe(200)
    const list = await get(perms(board.id, zone.id))
    expect(list.body.data).toHaveLength(1)
    expect(list.body.data[0].actions).toEqual(['read', 'create'])
  })

  it('refuse une liste sans « read », une action inconnue et un sujet inconnu', async () => {
    const board = await createBoard()
    const zone = (await createZone(board.id)).body.data
    const base = { subjectType: 'user', subjectId: student.userId }
    expect((await put(perms(board.id, zone.id), { ...base, actions: ['create'] })).status).toBe(400)
    expect((await put(perms(board.id, zone.id), { ...base, actions: ['read', 'fly'] })).status).toBe(400)
    expect((await put(perms(board.id, zone.id), { ...base, subjectId: 999999, actions: ['read'] })).status).toBe(404)
    expect((await put(perms(board.id, zone.id), { ...base, subjectId: teacher.userId, actions: ['read'] })).status).toBe(400)
    expect((await put(perms(board.id, zone.id), { subjectType: 'team', subjectId: 1, actions: ['read'] })).status).toBe(400)
  })

  it('refuse de partager avec la classe d\'un autre enseignant', async () => {
    const board = await createBoard()
    const zone = (await createZone(board.id)).body.data
    const res = await put(perms(board.id, zone.id), { subjectType: 'classGroup', subjectId: classGroupId, actions: ['read'] }, strangerToken)
    expect(res.status).toBe(404)
  })

  it('réserve la gestion des droits au propriétaire', async () => {
    const board = await createBoard()
    const zone = (await createZone(board.id)).body.data
    await put(perms(board.id, zone.id), { subjectType: 'user', subjectId: student.userId, actions: ['read', 'create', 'edit_content', 'transform', 'delete'] })
    const body = { subjectType: 'user', subjectId: stranger.userId, actions: ['read'] }
    expect((await put(perms(board.id, zone.id), body, studentToken)).status).toBe(403)
    expect((await get(perms(board.id, zone.id), studentToken)).status).toBe(403)
    expect((await put(perms(board.id, zone.id), body, strangerToken)).status).toBe(404)
  })

  it('retire un droit : l\'élève perd l\'accès', async () => {
    const board = await createBoard()
    const zone = (await createZone(board.id)).body.data
    const granted = await put(perms(board.id, zone.id), { subjectType: 'user', subjectId: student.userId, actions: ['read'] })
    expect((await get(`/${board.id}`, studentToken)).status).toBe(200)

    const res = await del(`${perms(board.id, zone.id)}/${granted.body.data.id}`)
    expect(res.status).toBe(200)
    expect((await get(`/${board.id}`, studentToken)).status).toBe(404)
    expect((await del(`${perms(board.id, zone.id)}/${granted.body.data.id}`)).status).toBe(404)
  })

  it('404 pour une zone d\'un autre tableau et 409 sur un tableau archivé', async () => {
    const board = await createBoard()
    const other = await createBoard()
    const zone = (await createZone(board.id)).body.data
    const body = { subjectType: 'user', subjectId: student.userId, actions: ['read'] }
    expect((await put(perms(other.id, zone.id), body)).status).toBe(404)
    await post(`/${board.id}/archive`, {})
    expect((await put(perms(board.id, zone.id), body)).status).toBe(409)
  })
})

describe('objets - pagination facultative', () => {
  it('pagine dans un ordre stable et indique le total', async () => {
    const board = await createBoard('Pagination')
    const zoneId = defaultZone(board).id
    await send(board.id, [strokeOp(zoneId), strokeOp(zoneId), strokeOp(zoneId)])

    const all = await get(`/${board.id}/objects`)
    expect(all.body.data).toHaveLength(3)
    expect(all.body.pagination).toBeUndefined()

    const first = await get(`/${board.id}/objects?limit=2`)
    const second = await get(`/${board.id}/objects?limit=2&offset=2`)
    expect(first.body.pagination).toEqual({ limit: 2, offset: 0, total: 3 })
    expect(second.body.data).toHaveLength(1)
    expect([...first.body.data, ...second.body.data].map((o) => o.id)).toEqual(all.body.data.map((o) => o.id))
  })

  it('refuse une limite hors bornes', async () => {
    const board = await createBoard()
    expect((await get(`/${board.id}/objects?limit=0`)).status).toBe(400)
    expect((await get(`/${board.id}/objects?limit=5001`)).status).toBe(400)
    expect((await get(`/${board.id}/objects?offset=-1`)).status).toBe(400)
  })
})

describe('zones - actions de l\'utilisateur (myActions)', () => {
  it('renvoie à chacun ses actions effectives par zone', async () => {
    const board = await createBoard('Actions')
    const zoneId = defaultZone(board).id
    await grant(zoneId, 'user', student.userId, ['read', 'create'])

    const owner = await get(`/${board.id}`)
    expect(defaultZone(owner.body.data).myActions).toEqual(['read', 'create', 'edit_content', 'transform', 'delete'])
    const pupil = await get(`/${board.id}`, studentToken)
    expect(defaultZone(pupil.body.data).myActions).toEqual(['read', 'create'])
    const zones = await get(`/${board.id}/zones`, studentToken)
    expect(zones.body.data[0].myActions).toEqual(['read', 'create'])
  })
})

describe('tableaux de groupe classe - enseignants, élèves, visibilité', () => {
  let coTeacher
  let coTeacherToken
  let seconde

  beforeAll(async () => {
    const role = await db.Role.findOne()
    coTeacher = await db.User.create({
      name: 'co',
      email: 'co-prof@test.fr',
      password: 'x',
      roleId: role.roleId,
      hasValidatedEmail: true,
      createdAt: new Date(),
      updatedAt: new Date()
    })
    coTeacherToken = makeToken(coTeacher.userId)
    seconde = (await db.ClassGroup.create({ name: 'Seconde', createdBy: teacher.userId })).id
    await db.ClassGroupUsers.bulkCreate([
      { classGroupId: seconde, userId: teacher.userId, role: 'teacher' },
      { classGroupId: seconde, userId: coTeacher.userId, role: 'teacher' },
      { classGroupId: seconde, userId: student.userId, role: 'student' }
    ])
  })

  const createClassBoard = async (title = 'Cours de chimie', token = teacherToken) =>
    (await post('', { title, classGroupId: seconde }, token)).body.data
  const showBoard = (boardId, visible = true, token = teacherToken) => patch(`/${boardId}`, { visible }, token)

  test('POST / - enseignant du groupe : crée un tableau de classe, masqué par défaut', async () => {
    const res = await post('', { title: 'Chimie', classGroupId: seconde })

    expect(res.status).toBe(201)
    expect(res.body.data).toMatchObject({ classGroupId: seconde, visibleAt: null, isOwner: true, canManage: true })
    expect(res.body.data.zones).toHaveLength(1)
  })

  test('POST / - élève du groupe, non-membre, groupe inexistant - 403', async () => {
    expect((await post('', { title: 'A', classGroupId: seconde }, studentToken)).status).toBe(403)
    expect((await post('', { title: 'A', classGroupId: seconde }, strangerToken)).status).toBe(403)
    expect((await post('', { title: 'A', classGroupId: 99999 })).status).toBe(403)
    expect((await post('', { title: 'A', classGroupId: 'abc' })).status).toBe(400)
  })

  test('tableau masqué : introuvable et absent de la liste pour l\'élève, listé pour les enseignants', async () => {
    const board = await createClassBoard()

    expect((await get(`/${board.id}`, studentToken)).status).toBe(404)
    expect((await get(`?classGroupId=${seconde}`, studentToken)).body.data).toHaveLength(0)
    const forCoTeacher = await get(`?classGroupId=${seconde}`, coTeacherToken)
    expect(forCoTeacher.body.data).toHaveLength(1)
    expect(forCoTeacher.body.data[0]).toMatchObject({ isOwner: false, canManage: true, visibleAt: null })
  })

  test('tableau masqué : une règle de zone ne le révèle pas à l\'élève', async () => {
    const board = await createClassBoard()
    await grant(defaultZone(board).id, 'user', student.userId, ['read', 'create'])

    expect((await get(`/${board.id}`, studentToken)).status).toBe(404)
    expect((await get('', studentToken)).body.data).toHaveLength(0)
  })

  test('PATCH visible - un co-enseignant le rend visible : l\'élève le lit, sans pouvoir dessiner', async () => {
    const board = await createClassBoard()

    const shown = await showBoard(board.id, true, coTeacherToken)
    expect(shown.status).toBe(200)
    expect(shown.body.data.visibleAt).not.toBeNull()

    const pupil = await get(`/${board.id}`, studentToken)
    expect(pupil.status).toBe(200)
    expect(pupil.body.data).toMatchObject({ isOwner: false, canManage: false })
    expect(defaultZone(pupil.body.data).myActions).toEqual(['read'])
    expect((await get(`?classGroupId=${seconde}`, studentToken)).body.data).toHaveLength(1)
    const drawn = await send(board.id, [strokeOp(defaultZone(board).id)], studentToken)
    expect(drawn.body.data[0]).toMatchObject({ status: 'rejected', code: 'forbidden' })
  })

  test('PATCH visible - true deux fois garde la date ; false le masque de nouveau', async () => {
    const board = await createClassBoard()
    const first = (await showBoard(board.id)).body.data.visibleAt
    expect((await showBoard(board.id)).body.data.visibleAt).toBe(first)

    expect((await showBoard(board.id, false)).body.data.visibleAt).toBeNull()
    expect((await get(`/${board.id}`, studentToken)).status).toBe(404)
  })

  test('PATCH visible - élève 403 ; tableau personnel 400 ; valeur non booléenne 400', async () => {
    const board = await createClassBoard()
    await showBoard(board.id)
    const personal = await createBoard()

    expect((await showBoard(board.id, false, studentToken)).status).toBe(403)
    expect((await showBoard(personal.id)).status).toBe(400)
    expect((await patch(`/${board.id}`, { visible: 'oui' })).status).toBe(400)
  })

  test('co-enseignant : gère les zones, les droits, l\'archivage et dessine', async () => {
    const board = await createClassBoard()
    const zone = await createZone(board.id, {}, coTeacherToken)
    expect(zone.status).toBe(201)
    const granted = await as(request(app).put(`${BASE}/${board.id}/zones/${zone.body.data.id}/permissions`), coTeacherToken)
      .send({ subjectType: 'classGroup', subjectId: seconde, actions: ['read', 'create'] })
    expect(granted.status).toBe(201)
    expect((await send(board.id, [strokeOp(zone.body.data.id)], coTeacherToken)).body.data[0].status).toBe('applied')
    expect((await post(`/${board.id}/archive`, {}, coTeacherToken)).status).toBe(200)
  })

  test('règle de zone pour le groupe : l\'élève dessine dans la zone ouverte d\'un tableau visible', async () => {
    const board = await createClassBoard()
    await showBoard(board.id)
    const exercise = (await createZone(board.id)).body.data
    await grant(exercise.id, 'classGroup', seconde, ['read', 'create'])

    const res = await send(board.id, [strokeOp(exercise.id), strokeOp(defaultZone(board).id)], studentToken)
    expect(res.body.data.map((r) => r.status)).toEqual(['applied', 'rejected'])
  })

  test('règle sans read sur un tableau visible : le membre lit déjà, l\'action s\'applique', async () => {
    const board = await createClassBoard()
    await showBoard(board.id)
    await grant(defaultZone(board).id, 'classGroup', seconde, ['create'])

    expect((await send(board.id, [strokeOp(defaultZone(board).id)], studentToken)).body.data[0].status).toBe('applied')
  })

  test('GET / - liste personnelle sans les tableaux de classe ; non-membre du groupe 403', async () => {
    await createClassBoard('De classe')
    await createBoard('Perso')

    expect((await get('')).body.data.map((b) => b.title)).toEqual(['Perso'])
    expect((await get(`?classGroupId=${seconde}`, strangerToken)).status).toBe(403)
    expect((await get('?classGroupId=0')).status).toBe(400)
  })

  test('POST /:id/duplicate - la copie reste dans le groupe, masquée', async () => {
    const board = await createClassBoard()
    await showBoard(board.id)

    const copy = await post(`/${board.id}/duplicate`, {}, coTeacherToken)

    expect(copy.status).toBe(201)
    expect(copy.body.data).toMatchObject({ classGroupId: seconde, visibleAt: null, ownerId: coTeacher.userId })
  })

  test('enseignant retiré du groupe : perd la gestion des tableaux qu\'il n\'a pas créés', async () => {
    const board = await createClassBoard()
    await db.ClassGroupUsers.destroy({ where: { classGroupId: seconde, userId: coTeacher.userId } })
    try {
      expect((await get(`/${board.id}`, coTeacherToken)).status).toBe(404)
    } finally {
      await db.ClassGroupUsers.create({ classGroupId: seconde, userId: coTeacher.userId, role: 'teacher' })
    }
  })
})
