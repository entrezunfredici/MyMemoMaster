import { describe, it, expect, vi, beforeEach } from 'vitest'
import { reactive, nextTick } from 'vue'
import { mount } from '@vue/test-utils'

const { route, router, api, notify } = vi.hoisted(() => ({
  route: { query: {} },
  router: { push: vi.fn(), hasRoute: vi.fn() },
  api: { sendStepEvent: vi.fn(), pause: vi.fn() },
  notify: vi.fn(),
}))

vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => router }))
vi.mock('@/helpers/adaptiveRevisionApi', () => ({ adaptiveRevisionApi: api }))
vi.mock('@/helpers/notif', () => ({ notif: { notify } }))

import { useGuidedActivity } from '@/composables/useGuidedActivity'
import { GUIDED_CHANGE_EVENT } from '@/helpers/adaptiveRevisionRoutes'

// Monte un composant minimal pour exécuter le composable dans un contexte Vue.
function useIt() {
  let result
  mount({ setup() { result = useGuidedActivity(); return () => null } })
  return result
}

const view = (nextActivity) => ({ status: 200, data: { runId: 12, version: 2, status: 'active', nextActivity } })

describe('useGuidedActivity', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    route.query = reactive({ run: '12', step: '34' })
    router.hasRoute.mockReturnValue(false)
  })

  describe('mode libre', () => {
    beforeEach(() => { route.query = {} })

    it('isGuided - sans run ni step - faux et aucun identifiant', () => {
      const g = useIt()
      expect(g.isGuided.value).toBe(false)
      expect(g.runId.value).toBeNull()
      expect(g.stepId.value).toBeNull()
    })

    it('begin, complete et pause - n’appellent jamais l’API', async () => {
      const g = useIt()
      expect(await g.begin()).toEqual({ ok: true, activity: null })
      expect(await g.complete()).toBe(false)
      expect(await g.pause()).toBe(false)
      expect(api.sendStepEvent).not.toHaveBeenCalled()
      expect(api.pause).not.toHaveBeenCalled()
    })
  })

  describe('mode guidé', () => {
    it('isGuided - run et step valides - vrai avec les identifiants numériques', () => {
      const g = useIt()
      expect(g.isGuided.value).toBe(true)
      expect(g.runId.value).toBe(12)
      expect(g.stepId.value).toBe(34)
    })

    it('begin - étape démarrée - envoie start et retourne l’étape courante avec ses paramètres', async () => {
      const activity = { stepId: 34, type: 'LEITNER', resourceId: 9, parameters: { cardIds: [1, 2] } }
      api.sendStepEvent.mockResolvedValue(view(activity))
      const g = useIt()

      expect(await g.begin()).toEqual({ ok: true, activity })
      expect(api.sendStepEvent).toHaveBeenCalledWith(12, 34, { event: 'start' })
    })

    it('begin - l’étape courante est une autre - ok mais sans activité', async () => {
      api.sendStepEvent.mockResolvedValue(view({ stepId: 99, type: 'LEITNER', resourceId: 9 }))
      expect(await useIt().begin()).toEqual({ ok: true, activity: null })
    })

    it('begin - parcours refusé par le serveur - affiche son message et retourne ok faux', async () => {
      api.sendStepEvent.mockResolvedValue({ status: 409, data: { message: "Le parcours n'est pas actif." } })
      expect(await useIt().begin()).toEqual({ ok: false, activity: null })
      expect(notify).toHaveBeenCalledWith("Le parcours n'est pas actif.", 'error')
    })

    it('begin - erreur réseau - message générique et ok faux, sans lever d’exception', async () => {
      api.sendStepEvent.mockRejectedValue(new Error('réseau'))
      expect(await useIt().begin()).toEqual({ ok: false, activity: null })
      expect(notify).toHaveBeenCalledWith("Erreur lors de l'enregistrement de l'étape.", 'error')
    })

    it('complete - succès - retient la suite proposée et marque l’étape terminée', async () => {
      const next = { stepId: 35, type: 'MINDMAP', resourceId: 5 }
      api.sendStepEvent.mockResolvedValue(view(next))
      const g = useIt()

      expect(await g.complete()).toBe(true)
      expect(api.sendStepEvent).toHaveBeenCalledWith(12, 34, { event: 'complete' })
      expect(g.finished.value).toBe(true)
      expect(g.nextActivity.value).toEqual(next)
    })

    it('complete - exercice - transmet l’identifiant du résultat enregistré', async () => {
      api.sendStepEvent.mockResolvedValue(view(null))
      await useIt().complete({ resultReference: 77 })
      expect(api.sendStepEvent).toHaveBeenCalledWith(12, 34, { event: 'complete', resultReference: 77 })
    })

    it('complete - refusé par le serveur - étape non terminée', async () => {
      api.sendStepEvent.mockResolvedValue({ status: 400, data: { message: 'Résultat d\'exercice introuvable.' } })
      const g = useIt()

      expect(await g.complete({ resultReference: 1 })).toBe(false)
      expect(g.finished.value).toBe(false)
      expect(notify).toHaveBeenCalledWith("Résultat d'exercice introuvable.", 'error')
    })

    it('busy - vrai pendant l’appel puis retombe à faux, même en cas d’erreur', async () => {
      let release
      api.sendStepEvent.mockReturnValue(new Promise((resolve) => { release = resolve }))
      const g = useIt()
      const pending = g.complete()
      await nextTick()
      expect(g.busy.value).toBe(true)
      release(view(null))
      await pending
      expect(g.busy.value).toBe(false)

      api.sendStepEvent.mockRejectedValue(new Error('x'))
      await g.complete()
      expect(g.busy.value).toBe(false)
    })

    it('reset - oublie l’issue de l’étape précédente', async () => {
      api.sendStepEvent.mockResolvedValue(view({ stepId: 35, type: 'LEITNER', resourceId: 9 }))
      const g = useIt()
      await g.complete()
      g.reset()
      expect(g.finished.value).toBe(false)
      expect(g.nextActivity.value).toBeNull()
    })

    it('runId et stepId - suivent la query quand l’étape change sans remonter la page', () => {
      const g = useIt()
      route.query.step = '35'
      expect(g.stepId.value).toBe(35)
      route.query.run = ''
      expect(g.isGuided.value).toBe(false)
    })

    it('complete et pause - annoncent le changement pour que le bandeau se recharge ; un refus ne l’annonce pas', async () => {
      const heard = vi.fn()
      window.addEventListener(GUIDED_CHANGE_EVENT, heard)
      const g = useIt()

      api.sendStepEvent.mockResolvedValue(view(null))
      await g.complete()
      expect(heard).toHaveBeenCalledTimes(1)

      api.pause.mockResolvedValue({ status: 200, data: {} })
      await g.pause()
      expect(heard).toHaveBeenCalledTimes(2)

      api.sendStepEvent.mockResolvedValue({ status: 409, data: { message: 'x' } })
      api.pause.mockResolvedValue({ status: 409, data: { message: 'x' } })
      await g.complete()
      await g.pause()
      expect(heard).toHaveBeenCalledTimes(2)
      window.removeEventListener(GUIDED_CHANGE_EVENT, heard)
    })

    it('pause - succès - appelle la route de pause du parcours', async () => {
      api.pause.mockResolvedValue({ status: 200, data: {} })
      expect(await useIt().pause()).toBe(true)
      expect(api.pause).toHaveBeenCalledWith(12)
    })

    it('pause - refus ou erreur - message affiché et résultat faux', async () => {
      api.pause.mockResolvedValue({ status: 409, data: { message: 'Transition impossible.' } })
      expect(await useIt().pause()).toBe(false)
      expect(notify).toHaveBeenCalledWith('Transition impossible.', 'error')
      api.pause.mockRejectedValue(new Error('x'))
      expect(await useIt().pause()).toBe(false)
      expect(notify).toHaveBeenCalledWith('Erreur lors de la mise en pause du parcours.', 'error')
    })
  })

  describe('goNext', () => {
    it('goNext - activité Leitner proposée - navigue vers la session du système avec run et step', async () => {
      api.sendStepEvent.mockResolvedValue(view({ stepId: 35, type: 'LEITNER', resourceId: 9 }))
      const g = useIt()
      await g.complete()
      await g.goNext()
      expect(router.push).toHaveBeenCalledWith({
        name: 'flashcardssession',
        params: { systemId: '9' },
        query: { run: '12', step: '35' },
      })
    })

    it('goNext - bilan proposé et page de bilan disponible - navigue vers le bilan', async () => {
      router.hasRoute.mockReturnValue(true)
      api.sendStepEvent.mockResolvedValue(view({ stepId: 40, type: 'SUMMARY', resourceId: null }))
      const g = useIt()
      await g.complete()
      await g.goNext()
      expect(router.push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '12' } })
    })

    it('goNext - bilan proposé mais page de bilan absente - retombe sur la liste des tâches', async () => {
      api.sendStepEvent.mockResolvedValue(view({ stepId: 40, type: 'SUMMARY', resourceId: null }))
      const g = useIt()
      await g.complete()
      await g.goNext()
      expect(router.push).toHaveBeenCalledWith({ name: 'todo' })
    })

    it('goNext - aucune activité proposée - retombe sur la liste des tâches', async () => {
      api.sendStepEvent.mockResolvedValue(view(null))
      const g = useIt()
      await g.complete()
      await g.goNext()
      expect(router.push).toHaveBeenCalledWith({ name: 'todo' })
    })
  })
})
