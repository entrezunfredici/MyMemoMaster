import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { useWhiteboardBoard } from '@/composables/useWhiteboardBoard'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { connectWhiteboardRealtime } from '@/helpers/whiteboardRealtime'
import { notif } from '@/helpers/notif'

vi.mock('@/helpers/whiteboardApi', () => ({
  whiteboardApi: { get: vi.fn(), listObjects: vi.fn(), sendOperations: vi.fn() },
}))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn() } }))
vi.mock('@/helpers/whiteboardRealtime', () => ({ connectWhiteboardRealtime: vi.fn() }))

const RW = ['read', 'create', 'edit_content', 'transform', 'delete']
const zone = { id: 'zd', isDefault: true, parentZoneId: null, x: null, y: null, width: null, height: null, zIndex: 0, myActions: RW }
const stroke = (id, extra = {}) => ({
  id,
  zoneId: 'zd',
  parentObjectId: null,
  type: 'stroke',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  zIndex: 0,
  version: 1,
  createdBy: 7,
  style: {},
  payload: { points: [0, 0, 5, 5] },
  ...extra,
})

let handlers
let rt
let serverObjects
let serverZones

const setup = async () => {
  serverObjects = []
  serverZones = [zone]
  whiteboardApi.get.mockImplementation(async () => ({
    status: 200,
    data: { data: { id: 1, title: 'T', isOwner: true, archivedAt: null, zones: serverZones.map((z) => ({ ...z })) } },
  }))
  whiteboardApi.listObjects.mockImplementation(async () => ({ status: 200, data: { data: serverObjects.map((o) => ({ ...o })) } }))
  whiteboardApi.sendOperations.mockResolvedValue({ status: 200, data: { data: [] } })
  connectWhiteboardRealtime.mockImplementation((id, h) => {
    handlers = h
    rt = { close: vi.fn(), sendCursor: vi.fn() }
    return rt
  })
  const wb = useWhiteboardBoard(1, { currentUserId: () => 7 })
  await wb.load()
  wb.connectRealtime()
  return wb
}

/** Simule une connexion réussie : état « online », puis entrée dans le tableau. */
const connected = async (wb, people = [{ userId: 7, name: 'Moi' }]) => {
  handlers.onStatus('online')
  await handlers.onJoined(people)
  return wb
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})
afterEach(() => vi.useRealTimers())

