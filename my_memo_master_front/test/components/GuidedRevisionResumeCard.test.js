import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import GuidedRevisionResumeCard from '@/components/GuidedRevisionResumeCard.vue'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'

const push = vi.fn()
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRouter: () => ({ push }) }))

const mountCard = (openRuns) => {
  const pinia = createTestingPinia({ createSpy: vi.fn, stubActions: true, initialState: { guidedRevision: { openRuns } } })
  return { wrapper: mount(GuidedRevisionResumeCard, { global: { plugins: [pinia] } }), store: useGuidedRevisionStore(pinia) }
}

describe('GuidedRevisionResumeCard — accueil', () => {
  beforeEach(() => vi.clearAllMocks())

  it('aucun parcours ouvert : rien n’est affiché', () => {
    expect(mountCard([]).wrapper.find('[data-testid="guided-resume-card"]').exists()).toBe(false)
  })

  it('charge les parcours ouverts au montage', () => {
    const { store } = mountCard([])
    expect(store.fetchOpenRuns).toHaveBeenCalled()
  })

  it('parcours en pause : annonce la pause, le temps restant, et reprend en un clic', async () => {
    const { wrapper } = mountCard([{ runId: 12, revisionSessionId: 5, status: 'paused', remainingSeconds: 1470 }])
    expect(wrapper.text()).toContain('Votre révision est en pause')
    expect(wrapper.find('[data-testid="guided-resume-text"]').text()).toContain('25 min')
    await wrapper.find('[data-testid="guided-resume-btn"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '12' } })
  })

  it('parcours actif : « Une révision est en cours », sans temps restant si inconnu', () => {
    const { wrapper } = mountCard([{ runId: 3, revisionSessionId: null, status: 'active' }])
    expect(wrapper.text()).toContain('Une révision est en cours')
    expect(wrapper.find('[data-testid="guided-resume-text"]').text()).not.toContain('min')
  })
})
