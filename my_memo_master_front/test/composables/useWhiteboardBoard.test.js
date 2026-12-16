import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useWhiteboardBoard } from '@/composables/useWhiteboardBoard'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { notif } from '@/helpers/notif'

vi.mock('@/helpers/whiteboardApi', () => ({
  whiteboardApi: { get: vi.fn(), listObjects: vi.fn(), sendOperations: vi.fn() },
}))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn() } }))

const RW = ['read', 'create', 'edit_content', 'transform', 'delete']
const defaultZone = { id: 'zd', isDefault: true, parentZoneId: null, x: null, y: null, width: null, height: null, zIndex: 0, myActions: RW }
const framed = { id: 'zf', isDefault: false, parentZoneId: null, name: 'Exo', x: 0, y: 0, width: 200, height: 100, zIndex: 1, myActions: ['read'] }

const boardPayload = (overrides = {}) => ({
  status: 200,
  data: { data: { id: 1, title: 'T', isOwner: true, archivedAt: null, zones: [defaultZone, framed], ...overrides } },
})

const setup = async (boardOverrides, objects = [], options = {}) => {
  whiteboardApi.get.mockResolvedValue(boardPayload(boardOverrides))
  // copie à chaque appel : le serveur ne partage pas son tableau avec le client
  whiteboardApi.listObjects.mockImplementation(async () => ({ status: 200, data: { data: objects.map((o) => ({ ...o })) } }))
  const wb = useWhiteboardBoard(1, options)
  await wb.load()
  return wb
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})
afterEach(() => vi.useRealTimers())

