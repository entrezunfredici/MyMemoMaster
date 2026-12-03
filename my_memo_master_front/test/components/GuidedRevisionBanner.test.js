import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'

const { push, state, api, notify } = vi.hoisted(() => ({
  push: vi.fn(),
  state: { route: null },
  api: { get: vi.fn(), pause: vi.fn(), resume: vi.fn(), finish: vi.fn(), abandon: vi.fn(), sendStepEvent: vi.fn(), listOpen: vi.fn(), start: vi.fn(), summary: vi.fn() },
  notify: vi.fn(),
}))
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRoute: () => state.route, useRouter: () => ({ push }) }))
vi.mock('@/helpers/adaptiveRevisionApi', () => ({ adaptiveRevisionApi: api }))
vi.mock('@/helpers/notif', () => ({ notif: { notify } }))

import GuidedRevisionBanner from '@/components/GuidedRevisionBanner.vue'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'
import { GUIDED_CHANGE_EVENT } from '@/helpers/adaptiveRevisionRoutes'

const activity = (extra = {}) => ({ stepId: 34, type: 'LEITNER', resourceId: 1, reasonCode: 'DUE_CARDS', estimatedSeconds: 300, parameters: {}, ...extra })
const view = (extra = {}) => ({ runId: 12, version: 3, status: 'active', remainingSeconds: 600, nextActivity: activity(), ...extra })
const ok = (data) => ({ status: 200, data })

const toolRoute = (name = 'flashcardssession', query = { run: '12', step: '34' }) => reactive({ name, query })

// Le bandeau écoute un événement de la fenêtre : chaque instance doit être démontée, sinon elle réagit aux tests suivants.
const mounted = []

