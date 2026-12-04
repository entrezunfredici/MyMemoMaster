import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { reactive, defineComponent } from 'vue'
import { useGuidedPresence, HEARTBEAT_INTERVAL_MS } from '@/composables/useGuidedPresence'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'

let currentRoute
const mounted = []
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRoute: () => currentRoute }))
vi.mock('@/config', async (importOriginal) => ({ ...(await importOriginal()), VITE_API_URL: 'http://api.test/api/v1/' }))

const run = (extra = {}) => ({ runId: 12, version: 3, status: 'active', ...extra })

function mountPresence({ route, runState = run(), authenticated = true }) {
  currentRoute = reactive(route)
  const pinia = createTestingPinia({
    createSpy: vi.fn,
    stubActions: true,
    initialState: { guidedRevision: { run: runState }, auth: { authenticated, token: 'tok' } },
  })
  const wrapper = mount(defineComponent({ setup() { useGuidedPresence() }, template: '<div />' }), { global: { plugins: [pinia] } })
  mounted.push(wrapper)
  return { wrapper, store: useGuidedRevisionStore(pinia) }
}

describe('useGuidedPresence', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({})))
  })
  afterEach(() => {
    // Les écouteurs `pagehide` de la fenêtre survivent à un test : on démonte tout pour les retirer
    mounted.splice(0).forEach((w) => w.unmount())
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('accueil du parcours ouvert et visible : un signe de vie tout de suite puis toutes les 2 minutes', () => {
    const { store, wrapper } = mountPresence({ route: { name: 'guided-revision', query: {} } })
    expect(store.heartbeat).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS * 2)
    expect(store.heartbeat).toHaveBeenCalledTimes(3)
    wrapper.unmount()
    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS)
    expect(store.heartbeat).toHaveBeenCalledTimes(3)
  })

  it('outil avec ?run=&step= : signe de vie ; sans ?run= : aucun (l’étudiant a quitté le parcours)', () => {
    expect(mountPresence({ route: { name: 'flashcardssession', query: { run: '12', step: '34' } } }).store.heartbeat).toHaveBeenCalled()
    expect(mountPresence({ route: { name: 'home', query: {} } }).store.heartbeat).not.toHaveBeenCalled()
  })

  it('parcours en pause : aucun signe de vie', () => {
    expect(mountPresence({ route: { name: 'guided-revision', query: {} }, runState: run({ status: 'paused' }) }).store.heartbeat).not.toHaveBeenCalled()
  })

  it('onglet masqué : le signe de vie n’est pas envoyé', () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    const { store } = mountPresence({ route: { name: 'guided-revision', query: {} } })
    vi.advanceTimersByTime(HEARTBEAT_INTERVAL_MS)
    expect(store.heartbeat).not.toHaveBeenCalled()
    vi.restoreAllMocks()
  })

  it('fermeture de la page avec un parcours actif : pause « keepalive » avec le jeton et la version', () => {
    mountPresence({ route: { name: 'home', query: {} } })
    window.dispatchEvent(new Event('pagehide'))
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('http://api.test/api/v1/adaptive-revisions/12/pause')
    expect(init).toMatchObject({ method: 'POST', keepalive: true })
    expect(init.headers.Authorization).toBe('Bearer tok')
    expect(JSON.parse(init.body)).toEqual({ expectedVersion: 3 })
  })

  it('fermeture de la page sans parcours actif (en pause, aucun, non connecté) : rien n’est envoyé', () => {
    mountPresence({ route: { name: 'home', query: {} }, runState: run({ status: 'paused' }) })
    mountPresence({ route: { name: 'home', query: {} }, runState: null })
    mountPresence({ route: { name: 'home', query: {} }, authenticated: false })
    window.dispatchEvent(new Event('pagehide'))
    expect(fetch).not.toHaveBeenCalled()
  })
})
