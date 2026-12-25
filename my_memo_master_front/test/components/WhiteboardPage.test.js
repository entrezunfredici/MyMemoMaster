import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import WhiteboardPage from '@/pages/WhiteboardPage.vue'
import WhiteboardCanvasComponent from '@/components/whiteboard/WhiteboardCanvasComponent.vue'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { notif } from '@/helpers/notif'

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '1' } }) }))
// Le store d'authentification importe le routeur de l'application
vi.mock('@/router', () => ({ default: { push: vi.fn() } }))
vi.mock('@/helpers/whiteboardApi', () => ({
  whiteboardApi: { get: vi.fn(), listObjects: vi.fn(), sendOperations: vi.fn(), createZone: vi.fn(), updateZone: vi.fn(), removeZone: vi.fn(), listZones: vi.fn() },
}))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn() } }))
vi.mock('@/helpers/whiteboardRealtime', () => ({
  connectWhiteboardRealtime: vi.fn(() => ({ close: vi.fn(), sendCursor: vi.fn(), sendSelection: vi.fn(), sendActivity: vi.fn() })),
}))
vi.mock('@/components/whiteboard/WhiteboardClassRightsComponent.vue', () => ({
  default: { name: 'WhiteboardClassRightsComponent', props: ['boardId', 'classGroupId', 'zones', 'boardVisible', 'archived'], template: '<div data-testid="class-rights-stub" />' },
}))
// Konva a besoin d'un vrai canvas : le rendu est vérifié dans le navigateur, ici on contrôle ce que la page lui transmet
vi.mock('@/components/whiteboard/WhiteboardCanvasComponent.vue', () => ({
  default: {
    name: 'WhiteboardCanvasComponent',
    props: ['title', 'zones', 'objects', 'tool', 'color', 'width', 'readOnly', 'canEditZones', 'eraserMode', 'eraserRadius', 'canMove'],
    template: '<div data-testid="whiteboard-canvas" />',
    methods: { zoomBy() {}, resetView() {} },
  },
}))

const RouterLinkStub = { props: ['to'], template: '<a :href="to"><slot /></a>' }
const zone = (myActions) => ({ id: 'zd', isDefault: true, parentZoneId: null, x: null, y: null, width: null, height: null, zIndex: 0, name: 'Zone', myActions })

const ME = 7

const mountPage = async ({ status = 200, actions = ['read', 'create', 'delete'], archivedAt = null, objects = [], classGroupId = null, canManage = true, isOwner = true } = {}) => {
  whiteboardApi.get.mockResolvedValue({ status, data: { data: { id: 1, title: 'Physique', isOwner, canManage, archivedAt, classGroupId, zones: [zone(actions)] } } })
  whiteboardApi.listObjects.mockResolvedValue({ status: 200, data: { data: objects } })
  const pinia = createTestingPinia({ createSpy: vi.fn, initialState: { auth: { user: { userId: ME } } } })
  const wrapper = mount(WhiteboardPage, { global: { plugins: [pinia], stubs: { 'router-link': RouterLinkStub, LoaderComponent: true } } })
  await flushPromises()
  return wrapper
}

beforeEach(() => vi.clearAllMocks())

