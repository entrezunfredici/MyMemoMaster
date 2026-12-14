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

const setup = async (boardOverrides, objects = []) => {
  whiteboardApi.get.mockResolvedValue(boardPayload(boardOverrides))
  // copie à chaque appel : le serveur ne partage pas son tableau avec le client
  whiteboardApi.listObjects.mockImplementation(async () => ({ status: 200, data: { data: objects.map((o) => ({ ...o })) } }))
  const wb = useWhiteboardBoard(1)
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
})

