import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import WhiteboardPage from '@/pages/WhiteboardPage.vue'
import WhiteboardCanvasComponent from '@/components/whiteboard/WhiteboardCanvasComponent.vue'
import { whiteboardApi } from '@/helpers/whiteboardApi'

vi.mock('vue-router', () => ({ useRoute: () => ({ params: { id: '1' } }) }))
vi.mock('@/helpers/whiteboardApi', () => ({
  whiteboardApi: { get: vi.fn(), listObjects: vi.fn(), sendOperations: vi.fn() },
}))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn() } }))
// Konva a besoin d'un vrai canvas : le rendu est vérifié dans le navigateur, ici on contrôle ce que la page lui transmet
vi.mock('@/components/whiteboard/WhiteboardCanvasComponent.vue', () => ({
  default: {
    name: 'WhiteboardCanvasComponent',
    props: ['title', 'zones', 'objects', 'tool', 'color', 'width', 'readOnly'],
    template: '<div data-testid="whiteboard-canvas" />',
    methods: { zoomBy() {}, resetView() {} },
  },
}))

const RouterLinkStub = { props: ['to'], template: '<a :href="to"><slot /></a>' }
const zone = (myActions) => ({ id: 'zd', isDefault: true, parentZoneId: null, x: null, y: null, width: null, height: null, zIndex: 0, name: 'Zone', myActions })

const mountPage = async ({ status = 200, actions = ['read', 'create', 'delete'], archivedAt = null, objects = [] } = {}) => {
  whiteboardApi.get.mockResolvedValue({ status, data: { data: { id: 1, title: 'Physique', isOwner: true, archivedAt, zones: [zone(actions)] } } })
  whiteboardApi.listObjects.mockResolvedValue({ status: 200, data: { data: objects } })
  const wrapper = mount(WhiteboardPage, { global: { stubs: { 'router-link': RouterLinkStub, LoaderComponent: true } } })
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

  it('passe en lecture seule sans droit de création : stylo et gomme désactivés', async () => {
    const wrapper = await mountPage({ actions: ['read'] })
    expect(wrapper.find('[data-testid="whiteboard-readonly"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="tool-pen"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="tool-pan"]').attributes('disabled')).toBeUndefined()
    expect(wrapper.findComponent(WhiteboardCanvasComponent).props('readOnly')).toBe(true)
  })

  it('signale un tableau archivé', async () => {
    const wrapper = await mountPage({ archivedAt: '2026-12-01T00:00:00Z' })
    expect(wrapper.find('[data-testid="whiteboard-archived"]').exists()).toBe(true)
  })
})
