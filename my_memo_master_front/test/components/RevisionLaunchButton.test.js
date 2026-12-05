import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import RevisionLaunchButton from '@/components/RevisionLaunchButton.vue'

const push = vi.fn()
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRouter: () => ({ push }) }))

const mountButton = ({ todaySessions = [], openRuns = [], authenticated = true } = {}) =>
  mount(RevisionLaunchButton, {
    global: {
      plugins: [
        createTestingPinia({
          createSpy: vi.fn,
          stubActions: true,
          initialState: {
            auth: { authenticated },
            revisionSessions: { todaySessions },
            guidedRevision: { openRuns },
          },
        }),
      ],
    },
  })

const session = (over = {}) => ({ id: 5, isDone: false, idSystem: 2, ...over })

describe('RevisionLaunchButton — raccourci du menu', () => {
  beforeEach(() => vi.clearAllMocks())

  it('est masqué sans séance du jour ni parcours ouvert', () => {
    expect(mountButton().find('[data-testid="revision-launch"]').exists()).toBe(false)
  })

  it('est masqué si la séance du jour est déjà faite ou sans système ni série', () => {
    const wrapper = mountButton({ todaySessions: [session({ isDone: true }), session({ id: 6, idSystem: null })] })
    expect(wrapper.find('[data-testid="revision-launch"]').exists()).toBe(false)
  })

  it('une séance du jour : « Parcours de révision guidé » ouvre l’écran de préparation', async () => {
    const wrapper = mountButton({ todaySessions: [session()] })
    const btn = wrapper.find('[data-testid="revision-launch"]')
    expect(btn.attributes('aria-label')).toBe('Parcours de révision guidé')
    await btn.trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'guided-revision-start', params: { sessionId: '5' } })
  })

  it('un parcours ouvert : « Parcours de révision guidé » rouvre ce parcours', async () => {
    const wrapper = mountButton({ openRuns: [{ runId: 12, revisionSessionId: 5 }] })
    const btn = wrapper.find('[data-testid="revision-launch"]')
    expect(btn.attributes('aria-label')).toBe('Parcours de révision guidé')
    await btn.trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '12' } })
  })

  it('plusieurs séances aujourd’hui : renvoie vers la to-do pour choisir', async () => {
    const wrapper = mountButton({ todaySessions: [session(), session({ id: 6 })] })
    await wrapper.find('[data-testid="revision-launch"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'todo' })
  })
})
