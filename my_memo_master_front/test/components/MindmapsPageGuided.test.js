// Ouverture directe d'une carte mentale (?open=) et consultation dans un parcours de révision adaptative
// (?run=&step=, C-07.06). Le comportement libre de la liste est couvert par MindmapsPage.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import MindmapsPage from '@/pages/MindmapsPage.vue'
import { useDiagrammeStore } from '@/stores/diagrammes'

const { mockPush, mockHasRoute, state, api, notify, toastError } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockHasRoute: vi.fn(),
  state: { route: { query: {} } },
  api: { sendStepEvent: vi.fn(), pause: vi.fn() },
  notify: vi.fn(),
  toastError: vi.fn(),
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useRouter: () => ({ push: mockPush, hasRoute: mockHasRoute }), useRoute: () => state.route }
})
vi.mock('@/helpers/adaptiveRevisionApi', () => ({ adaptiveRevisionApi: api }))
vi.mock('@/helpers/notif', () => ({ notif: { notify } }))
vi.mock('vue-toastification', () => ({ useToast: () => ({ error: toastError }) }))

const ListView = { name: 'MindmapsListView', props: ['subjects'], emits: ['open', 'create'], template: '<div data-testid="list" />' }
const EditorView = {
  name: 'MindmapsEditorView',
  props: ['diagramId', 'diagramMeta', 'mapPayload', 'subjects', 'guided'],
  emits: ['back'],
  template: '<div data-testid="editor" />',
}

const DIAGRAM = { idMindMap: 5, mmName: 'Cinématique', mindMapJson: JSON.stringify({ nodes: [{ id: 'a' }] }) }
const stepView = (activity) => ({ status: 200, data: { runId: 12, version: 2, status: 'active', nextActivity: activity } })

describe('MindmapsPage — ouverture directe et parcours adaptatif', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.route = { query: {} }
    mockHasRoute.mockReturnValue(false)
    api.sendStepEvent.mockResolvedValue(stepView({ stepId: 34, type: 'MINDMAP', resourceId: 5, parameters: {} }))
  })

  // Monte la page avec un store préparé : la préparation doit précéder onMounted, donc on crée le pinia avant.
  const mountWith = async (query, diagram = DIAGRAM) => {
    state.route = { query }
    const pinia = createTestingPinia({ createSpy: vi.fn, stubActions: true, initialState: { subjects: { subjects: [] } } })
    const store = useDiagrammeStore(pinia)
    store.fetchDiagrammeById.mockImplementation(async () => {
      store.diagramme = diagram
    })
    const wrapper = mount(MindmapsPage, { global: { plugins: [pinia], stubs: { MindmapsListView: ListView, MindmapsEditorView: EditorView } } })
    await flushPromises()
    return { wrapper, store }
  }

  it('sans ?open - affiche la liste et ne charge aucune carte', async () => {
    const { wrapper, store } = await mountWith({})
    expect(wrapper.find('[data-testid="list"]').exists()).toBe(true)
    expect(store.fetchDiagrammeById).not.toHaveBeenCalled()
    expect(api.sendStepEvent).not.toHaveBeenCalled()
  })

  it.each(['abc', '0', '-2', '1.5', ''])('?open=%s invalide - affiche la liste sans rien charger', async (open) => {
    const { wrapper, store } = await mountWith({ open })
    expect(wrapper.find('[data-testid="list"]').exists()).toBe(true)
    expect(store.fetchDiagrammeById).not.toHaveBeenCalled()
  })

  it('?open=5 en mode libre - charge la carte et ouvre l’éditeur, sans appel au parcours', async () => {
    const { wrapper, store } = await mountWith({ open: '5' })

    expect(store.fetchDiagrammeById).toHaveBeenCalledWith(5)
    const editor = wrapper.findComponent(EditorView)
    expect(editor.exists()).toBe(true)
    expect(editor.props('diagramId')).toBe(5)
    expect(editor.props('mapPayload')).toEqual({ nodes: [{ id: 'a' }] })
    expect(editor.props('guided')).toBe(false)
    expect(api.sendStepEvent).not.toHaveBeenCalled()
  })

  it('?open=5 mais carte introuvable - message d’erreur et liste conservée', async () => {
    const { wrapper } = await mountWith({ open: '5' }, { idMindMap: 99 })
    expect(toastError).toHaveBeenCalledWith('Carte mentale introuvable.')
    expect(wrapper.find('[data-testid="list"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="editor"]').exists()).toBe(false)
  })

  it('parcours - démarre l’étape avant de charger la carte puis ouvre l’éditeur en mode guidé', async () => {
    const { wrapper, store } = await mountWith({ open: '5', run: '12', step: '34' })

    expect(api.sendStepEvent).toHaveBeenCalledWith(12, 34, { event: 'start' })
    expect(api.sendStepEvent.mock.invocationCallOrder[0]).toBeLessThan(store.fetchDiagrammeById.mock.invocationCallOrder[0])
    expect(wrapper.findComponent(EditorView).props('guided')).toBe(true)
  })

  it('parcours refusé par le serveur - la carte n’est pas chargée et la liste reste affichée', async () => {
    api.sendStepEvent.mockResolvedValue({ status: 409, data: { message: "Le parcours n'est pas actif." } })
    const { wrapper, store } = await mountWith({ open: '5', run: '12', step: '34' })

    expect(store.fetchDiagrammeById).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="list"]').exists()).toBe(true)
    expect(notify).toHaveBeenCalledWith("Le parcours n'est pas actif.", 'error')
  })

  it('parcours - « J’ai terminé de consulter » termine l’étape puis suit la suite choisie par le serveur', async () => {
    const { wrapper } = await mountWith({ open: '5', run: '12', step: '34' })
    api.sendStepEvent.mockResolvedValue(stepView({ stepId: 35, type: 'LEITNER', resourceId: 1, parameters: { cardIds: [1] } }))

    wrapper.findComponent(EditorView).vm.$emit('back')
    await flushPromises()

    expect(api.sendStepEvent).toHaveBeenLastCalledWith(12, 34, { event: 'complete' })
    expect(mockPush).toHaveBeenCalledWith({ name: 'flashcardssession', params: { systemId: '1' }, query: { run: '12', step: '35' } })
  })

  it('parcours - enregistrement refusé - on reste sur la carte plutôt que de perdre l’étape', async () => {
    const { wrapper } = await mountWith({ open: '5', run: '12', step: '34' })
    api.sendStepEvent.mockResolvedValue({ status: 500, data: {} })

    wrapper.findComponent(EditorView).vm.$emit('back')
    await flushPromises()

    expect(wrapper.find('[data-testid="editor"]').exists()).toBe(true)
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('mode libre - le retour de l’éditeur ramène à la liste sans toucher au parcours', async () => {
    const { wrapper } = await mountWith({ open: '5' })

    wrapper.findComponent(EditorView).vm.$emit('back')
    await flushPromises()

    expect(wrapper.find('[data-testid="list"]').exists()).toBe(true)
    expect(api.sendStepEvent).not.toHaveBeenCalled()
    expect(mockPush).not.toHaveBeenCalled()
  })
})
