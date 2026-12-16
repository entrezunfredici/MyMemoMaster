import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ref } from 'vue'
import { useWhiteboardZones } from '@/composables/useWhiteboardZones'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { notif } from '@/helpers/notif'

vi.mock('@/helpers/whiteboardApi', () => ({
  whiteboardApi: { createZone: vi.fn(), updateZone: vi.fn(), removeZone: vi.fn(), listZones: vi.fn() },
}))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn() } }))

const RW = ['read', 'create', 'edit_content', 'transform', 'delete']
const main = { id: 'main', name: 'Zone principale', isDefault: true, parentZoneId: null, x: null, y: null, width: null, height: null, zIndex: 0, version: 1, myActions: RW }
const exo = { id: 'exo', name: 'Exo', isDefault: false, parentZoneId: null, x: 0, y: 0, width: 400, height: 300, zIndex: 1, version: 3, myActions: RW }
const q1 = { id: 'q1', name: 'Q1', isDefault: false, parentZoneId: 'exo', x: 10, y: 10, width: 100, height: 100, zIndex: 2, version: 1, myActions: RW }

const setup = () => {
  const state = {
    zones: ref([main, exo, q1].map((z) => ({ ...z }))),
    objects: ref([
      { id: 'o1', zoneId: 'main' },
      { id: 'o2', zoneId: 'exo' },
      { id: 'o3', zoneId: 'q1' },
    ]),
  }
  return { state, zones: useWhiteboardZones(5, state) }
}

beforeEach(() => vi.clearAllMocks())

describe('useWhiteboardZones', () => {
  it('createZone - nommée, placée dans la zone qui la contient, ajoutée avec tous les droits', async () => {
    const { state, zones } = setup()
    whiteboardApi.createZone.mockImplementation(async (boardId, body) => ({ status: 201, data: { data: { id: 'new', version: 1, isDefault: false, ...body } } }))

    const created = await zones.createZone({ x: 200, y: 150, width: 100, height: 100 })

    expect(whiteboardApi.createZone).toHaveBeenCalledWith(5, { name: 'Zone 3', x: 200, y: 150, width: 100, height: 100, parentZoneId: 'exo', zIndex: 3 })
    expect(created).toMatchObject({ id: 'new', myActions: RW })
    expect(state.zones.value.map((z) => z.id)).toEqual(['main', 'exo', 'q1', 'new'])
  })

  it('createZone - refus (profondeur, archivé…) : message de l\'API, rien d\'ajouté', async () => {
    const { state, zones } = setup()
    whiteboardApi.createZone.mockResolvedValue({ status: 400, data: { message: 'Trop de niveaux.' } })

    expect(await zones.createZone({ x: 0, y: 0, width: 50, height: 50 })).toBeNull()
    expect(notif.notify).toHaveBeenCalledWith('Trop de niveaux.', 'error')
    expect(state.zones.value).toHaveLength(3)
  })

  it('placeZone - envoie la version connue ; change de parente en sortant de sa zone', async () => {
    const { state, zones } = setup()
    whiteboardApi.updateZone.mockImplementation(async (boardId, zoneId, body) => ({ status: 200, data: { data: { ...q1, ...body, version: 2 } } }))

    expect(await zones.placeZone('q1', { x: 900, y: 900, width: 100, height: 100 })).toBe(true)

    expect(whiteboardApi.updateZone).toHaveBeenCalledWith(5, 'q1', { x: 900, y: 900, width: 100, height: 100, baseVersion: 1, parentZoneId: null })
    expect(state.zones.value.find((z) => z.id === 'q1')).toMatchObject({ x: 900, version: 2, myActions: RW })
  })

  it('placeZone - reste dans sa parente : parentZoneId non envoyé', async () => {
    const { zones } = setup()
    whiteboardApi.updateZone.mockResolvedValue({ status: 200, data: { data: { ...q1, x: 20 } } })

    await zones.placeZone('q1', { x: 20, y: 10, width: 100, height: 100 })

    expect(whiteboardApi.updateZone.mock.calls[0][2]).not.toHaveProperty('parentZoneId')
  })

  it('placeZone - refus : la zone revient à sa place ; conflit de version : zones rechargées', async () => {
    const { state, zones } = setup()
    whiteboardApi.updateZone.mockResolvedValueOnce({ status: 400, data: { message: 'Refusé.' } })
    await zones.placeZone('exo', { x: 50, y: 50, width: 400, height: 300 })
    expect(state.zones.value.find((z) => z.id === 'exo').x).toBe(0)

    whiteboardApi.updateZone.mockResolvedValueOnce({ status: 409, data: { message: 'La zone a été modifiée entre-temps.' } })
    whiteboardApi.listZones.mockResolvedValue({ status: 200, data: { data: [main] } })
    await zones.placeZone('exo', { x: 50, y: 50, width: 400, height: 300 })
    expect(whiteboardApi.listZones).toHaveBeenCalledWith(5)
    expect(state.zones.value).toEqual([main])
  })

  it('placeZone - la zone par défaut ne se déplace pas', async () => {
    const { zones } = setup()
    expect(await zones.placeZone('main', { x: 0, y: 0, width: 50, height: 50 })).toBe(false)
    expect(whiteboardApi.updateZone).not.toHaveBeenCalled()
  })

  it('renameZone - nom nettoyé ; vide ou inchangé : aucune requête', async () => {
    const { state, zones } = setup()
    whiteboardApi.updateZone.mockResolvedValue({ status: 200, data: { data: { ...exo, name: 'Exercice 1', version: 4 } } })

    expect(await zones.renameZone('exo', '  Exercice 1 ')).toBe(true)
    expect(whiteboardApi.updateZone).toHaveBeenCalledWith(5, 'exo', { name: 'Exercice 1', baseVersion: 3 })
    expect(state.zones.value.find((z) => z.id === 'exo').name).toBe('Exercice 1')

    expect(await zones.renameZone('exo', '   ')).toBe(false)
    expect(await zones.renameZone('exo', 'Exercice 1')).toBe(false)
    expect(whiteboardApi.updateZone).toHaveBeenCalledTimes(1)
  })

  it('removeZone - retire la zone, ses filles et leurs objets de l\'écran', async () => {
    const { state, zones } = setup()
    whiteboardApi.removeZone.mockResolvedValue({ status: 200, data: {} })

    expect(await zones.removeZone('exo')).toBe(true)

    expect(state.zones.value.map((z) => z.id)).toEqual(['main'])
    expect(state.objects.value.map((o) => o.id)).toEqual(['o1'])
  })

  it('removeZone - refus : rien ne disparaît', async () => {
    const { state, zones } = setup()
    whiteboardApi.removeZone.mockResolvedValue({ status: 403, data: { message: 'Accès refusé.' } })

    expect(await zones.removeZone('exo')).toBe(false)
    expect(state.zones.value).toHaveLength(3)
    expect(notif.notify).toHaveBeenCalledWith('Accès refusé.', 'error')
  })
})