describe('WhiteboardPage', () => {
  it('affiche le tableau, la barre d\'outils et les traits existants', async () => {
    const stroke = { id: 's1', zoneId: 'zd', type: 'stroke', x: 10, y: 10, width: 40, height: 20, style: { color: '#ff0000', width: 4 }, payload: { points: [0, 0, 20, 10, 40, 20] } }
    const wrapper = await mountPage({ objects: [stroke] })
    expect(wrapper.find('[data-testid="whiteboard-name"]').text()).toBe('Physique')
    const canvas = wrapper.findComponent(WhiteboardCanvasComponent)
    expect(canvas.props('objects')).toHaveLength(1)
    expect(canvas.props('objects')[0].style.color).toBe('#ff0000')
    expect(canvas.props('readOnly')).toBe(false)
    expect(wrapper.find('[data-testid="tool-pen"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.find('[data-testid="whiteboard-save-state"]').text()).toBe('Enregistré')
  })

  it('indique un tableau introuvable', async () => {
    const wrapper = await mountPage({ status: 404 })
    expect(wrapper.find('[data-testid="whiteboard-missing"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="whiteboard-canvas"]').exists()).toBe(false)
  })

  it('passe en lecture seule sans droit de création : outils d\'écriture masqués, outil Naviguer choisi', async () => {
    const wrapper = await mountPage({ actions: ['read'] })
    expect(wrapper.find('[data-testid="whiteboard-readonly"]').exists()).toBe(true)
    for (const id of ['pen', 'eraser', 'select']) expect(wrapper.find(`[data-testid="tool-${id}"]`).exists()).toBe(false)
    expect(wrapper.find('[aria-label="Couleur du stylo"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Épaisseur du trait"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="eraser-modes"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="tool-pan"]').attributes('aria-pressed')).toBe('true')
    const canvas = wrapper.findComponent(WhiteboardCanvasComponent)
    expect(canvas.props('readOnly')).toBe(true)
    expect(canvas.props('tool')).toBe('pan')
  })

  it('avec le droit d\'écrire : stylo, gomme et sélection proposés', async () => {
    const wrapper = await mountPage({ actions: ['read', 'create'] })
    for (const id of ['pen', 'eraser', 'select']) expect(wrapper.find(`[data-testid="tool-${id}"]`).exists()).toBe(true)
    expect(wrapper.findComponent(WhiteboardCanvasComponent).props('tool')).toBe('pen')
  })

  it('signale un tableau archivé', async () => {
    const wrapper = await mountPage({ archivedAt: '2026-12-01T00:00:00Z' })
    expect(wrapper.find('[data-testid="whiteboard-archived"]').exists()).toBe(true)
  })

  it('lien de retour : « Mes tableaux » pour un tableau personnel, la page Classe pour un tableau de groupe', async () => {
    const personal = await mountPage()
    expect(personal.find('[data-testid="whiteboard-back"]').attributes('href')).toBe('/whiteboards')
    const ofClass = await mountPage({ classGroupId: 7 })
    expect(ofClass.find('[data-testid="whiteboard-back"]').attributes('href')).toBe('/classroom')
    expect(ofClass.find('[data-testid="whiteboard-back"]').text()).toBe('← Ma classe')
  })

  it('« Droits de la classe » : seulement pour un enseignant sur un tableau de groupe, ouvre l\'écran', async () => {
    expect((await mountPage()).find('[data-testid="whiteboard-class-rights-open"]').exists()).toBe(false)
    expect((await mountPage({ classGroupId: 7, canManage: false, isOwner: false })).find('[data-testid="whiteboard-class-rights-open"]').exists()).toBe(false)

    const wrapper = await mountPage({ classGroupId: 7 })
    expect(wrapper.find('[data-testid="class-rights-stub"]').exists()).toBe(false)
    await wrapper.find('[data-testid="whiteboard-class-rights-open"]').trigger('click')
    expect(wrapper.find('[data-testid="class-rights-stub"]').exists()).toBe(true)
  })

  it('gestionnaire : bouton Zones et outil Zones ; lecteur : ni l\'un ni l\'autre', async () => {
    const pupil = await mountPage({ canManage: false, isOwner: false, actions: ['read'] })
    expect(pupil.find('[data-testid="whiteboard-zones-open"]').exists()).toBe(false)
    expect(pupil.find('[data-testid="tool-zone"]').exists()).toBe(false)
    expect(pupil.findComponent(WhiteboardCanvasComponent).props('canEditZones')).toBe(false)

    const manager = await mountPage()
    expect(manager.find('[data-testid="whiteboard-zones-open"]').exists()).toBe(true)
    await manager.find('[data-testid="tool-zone"]').trigger('click')
    expect(manager.find('[data-testid="whiteboard-zone-hint"]').exists()).toBe(true)
    expect(manager.findComponent(WhiteboardCanvasComponent).props()).toMatchObject({ tool: 'zone', canEditZones: true })
  })

  it('tableau archivé : zones non modifiables', async () => {
    const wrapper = await mountPage({ archivedAt: '2026-12-01T00:00:00Z' })
    expect(wrapper.find('[data-testid="tool-zone"]').exists()).toBe(false)
    expect(wrapper.findComponent(WhiteboardCanvasComponent).props('canEditZones')).toBe(false)
  })

  it('un rectangle tracé avec l\'outil Zones crée la zone et l\'affiche', async () => {
    const wrapper = await mountPage()
    whiteboardApi.createZone.mockImplementation(async (boardId, body) => ({ status: 201, data: { data: { id: 'zn', isDefault: false, version: 1, ...body } } }))

    wrapper.findComponent(WhiteboardCanvasComponent).vm.$emit('zone-draw', { x: 10, y: 20, width: 300, height: 200 })
    await flushPromises()

    expect(whiteboardApi.createZone).toHaveBeenCalledWith(1, expect.objectContaining({ name: 'Zone 1', x: 10, y: 20, width: 300, height: 200, parentZoneId: null }))
    expect(wrapper.findComponent(WhiteboardCanvasComponent).props('zones').map((z) => z.id)).toEqual(['zd', 'zn'])
  })

  it('une zone déplacée sur le canvas est enregistrée avec sa nouvelle géométrie', async () => {
    const wrapper = await mountPage()
    whiteboardApi.createZone.mockImplementation(async (boardId, body) => ({ status: 201, data: { data: { id: 'zn', isDefault: false, version: 1, ...body } } }))
    const canvasStub = wrapper.findComponent(WhiteboardCanvasComponent)
    canvasStub.vm.$emit('zone-draw', { x: 10, y: 20, width: 300, height: 200 })
    await flushPromises()
    whiteboardApi.updateZone.mockImplementation(async (boardId, zoneId, body) => ({ status: 200, data: { data: { id: zoneId, isDefault: false, name: 'Zone 1', version: 2, ...body } } }))

    canvasStub.vm.$emit('zone-change', { id: 'zn', x: 50, y: 60, width: 320, height: 210 })
    await flushPromises()

    expect(whiteboardApi.updateZone).toHaveBeenCalledWith(1, 'zn', { x: 50, y: 60, width: 320, height: 210, baseVersion: 1 })
  })

  describe('éléments, gomme et suppression de zone', () => {
    const stroke = { id: 's1', zoneId: 'zd', type: 'stroke', x: 100, y: 100, width: 100, height: 0, zIndex: 0, version: 1, style: { width: 2 }, payload: { points: [0, 0, 100, 0] } }
    const canvasOf = (wrapper) => wrapper.findComponent(WhiteboardCanvasComponent)

    it("outil Sélection : l'élément déplacé sur le canvas est enregistré", async () => {
      const wrapper = await mountPage({ actions: ['read', 'create', 'transform', 'delete'], objects: [{ ...stroke }] })
      await wrapper.find('[data-testid="tool-select"]').trigger('click')
      expect(canvasOf(wrapper).props('tool')).toBe('select')
      expect(wrapper.find('[data-testid="whiteboard-select-hint"]').exists()).toBe(true)
      expect(canvasOf(wrapper).props('canMove')(stroke)).toBe(true)

      canvasOf(wrapper).vm.$emit('object-move', { id: 's1', x: 140, y: 160 })
      await flushPromises()

      expect(canvasOf(wrapper).props('objects')[0]).toMatchObject({ x: 140, y: 160 })
    })

    it('sans le droit de déplacer : élément non sélectionnable, déplacement refusé avec un message', async () => {
      const wrapper = await mountPage({ objects: [{ ...stroke }] })
      expect(canvasOf(wrapper).props('canMove')(stroke)).toBe(false)
      canvasOf(wrapper).vm.$emit('object-move', { id: 's1', x: 140, y: 160 })
      expect(canvasOf(wrapper).props('objects')[0].x).toBe(100)
      expect(notif.notify).toHaveBeenCalledWith('Vous ne pouvez pas déplacer cet élément.', 'warning')
    })

    it('Suppr sur un élément sélectionné : il est effacé', async () => {
      const wrapper = await mountPage({ objects: [{ ...stroke }] })
      canvasOf(wrapper).vm.$emit('object-delete', 's1')
      await flushPromises()
      expect(canvasOf(wrapper).props('objects')).toHaveLength(0)
    })

    it('gomme : « Supprimer le trait » par défaut, « Effacer » coupe le trait sous la gomme', async () => {
      const wrapper = await mountPage({ objects: [{ ...stroke }] })
      await wrapper.find('[data-testid="tool-eraser"]').trigger('click')
      expect(wrapper.find('[data-testid="eraser-mode-stroke"]').attributes('aria-pressed')).toBe('true')

      await wrapper.find('[data-testid="eraser-mode-area"]').trigger('click')
      expect(canvasOf(wrapper).props('eraserMode')).toBe('area')
      await wrapper.find('[data-testid="eraser-size"]').setValue('10')
      expect(canvasOf(wrapper).props('eraserRadius')).toBe(10)

      canvasOf(wrapper).vm.$emit('erase-at', { x: 150, y: 100, start: true })
      await flushPromises()

      expect(canvasOf(wrapper).props('objects').map((o) => [o.x, o.width])).toEqual([[100, 39], [161, 39]])
    })

    it('gomme sans droit : un seul avertissement par geste', async () => {
      const wrapper = await mountPage({ actions: ['read', 'create'], objects: [{ ...stroke }] })
      const canvas = canvasOf(wrapper)
      canvas.vm.$emit('erase-at', { x: 150, y: 100, start: true })
      canvas.vm.$emit('erase-at', { x: 152, y: 100 })
      expect(notif.notify).toHaveBeenCalledTimes(1)
      canvas.vm.$emit('erase-at', { x: 150, y: 100, start: true })
      expect(notif.notify).toHaveBeenCalledTimes(2)
      expect(canvas.props('objects')).toHaveLength(1)
    })

    it('zone sélectionnée sur le tableau : bouton de suppression, confirmation, puis suppression', async () => {
      const wrapper = await mountPage()
      whiteboardApi.createZone.mockImplementation(async (boardId, body) => ({ status: 201, data: { data: { id: 'zn', isDefault: false, version: 1, ...body } } }))
      whiteboardApi.removeZone.mockResolvedValue({ status: 200, data: {} })
      canvasOf(wrapper).vm.$emit('zone-draw', { x: 10, y: 20, width: 300, height: 200 })
      await flushPromises()
      await wrapper.find('[data-testid="tool-zone"]').trigger('click')
      expect(wrapper.find('[data-testid="whiteboard-zone-delete"]').exists()).toBe(false)

      canvasOf(wrapper).vm.$emit('zone-select', 'zn')
      await flushPromises()
      const button = wrapper.find('[data-testid="whiteboard-zone-delete"]')
      expect(button.text()).toBe('Supprimer la zone « Zone 1 »')
      await button.trigger('click')
      expect(whiteboardApi.removeZone).not.toHaveBeenCalled()
      await wrapper.findAll('button').find((b) => b.text() === 'Confirmer').trigger('click')
      await flushPromises()

      expect(whiteboardApi.removeZone).toHaveBeenCalledWith(1, 'zn')
      expect(canvasOf(wrapper).props('zones').map((z) => z.id)).toEqual(['zd'])
    })

    it("Suppr sur une zone : même confirmation ; la zone par défaut ne se supprime pas", async () => {
      const wrapper = await mountPage()
      canvasOf(wrapper).vm.$emit('zone-delete', 'zd')
      await flushPromises()
      expect(wrapper.findAll('button').some((b) => b.text() === 'Confirmer')).toBe(false)
    })
  })

  describe('droit d\'écrire seulement : l\'élève reprend ce qu\'il a tracé', () => {
    const line = (id, createdBy) => ({ id, zoneId: 'zd', type: 'stroke', x: 100, y: 100, width: 100, height: 0, zIndex: 0, version: 1, createdBy, style: { width: 2 }, payload: { points: [0, 0, 100, 0] } })
    const canvasOf = (wrapper) => wrapper.findComponent(WhiteboardCanvasComponent)

    it('efface son propre trait (gomme « Supprimer le trait »), pas celui de l\'enseignant', async () => {
      const wrapper = await mountPage({ actions: ['read', 'create'], objects: [line('prof', 1), { ...line('moi', ME), y: 200 }], canManage: false, isOwner: false })
      canvasOf(wrapper).vm.$emit('erase-at', { x: 150, y: 100, start: true })
      canvasOf(wrapper).vm.$emit('erase-at', { x: 150, y: 200, start: true })
      await flushPromises()
      expect(canvasOf(wrapper).props('objects').map((o) => o.id)).toEqual(['prof'])
      expect(notif.notify).toHaveBeenCalledWith('Vous ne pouvez pas effacer à cet endroit.', 'warning')
    })

    it('gomme « Effacer » et sélection : seulement sur ses propres traits', async () => {
      const wrapper = await mountPage({ actions: ['read', 'create'], objects: [line('prof', 1), { ...line('moi', ME), y: 200 }], canManage: false, isOwner: false })
      const canvas = canvasOf(wrapper)
      expect(canvas.props('canMove')(line('moi', ME))).toBe(true)
      expect(canvas.props('canMove')(line('prof', 1))).toBe(false)

      await wrapper.find('[data-testid="tool-eraser"]').trigger('click')
      await wrapper.find('[data-testid="eraser-mode-area"]').trigger('click')
      canvas.vm.$emit('erase-at', { x: 150, y: 100, start: true })
      canvas.vm.$emit('erase-at', { x: 150, y: 200, start: true })
      await flushPromises()

      const ids = canvas.props('objects').map((o) => o.id)
      expect(ids[0]).toBe('prof')
      expect(ids).toHaveLength(3)
      expect(canvas.props('objects').slice(1).every((o) => o.createdBy === ME)).toBe(true)
    })

    it('un trait qu\'il vient de tracer s\'efface aussitôt', async () => {
      const wrapper = await mountPage({ actions: ['read', 'create'], canManage: false, isOwner: false })
      canvasOf(wrapper).vm.$emit('stroke', [300, 300, 340, 320])
      await flushPromises()
      expect(canvasOf(wrapper).props('objects')).toHaveLength(1)
      canvasOf(wrapper).vm.$emit('erase-at', { x: 320, y: 310, start: true })
      await flushPromises()
      expect(canvasOf(wrapper).props('objects')).toHaveLength(0)
    })
  })
})