async function mountBanner(route = toolRoute(), loaded = view()) {
  state.route = route
  api.get.mockResolvedValue(ok(loaded))
  const wrapper = mount(GuidedRevisionBanner)
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

const click = async (wrapper, testId) => {
  await wrapper.find(`[data-testid="${testId}"]`).trigger('click')
  await flushPromises()
}

describe('GuidedRevisionBanner', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })
  afterEach(() => {
    vi.useRealTimers()
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  })

  describe('visibilité', () => {
    it('hors parcours - rien n’est affiché et aucun appel n’est fait', async () => {
      const wrapper = await mountBanner(toolRoute('flashcardssession', {}))
      expect(wrapper.find('.guided-banner').exists()).toBe(false)
      expect(api.get).not.toHaveBeenCalled()
    })

    it('route qui n’est pas un outil - rien n’est affiché, même avec run et step', async () => {
      const wrapper = await mountBanner(toolRoute('todo'))
      expect(wrapper.find('.guided-banner').exists()).toBe(false)
      expect(api.get).not.toHaveBeenCalled()
    })

    it.each(['flashcardssession', 'mindmaps', 'exercise-detail'])('écran %s avec run et step - charge le parcours puis s’affiche', async (name) => {
      const wrapper = await mountBanner(toolRoute(name))
      expect(api.get).toHaveBeenCalledWith(12)
      expect(wrapper.find('.guided-banner').exists()).toBe(true)
      expect(wrapper.find('.guided-banner').attributes('aria-label')).toBe('Parcours de révision')
    })

    it('parcours introuvable - rien n’est affiché et le message du serveur est notifié', async () => {
      state.route = toolRoute()
      api.get.mockResolvedValue({ status: 404, data: { message: 'Parcours de révision introuvable.' } })
      const wrapper = mount(GuidedRevisionBanner)
      mounted.push(wrapper)
      await flushPromises()
      expect(wrapper.find('.guided-banner').exists()).toBe(false)
      expect(notify).toHaveBeenCalledWith('Parcours de révision introuvable.', 'error')
    })

    it('vue d’un autre parcours en mémoire - n’est pas affichée pour celui de l’URL', async () => {
      useGuidedRevisionStore().applyView(view({ runId: 99 }))
      state.route = toolRoute()
      api.get.mockResolvedValue({ status: 404, data: { message: 'x' } })
      const wrapper = mount(GuidedRevisionBanner)
      mounted.push(wrapper)
      await flushPromises()
      expect(wrapper.find('.guided-banner').exists()).toBe(false)
    })
  })

  describe('contenu', () => {
    it('affiche l’activité en cours, sa raison et le temps restant', async () => {
      const wrapper = await mountBanner()
      expect(wrapper.find('[data-testid="guided-activity"]').text()).toBe('Révision des cartes')
      expect(wrapper.find('[data-testid="guided-reason"]').text()).toBe('Vous avez des cartes à revoir aujourd’hui : entraînez votre mémoire.')
      const time = wrapper.find('[data-testid="guided-time"]')
      expect(time.text()).toContain('10:00')
      expect(time.attributes('role')).toBe('timer')
      expect(time.attributes('aria-live')).toBe('off')
    })

    it('sur l’activité en cours - « Continuer » est masqué ; Passer, Pause et Terminer sont proposés', async () => {
      const wrapper = await mountBanner()
      expect(wrapper.find('[data-testid="guided-continue"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="guided-skip"]').text()).toBe('Passer')
      expect(wrapper.find('[data-testid="guided-pause"]').text()).toBe('Pause')
      expect(wrapper.find('[data-testid="guided-finish"]').text()).toBe('Terminer')
    })

    it('sur une autre étape que l’activité en cours - propose « Continuer » vers l’activité du serveur', async () => {
      const wrapper = await mountBanner(toolRoute('mindmaps', { run: '12', step: '30' }), view({ nextActivity: activity({ stepId: 35, type: 'EXERCISE', resourceId: 8 }) }))
      await click(wrapper, 'guided-continue')
      expect(push).toHaveBeenCalledWith({ name: 'exercise-detail', params: { id: '8' }, query: { run: '12', step: '35' } })
    })

    it('décompte le temps chaque seconde', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
      const start = Date.now()
      const spy = vi.spyOn(Date, 'now').mockReturnValue(start)
      const wrapper = await mountBanner()
      expect(wrapper.find('[data-testid="guided-time"]').text()).toContain('10:00')

      spy.mockReturnValue(start + 10_000)
      vi.advanceTimersByTime(1000)
      await flushPromises()

      expect(wrapper.find('[data-testid="guided-time"]').text()).toContain('9:50')
      spy.mockRestore()
    })

    it('temps écoulé - invite à terminer sa réponse puis à clôturer, « Terminer » devient le bouton principal', async () => {
      const wrapper = await mountBanner(toolRoute(), view({ remainingSeconds: 0 }))
      expect(wrapper.find('[data-testid="guided-time-up"]').text()).toContain('Le temps prévu est écoulé')
      expect(wrapper.find('[data-testid="guided-reason"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="guided-finish"]').classes()).toContain('guided-banner__btn--primary')
    })
  })

  describe('actions', () => {
    it('Passer - passe l’activité avec la version connue puis suit l’activité suivante', async () => {
      const wrapper = await mountBanner()
      api.sendStepEvent.mockResolvedValue(ok(view({ version: 4, nextActivity: activity({ stepId: 35, type: 'MINDMAP', resourceId: 5, reasonCode: 'WEAKNESS_WITHOUT_DUE_CARDS' }) })))

      await click(wrapper, 'guided-skip')

      expect(api.sendStepEvent).toHaveBeenCalledWith(12, 34, { event: 'skip', expectedVersion: 3 })
      expect(push).toHaveBeenCalledWith({ name: 'mindmaps', query: { run: '12', step: '35', open: '5' } })
    })

    it('Passer - plus rien à proposer - ouvre l’accueil du parcours où s’affiche le bilan', async () => {
      const wrapper = await mountBanner()
      api.sendStepEvent.mockResolvedValue(ok(view({ version: 4, nextActivity: activity({ stepId: 36, type: 'SUMMARY', resourceId: null }) })))

      await click(wrapper, 'guided-skip')

      expect(push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '12' } })
    })

    it('Passer - refusé par le serveur - aucune navigation', async () => {
      const wrapper = await mountBanner()
      api.sendStepEvent.mockResolvedValue({ status: 409, data: { message: 'Transition impossible.' } })

      await click(wrapper, 'guided-skip')

      expect(push).not.toHaveBeenCalled()
      expect(notify).toHaveBeenCalledWith('Transition impossible.', 'error')
    })

    it('Pause - met le parcours en pause puis ouvre son accueil', async () => {
      const wrapper = await mountBanner()
      api.pause.mockResolvedValue(ok(view({ status: 'paused', version: 4, nextActivity: null })))

      await click(wrapper, 'guided-pause')

      expect(api.pause).toHaveBeenCalledWith(12, { expectedVersion: 3 })
      expect(push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '12' } })
    })

    it('Terminer - demande confirmation avant de clôturer, puis ouvre le bilan', async () => {
      const wrapper = await mountBanner()
      api.finish.mockResolvedValue(ok(view({ status: 'completed', nextActivity: null, version: 4 })))

      await click(wrapper, 'guided-finish')
      expect(wrapper.find('[role="dialog"]').attributes('aria-label')).toBe('Terminer ma révision')
      expect(api.finish).not.toHaveBeenCalled()

      await wrapper.find('.btn-modal-danger').trigger('click')
      await flushPromises()

      expect(api.finish).toHaveBeenCalledWith(12, { expectedVersion: 3, endReason: 'user_finished' })
      expect(push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '12' } })
    })

    it('Terminer - annulation de la confirmation - rien n’est envoyé', async () => {
      const wrapper = await mountBanner()
      await click(wrapper, 'guided-finish')
      await wrapper.find('.btn-modal-cancel').trigger('click')
      expect(api.finish).not.toHaveBeenCalled()
      expect(push).not.toHaveBeenCalled()
    })
  })

  describe('parcours en pause ou terminé', () => {
    it('en pause - l’indique, suspend le temps et propose Reprendre puis suit l’activité du serveur', async () => {
      const wrapper = await mountBanner(toolRoute(), view({ status: 'paused', remainingSeconds: 420 }))
      expect(wrapper.text()).toContain('Parcours en pause')
      expect(wrapper.find('[data-testid="guided-time"]').text()).toContain('7:00')
      expect(wrapper.find('[data-testid="guided-skip"]').exists()).toBe(false)

      api.resume.mockResolvedValue(ok(view({ version: 4 })))
      await wrapper.findAll('button').find((b) => b.text() === 'Reprendre').trigger('click')
      await flushPromises()

      expect(api.resume).toHaveBeenCalledWith(12, { expectedVersion: 3 })
      expect(push).toHaveBeenCalledWith({ name: 'flashcardssession', params: { systemId: '1' }, query: { run: '12', step: '34' } })
    })

    it('terminé - propose de voir le bilan et n’affiche plus le temps', async () => {
      const wrapper = await mountBanner(toolRoute(), view({ status: 'completed', nextActivity: null }))
      expect(wrapper.text()).toContain('Ce parcours est terminé.')
      expect(wrapper.find('[data-testid="guided-time"]').exists()).toBe(false)
      await wrapper.findAll('button').find((b) => b.text() === 'Voir le bilan').trigger('click')
      expect(push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '12' } })
    })
  })

  describe('synchronisation', () => {
    it('un écran annonce un changement - le bandeau recharge l’état', async () => {
      await mountBanner()
      api.get.mockClear()
      window.dispatchEvent(new CustomEvent(GUIDED_CHANGE_EVENT))
      await flushPromises()
      expect(api.get).toHaveBeenCalledTimes(1)
    })

    it('nouvelle étape dans l’URL - recharge l’état', async () => {
      const route = toolRoute()
      await mountBanner(route)
      api.get.mockClear()
      route.query.step = '35'
      await flushPromises()
      expect(api.get).toHaveBeenCalledWith(12)
    })

    it('démontage - n’écoute plus les annonces des écrans', async () => {
      const wrapper = await mountBanner()
      wrapper.unmount()
      api.get.mockClear()
      window.dispatchEvent(new CustomEvent(GUIDED_CHANGE_EVENT))
      await flushPromises()
      expect(api.get).not.toHaveBeenCalled()
    })
  })
})