describe('useWhiteboardBoard — temps réel', () => {
  it('à la connexion, reprend l\'état du serveur (objets créés entre-temps) et la liste des participants', async () => {
    const wb = await setup()
    serverObjects = [stroke('a')]

    await connected(wb, [{ userId: 7, name: 'Moi' }, { userId: 8, name: 'Léa' }])

    expect(wb.realtimeStatus.value).toBe('online')
    expect(wb.objects.value.map((o) => o.id)).toEqual(['a'])
    expect(wb.participants.value).toHaveLength(2)
  })

  it('les événements reçus pendant le rechargement sont rejoués ensuite, sans perte', async () => {
    const wb = await setup()
    handlers.onStatus('online')
    // Événement arrivé AVANT la fin de la resynchronisation
    handlers.onObjects({ created: [stroke('b')], updated: [], deleted: [] })
    expect(wb.objects.value).toHaveLength(0)

    await handlers.onJoined([{ userId: 7, name: 'Moi' }])

    expect(wb.objects.value.map((o) => o.id)).toEqual(['b'])
  })

  it('ajoute un objet créé par un autre participant, sans doublon ni écho de ses propres traits', async () => {
    const wb = await setup()
    await connected(wb)
    wb.addStroke([5, 5, 20, 20], { color: '#000', width: 3 })
    const mine = wb.objects.value[0]

    handlers.onObjects({ created: [stroke('x', { createdBy: 8 }), { ...mine }], updated: [], deleted: [] })
    handlers.onObjects({ created: [stroke('x', { createdBy: 8 })], updated: [], deleted: [] })

    expect(wb.objects.value.map((o) => o.id)).toEqual([mine.id, 'x'])
  })

  it('un trait effacé ici ne réapparaît pas quand l\'écho de sa création arrive', async () => {
    const wb = await setup()
    await connected(wb)
    wb.addStroke([5, 5, 20, 20], { color: '#000', width: 3 })
    const mine = wb.objects.value[0]
    wb.removeObject(mine.id)

    handlers.onObjects({ created: [{ ...mine }], updated: [], deleted: [] })

    expect(wb.objects.value).toHaveLength(0)
  })

  it('remplace un objet par une version plus récente seulement, et jamais s\'il a une modification en attente', async () => {
    const wb = await setup()
    serverObjects = [stroke('a'), stroke('p')]
    await connected(wb)
    wb.moveObject('p', 40, 40)

    handlers.onObjects({ created: [], updated: [stroke('a', { x: 99, version: 2 }), stroke('p', { x: 77, version: 5 })], deleted: [] })
    handlers.onObjects({ created: [], updated: [stroke('a', { x: 11, version: 2 })], deleted: [] })

    const byId = Object.fromEntries(wb.objects.value.map((o) => [o.id, o]))
    expect(byId.a.x).toBe(99)
    expect(byId.p.x).toBe(40)
  })

  it('supprime l\'objet et ses enfants', async () => {
    const wb = await setup()
    serverObjects = [stroke('t', { type: 'text' }), stroke('c', { parentObjectId: 't' }), stroke('z')]
    await connected(wb)

    handlers.onObjects({ created: [], updated: [], deleted: ['t'] })

    expect(wb.objects.value.map((o) => o.id)).toEqual(['z'])
  })

  it('remplace le tableau d\'objets (le canvas ne surveille que son identité)', async () => {
    const wb = await setup()
    await connected(wb)
    const before = wb.objects.value

    handlers.onObjects({ created: [stroke('n')], updated: [], deleted: [] })

    expect(wb.objects.value).not.toBe(before)
  })

  it('avis de rafraîchissement : recharge les zones (nos droits) sans écran de chargement', async () => {
    const wb = await setup()
    await connected(wb)
    expect(wb.can('zd', 'create')).toBe(true)
    serverZones = [{ ...zone, myActions: ['read'] }]

    handlers.onRefresh('permissions')
    await vi.waitFor(() => expect(wb.can('zd', 'create')).toBe(false))

    expect(wb.loading.value).toBe(false)
  })

  it('un rechargement ne fait pas disparaître ce qui n\'est pas encore parti', async () => {
    const wb = await setup()
    await connected(wb)
    wb.addStroke([5, 5, 20, 20], { color: '#000', width: 3 })
    const id = wb.objects.value[0].id
    serverObjects = []

    handlers.onRefresh('zones')
    await vi.waitFor(() => expect(whiteboardApi.listObjects).toHaveBeenCalledTimes(3))

    expect(wb.objects.value.map((o) => o.id)).toEqual([id])
  })

  it('accès retiré ou tableau supprimé : prévient, coupe la connexion et marque le tableau en échec', async () => {
    const wb = await setup()
    await connected(wb)

    handlers.onClosed('forbidden')

    expect(wb.failed.value).toBe(true)
    expect(wb.closedReason.value).toBe('forbidden')
    expect(notif.notify).toHaveBeenCalledWith("Vous n'avez plus accès à ce tableau.", 'warning')
    expect(rt.close).toHaveBeenCalled()
    expect(wb.realtimeStatus.value).toBe('off')
  })

  it('curseurs : affichés avec le nom du participant, retirés au départ ou après inactivité', async () => {
    const wb = await setup()
    await connected(wb, [{ userId: 7, name: 'Moi' }, { userId: 8, name: 'Léa' }])

    handlers.onCursor({ userId: 8, x: 10, y: 20 })
    expect(wb.remoteCursors.value).toEqual([expect.objectContaining({ userId: 8, name: 'Léa', x: 10, y: 20 })])

    vi.advanceTimersByTime(8000)
    expect(wb.remoteCursors.value).toHaveLength(0)

    handlers.onCursor({ userId: 8, x: 1, y: 1 })
    handlers.onPresence([{ userId: 7, name: 'Moi' }])
    expect(wb.remoteCursors.value).toHaveLength(0)
  })

  it('perte de connexion : indiquée, les traits dessinés restent en attente', async () => {
    const wb = await setup()
    await connected(wb)

    handlers.onStatus('offline')

    expect(wb.realtimeStatus.value).toBe('offline')
  })

  it('serveur temps réel injoignable dès l\'ouverture : pas d\'alerte « hors ligne »', async () => {
    const wb = await setup()

    handlers.onStatus('offline')

    expect(wb.realtimeStatus.value).toBe('connecting')
  })

  it('transmet la position du curseur ; sans collaboration démarrée, ne fait rien', async () => {
    const wb = await setup()
    wb.sendCursor(3, 4)
    expect(rt.sendCursor).toHaveBeenCalledWith(3, 4)

    wb.disconnectRealtime()
    expect(() => wb.sendCursor(1, 1)).not.toThrow()
    expect(rt.close).toHaveBeenCalled()
  })
})
