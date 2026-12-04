import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import GuidedTourBannerComponent from '@/components/GuidedTourBannerComponent.vue'

const push = vi.fn()
vi.mock('vue-router', () => ({
  useRoute: () => ({ name: 'home' }),
  useRouter: () => ({ push }),
}))

const mountRecap = (links) =>
  mount(GuidedTourBannerComponent, {
    global: {
      plugins: [
        createTestingPinia({
          createSpy: vi.fn,
          stubActions: true,
          initialState: {
            guidedTour: {
              active: false,
              completed: true,
              links: { mindMapId: 1, flashcardId: 1, testId: 1, leitnerSystemId: 2, revisionSessionId: null, ...links },
            },
          },
        }),
      ],
    },
  })

describe('GuidedTourBannerComponent — récapitulatif de fin', () => {
  beforeEach(() => vi.clearAllMocks())

  it('avec une séance planifiée : « Commencer mes révisions » ouvre le parcours adaptatif', async () => {
    const wrapper = mountRecap({ revisionSessionId: 9 })
    const btn = wrapper.find('.tour-banner__btn--primary')
    expect(btn.text()).toBe('Commencer mes révisions')
    await btn.trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'guided-revision-start', params: { sessionId: '9' } })
  })

  it('sans séance planifiée : retombe sur la session Leitner', async () => {
    const wrapper = mountRecap({})
    const btn = wrapper.find('.tour-banner__btn--primary')
    expect(btn.text()).toBe('Lancer ma première session')
    await btn.trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'flashcardssession', params: { systemId: 2 } })
  })
})