describe('useWhiteboardBoard', () => {
  it('charge le tableau, ses zones et ses objets', async () => {
    const wb = await setup({}, [{ id: 'o1', zoneId: 'zd', type: 'stroke' }])
    expect(wb.loading.value).toBe(false)
    expect(wb.zones.value).toHaveLength(2)
    expect(wb.objects.value).toHaveLength(1)
    expect(wb.isOwner.value).toBe(true)
  })

  it("signale un tableau inaccessible", async () => {
    whiteboardApi.get.mockResolvedValue({ status: 404, data: {} })
    const wb = useWhiteboardBoard(9)
    expect(await wb.load()).toBe(false)
    expect(wb.failed.value).toBe(true)
  })

  it('choisit la zone délimitée qui contient le point, sinon la zone par défaut', async () => {
    const wb = await setup()
    expect(wb.zoneAt(50, 50).id).toBe('zf')
    expect(wb.zoneAt(500, 500).id).toBe('zd')
  })

  it("refuse un trait dans une zone en lecture seule", async () => {
    const wb = await setup()
    expect(wb.addStroke([50, 50, 60, 60], { color: '#000000', width: 3 })).toBe(false)
    expect(wb.objects.value).toHaveLength(0)
  })

  it('ajoute un trait tout de suite et l\'envoie par lot après le délai', async () => {
    const wb = await setup()
    whiteboardApi.sendOperations.mockResolvedValue({
      status: 200,
      data: { data: [{ status: 'applied', objectVersion: 1 }, { status: 'applied', objectVersion: 1 }] },
    })
    expect(wb.addStroke([500, 500, 520, 530], { color: '#000000', width: 3 })).toBe(true)
    expect(wb.addStroke([600, 600, 620, 630], { color: '#000000', width: 3 })).toBe(true)
    expect(wb.objects.value).toHaveLength(2)
    expect(wb.pendingCount.value).toBe(2)

    await vi.advanceTimersByTimeAsync(500)

    expect(whiteboardApi.sendOperations).toHaveBeenCalledTimes(1)
    const [boardId, ops] = whiteboardApi.sendOperations.mock.calls[0]
    expect(boardId).toBe(1)
    expect(ops).toHaveLength(2)
    expect(ops[0]).toMatchObject({ kind: 'object.create', zoneId: 'zd', type: 'stroke' })
    expect(ops[0].operationId).toBeTruthy()
    expect(wb.pendingCount.value).toBe(0)
  })

  it("retire de l'écran un trait refusé par le serveur et prévient", async () => {
    const wb = await setup()
    whiteboardApi.sendOperations.mockResolvedValue({
      status: 200,
      data: { data: [{ status: 'rejected', code: 'forbidden', message: 'Droit insuffisant.' }] },
    })
    wb.addStroke([500, 500, 520, 530], { color: '#000000', width: 3 })
    await vi.advanceTimersByTimeAsync(500)

    expect(wb.objects.value).toHaveLength(0)
    expect(notif.notify).toHaveBeenCalledWith('Droit insuffisant.', 'error')
    expect(whiteboardApi.listObjects).toHaveBeenCalledTimes(2)
  })

  it("remet le lot en file quand l'envoi échoue", async () => {
    const wb = await setup()
    whiteboardApi.sendOperations.mockResolvedValueOnce(undefined)
    wb.addStroke([500, 500, 520, 530], { color: '#000000', width: 3 })
    await vi.advanceTimersByTimeAsync(500)
    expect(wb.pendingCount.value).toBe(1)

    whiteboardApi.sendOperations.mockResolvedValueOnce({ status: 200, data: { data: [{ status: 'applied', objectVersion: 1 }] } })
    await vi.advanceTimersByTimeAsync(4000)
    expect(wb.pendingCount.value).toBe(0)
    expect(wb.objects.value).toHaveLength(1)
  })

  it('efface un objet et envoie la suppression', async () => {
    const wb = await setup({}, [{ id: 'o1', zoneId: 'zd', type: 'stroke' }, { id: 'o2', zoneId: 'zd', parentObjectId: 'o1', type: 'stroke' }])
    whiteboardApi.sendOperations.mockResolvedValue({ status: 200, data: { data: [{ status: 'applied' }] } })
    expect(wb.removeObject('o1')).toBe(true)
    expect(wb.objects.value).toHaveLength(0)
    await wb.flushAll()
    expect(whiteboardApi.sendOperations.mock.calls[0][1][0]).toMatchObject({ kind: 'object.delete', objectId: 'o1' })
  })

  it('bloque toute écriture sur un tableau archivé', async () => {
    const wb = await setup({ archivedAt: '2026-12-01T00:00:00Z' })
    expect(wb.archived.value).toBe(true)
    expect(wb.canDrawAnywhere.value).toBe(false)
    expect(wb.addStroke([500, 500, 520, 530], { color: '#000000', width: 3 })).toBe(false)
  })

  describe('déplacer un élément', () => {
    const stroke = { id: 's1', zoneId: 'zd', type: 'stroke', x: 500, y: 500, width: 20, height: 0, zIndex: 0, version: 3, style: { width: 2 }, payload: { points: [0, 0, 20, 0] } }

    it('déplace tout de suite et envoie une transformation avec la version de base', async () => {
      const wb = await setup({}, [stroke])
      whiteboardApi.sendOperations.mockResolvedValue({ status: 200, data: { data: [{ status: 'applied', objectVersion: 4 }, { status: 'applied', objectVersion: 5 }] } })

      expect(wb.moveObject('s1', 540.04, 610)).toBe('moved')
      expect(wb.moveObject('s1', 560, 610)).toBe('moved')
      expect(wb.objects.value[0]).toMatchObject({ x: 560, y: 610 })
      await vi.advanceTimersByTimeAsync(500)

      const [, ops] = whiteboardApi.sendOperations.mock.calls[0]
      // Deux déplacements rapprochés : versions de base successives, pas de faux conflit
      expect(ops.map((op) => [op.kind, op.baseVersion, op.changes])).toEqual([
        ['object.transform', 3, { x: 540, y: 610 }],
        ['object.transform', 4, { x: 560, y: 610 }],
      ])
      expect(wb.objects.value[0].version).toBe(5)
    })

    it("refuse sans le droit de déplacer dans la zone", async () => {
      const wb = await setup({}, [{ ...stroke, zoneId: 'zf', x: 10, y: 10 }])
      expect(wb.moveObject('s1', 20, 20)).toBe('forbidden')
      expect(wb.objects.value[0].x).toBe(10)
      expect(wb.pendingCount.value).toBe(0)
    })

    it('refuse de faire sortir un élément de sa zone', async () => {
      const wb = await setup({}, [stroke])
      // La zone « Exo » (0, 0, 200 × 100) n'est pas la zone du trait
      expect(wb.moveObject('s1', 50, 50)).toBe('outside')
      expect(wb.objects.value[0].x).toBe(500)
      expect(wb.pendingCount.value).toBe(0)
    })

    it("laisse ramener un élément déjà hors de sa zone (zone déplacée sans son contenu)", async () => {
      const wb = await setup({}, [{ ...stroke, x: 50, y: 50 }])
      expect(wb.moveObject('s1', 60, 60)).toBe('moved')
    })
  })

  describe('gomme qui efface', () => {
    const line = { id: 'l1', zoneId: 'zd', type: 'stroke', x: 500, y: 500, width: 100, height: 0, zIndex: 4, version: 1, style: { color: '#ff0000', width: 2 }, payload: { points: [0, 0, 100, 0] } }

    it('coupe le trait en deux morceaux du même style et à la même place', async () => {
      const wb = await setup({}, [line])
      expect(wb.eraseAt(550, 500, 10)).toBe('erased')

      expect(wb.objects.value).toHaveLength(2)
      expect(wb.objects.value.map((o) => [o.x, o.width])).toEqual([[500, 39], [561, 39]])
      expect(wb.objects.value.every((o) => o.zoneId === 'zd' && o.zIndex === 4 && o.style.color === '#ff0000')).toBe(true)

      whiteboardApi.sendOperations.mockResolvedValue({ status: 200, data: { data: [{}, {}, {}].map(() => ({ status: 'applied', objectVersion: 1 })) } })
      await vi.advanceTimersByTimeAsync(500)
      const [, ops] = whiteboardApi.sendOperations.mock.calls[0]
      expect(ops.map((op) => op.kind)).toEqual(['object.delete', 'object.create', 'object.create'])
      expect(ops[0].objectId).toBe('l1')
    })

    it("ne fait rien hors d'un trait", async () => {
      const wb = await setup({}, [line])
      expect(wb.eraseAt(550, 560, 10)).toBe('none')
      expect(wb.objects.value[0].id).toBe('l1')
      expect(wb.pendingCount.value).toBe(0)
    })

    it('refuse dans une zone où l\'on ne peut pas supprimer', async () => {
      const wb = await setup({}, [{ ...line, zoneId: 'zf', x: 10, y: 10 }])
      expect(wb.eraseAt(60, 10, 10)).toBe('forbidden')
      expect(wb.objects.value).toHaveLength(1)
      expect(wb.pendingCount.value).toBe(0)
    })

    it("recoupe un morceau pas encore envoyé sans envoyer création puis suppression", async () => {
      const wb = await setup({}, [line])
      wb.eraseAt(550, 500, 10)
      // Le morceau de droite (561 → 600) est gommé à son tour avant l'envoi
      wb.eraseAt(600, 500, 15)
      whiteboardApi.sendOperations.mockImplementation(async (id, ops) => ({ status: 200, data: { data: ops.map(() => ({ status: 'applied', objectVersion: 1 })) } }))
      await vi.advanceTimersByTimeAsync(500)

      const [, ops] = whiteboardApi.sendOperations.mock.calls[0]
      expect(ops.map((op) => op.kind)).toEqual(['object.delete', 'object.create', 'object.create'])
      const created = ops.filter((op) => op.kind === 'object.create').map((op) => op.objectId)
      expect(created).toEqual(wb.objects.value.map((o) => o.id))
      expect(wb.objects.value.map((o) => [o.x, o.width])).toEqual([[500, 39], [561, 23]])
    })

    it("effacer un trait pas encore envoyé annule sa création", async () => {
      const wb = await setup()
      wb.addStroke([500, 500, 520, 530], { color: '#000000', width: 3 })
      expect(wb.removeObject(wb.objects.value[0].id)).toBe(true)
      expect(wb.pendingCount.value).toBe(0)
      await vi.advanceTimersByTimeAsync(500)
      expect(whiteboardApi.sendOperations).not.toHaveBeenCalled()
    })
  })

  describe('droit de créer : reprendre ses propres traits', () => {
    const drawOnly = { id: 'zd', isDefault: true, parentZoneId: null, x: null, y: null, width: null, height: null, zIndex: 0, myActions: ['read', 'create'] }
    const line = (id, createdBy, y = 500) => ({ id, zoneId: 'zd', type: 'stroke', x: 500, y, width: 100, height: 0, zIndex: 0, version: 1, createdBy, style: { width: 2 }, payload: { points: [0, 0, 100, 0] } })
    const setupMine = (objects) => setup({ zones: [drawOnly] }, objects, { currentUserId: () => 7 })

    it('canOnObject : ses objets oui, ceux des autres non, et pas sans le droit de créer', async () => {
      const wb = await setupMine([])
      expect(wb.canOnObject(line('a', 7), 'delete')).toBe(true)
      expect(wb.canOnObject(line('a', 7), 'transform')).toBe(true)
      expect(wb.canOnObject(line('b', 1), 'delete')).toBe(false)
      expect(wb.canOnObject({ ...line('c', 7), zoneId: 'inconnue' }, 'delete')).toBe(false)
    })

    it('efface, gomme et déplace ses traits ; refuse ceux des autres', async () => {
      const wb = await setupMine([line('prof', 1), line('moi', 7, 700), line('moi2', 7, 800)])
      expect(wb.removeObject('prof')).toBe(false)
      expect(wb.removeObject('moi')).toBe(true)
      expect(wb.moveObject('prof', 510, 500)).toBe('forbidden')
      expect(wb.moveObject('moi2', 510, 810)).toBe('moved')
      expect(wb.eraseAt(550, 500, 10)).toBe('forbidden')
      expect(wb.eraseAt(560, 810, 10)).toBe('erased')
      expect(wb.objects.value.filter((o) => o.id !== 'prof').every((o) => o.createdBy === 7)).toBe(true)
    })
  })
})
