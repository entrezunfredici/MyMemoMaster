import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import RevisionLaunchButton from '@/components/RevisionLaunchButton.vue'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'

const push = vi.fn()
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRouter: () => ({ push }) }))

const mountButton = ({ todaySessions = [], openRuns = [], authenticated = true, cardsDue = 0, startNowResult = null } = {}) => {
  const pinia = createTestingPinia({
    createSpy: vi.fn,
    stubActions: true,
    initialState: {
      auth: { authenticated },
      revisionSessions: { todaySessions },
      guidedRevision: { openRuns },
      kpi: { kpis: { leitner: { cardsDue } } },
    },
  })
  useGuidedRevisionStore(pinia).startNow.mockResolvedValue(startNowResult)
  return mountWith(pinia)
}

const mountWith = (pinia) =>
  mount(RevisionLaunchButton, { global: { plugins: [pinia] } })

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

  it('cartes dues sans séance du jour : le bouton s’affiche et lance la révision maintenant', async () => {
    const wrapper = mountButton({ cardsDue: 16, startNowResult: { run: { runId: 40 }, resumed: false } })
    const btn = wrapper.find('[data-testid="revision-launch"]')
    expect(btn.exists()).toBe(true)
    expect(btn.text()).toContain('Révisez maintenant')
    await btn.trigger('click')
    await Promise.resolve()
    expect(useGuidedRevisionStore().startNow).toHaveBeenCalledTimes(1)
    expect(push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '40' } })
  })

  it('cartes dues mais le serveur refuse : on ne navigue pas', async () => {
    const wrapper = mountButton({ cardsDue: 16, startNowResult: null })
    await wrapper.find('[data-testid="revision-launch"]').trigger('click')
    await Promise.resolve()
    expect(push).not.toHaveBeenCalled()
  })

  it('cartes dues ET une séance prévue : la séance prévue passe en priorité', async () => {
    const wrapper = mountButton({ cardsDue: 16, todaySessions: [session()] })
    await wrapper.find('[data-testid="revision-launch"]').trigger('click')
    expect(useGuidedRevisionStore().startNow).not.toHaveBeenCalled()
    expect(push).toHaveBeenCalledWith({ name: 'guided-revision-start', params: { sessionId: '5' } })
  })

  it('aucune carte due : reste masqué', () => {
    expect(mountButton({ cardsDue: 0 }).find('[data-testid="revision-launch"]').exists()).toBe(false)
  })
})
