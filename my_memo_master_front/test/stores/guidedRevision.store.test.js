import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

const { api, notify } = vi.hoisted(() => ({
  api: { start: vi.fn(), startNow: vi.fn(), get: vi.fn(), heartbeat: vi.fn(), listOpen: vi.fn(), pause: vi.fn(), resume: vi.fn(), finish: vi.fn(), abandon: vi.fn(), sendStepEvent: vi.fn(), summary: vi.fn() },
  notify: vi.fn(),
}))
vi.mock('@/helpers/adaptiveRevisionApi', () => ({ adaptiveRevisionApi: api }))
vi.mock('@/helpers/notif', () => ({ notif: { notify } }))

import { useGuidedRevisionStore } from '@/stores/guidedRevision'

const view = (extra = {}) => ({
  runId: 12,
  version: 3,
  status: 'active',
  remainingSeconds: 600,
  nextActivity: { stepId: 34, type: 'LEITNER', resourceId: 1, reasonCode: 'DUE_CARDS', parameters: {} },
  ...extra,
})
const ok = (data, status = 200) => ({ status, data })

describe('useGuidedRevisionStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })
  afterEach(() => vi.useRealTimers())

  describe('startNow', () => {
    it('startNow - parcours créé (201) - mémorise la vue, sans séance à fournir', async () => {
      api.startNow.mockResolvedValue(ok({ ...view(), resumed: false }, 201))
      const store = useGuidedRevisionStore()

      const result = await store.startNow()

      expect(api.startNow).toHaveBeenCalledTimes(1)
      expect(result).toMatchObject({ resumed: false, run: { runId: 12 } })
      expect(store.run.runId).toBe(12)
      expect(store.loading).toBe(false)
    })

    it('startNow - aucune carte à réviser (400) - message du serveur affiché, résultat null', async () => {
      api.startNow.mockResolvedValue(ok({ message: 'Aucune carte à réviser maintenant.' }, 400))
      const store = useGuidedRevisionStore()

      expect(await store.startNow()).toBeNull()
      expect(notify).toHaveBeenCalledWith('Aucune carte à réviser maintenant.', 'error')
      expect(store.run).toBeNull()
    })
  })

  describe('start', () => {
    it('start - parcours créé (201) - mémorise la vue et indique qu’il est nouveau', async () => {
      api.start.mockResolvedValue(ok({ ...view(), resumed: false }, 201))
      const store = useGuidedRevisionStore()

      const result = await store.start(5, { allocatedSeconds: 900, chapterIsNew: true })

      expect(api.start).toHaveBeenCalledWith({ revisionSessionId: 5, allocatedSeconds: 900, chapterIsNew: true })
      expect(result).toMatchObject({ resumed: false, run: { runId: 12 } })
      expect(store.run.runId).toBe(12)
      expect(store.loading).toBe(false)
    })

    it('start - parcours déjà ouvert (200) - signale la reprise', async () => {
      api.start.mockResolvedValue(ok({ ...view(), resumed: true }))
      expect((await useGuidedRevisionStore().start(5)).resumed).toBe(true)
    })

    it('start - options absentes - n’envoie que la séance', async () => {
      api.start.mockResolvedValue(ok({ ...view(), resumed: false }, 201))
      await useGuidedRevisionStore().start(5, { chapterIsNew: false })
      expect(api.start).toHaveBeenCalledWith({ revisionSessionId: 5 })
    })

    it('start - refus du serveur - message affiché, aucun état conservé, résultat null', async () => {
      api.start.mockResolvedValue(ok({ message: 'Séance de révision introuvable.' }, 404))
      const store = useGuidedRevisionStore()

      expect(await store.start(5)).toBeNull()
      expect(notify).toHaveBeenCalledWith('Séance de révision introuvable.', 'error')
      expect(store.run).toBeNull()
      expect(store.loading).toBe(false)
    })

    it('start - erreur réseau - message générique, sans lever d’exception', async () => {
      api.start.mockRejectedValue(new Error('réseau'))
      expect(await useGuidedRevisionStore().start(5)).toBeNull()
      expect(notify).toHaveBeenCalledWith('Erreur lors du démarrage de la révision.', 'error')
    })
  })

  describe('load et getters', () => {
    it('load - succès - charge la vue ; échec - retourne false avec le message du serveur', async () => {
      const store = useGuidedRevisionStore()
      api.get.mockResolvedValueOnce(ok(view()))
      expect(await store.load(12)).toBe(true)
      expect(store.isActive).toBe(true)
      expect(store.current.stepId).toBe(34)

      api.get.mockResolvedValueOnce(ok({ message: 'Parcours de révision introuvable.' }, 404))
      expect(await store.load(99)).toBe(false)
      expect(notify).toHaveBeenCalledWith('Parcours de révision introuvable.', 'error')
    })

    it.each([
      ['active', { isActive: true, isPaused: false, isTerminal: false }],
      ['paused', { isActive: false, isPaused: true, isTerminal: false }],
      ['completed', { isActive: false, isPaused: false, isTerminal: true }],
      ['abandoned', { isActive: false, isPaused: false, isTerminal: true }],
    ])('statut %s - getters', (status, expected) => {
      const store = useGuidedRevisionStore()
      store.applyView(view({ status }))
      expect({ isActive: store.isActive, isPaused: store.isPaused, isTerminal: store.isTerminal }).toEqual(expected)
    })

    it('current - parcours sans activité proposée - null', () => {
      const store = useGuidedRevisionStore()
      store.applyView(view({ nextActivity: null }))
      expect(store.current).toBeNull()
    })
  })

  describe('temps restant', () => {
    it('remainingNow - parcours actif - décompte depuis la réception de la vue, sans passer sous zéro', () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-12-03T10:00:00Z'))
      const store = useGuidedRevisionStore()
      store.applyView(view({ remainingSeconds: 100 }))

      expect(store.remainingNow(Date.now())).toBe(100)
      expect(store.remainingNow(Date.now() + 30_000)).toBe(70)
      expect(store.remainingNow(Date.now() + 500_000)).toBe(0)
    })

    it('remainingNow - horloge d’écran en retard sur la réception de la vue - jamais plus que le temps annoncé', () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2026-12-03T10:00:00Z'))
      const store = useGuidedRevisionStore()
      const before = Date.now() - 800
      store.applyView(view({ remainingSeconds: 600 }))
      expect(store.remainingNow(before)).toBe(600)
    })

    it('remainingNow - parcours en pause - le temps ne décompte pas', () => {
      const store = useGuidedRevisionStore()
      store.applyView(view({ status: 'paused', remainingSeconds: 100 }))
      expect(store.remainingNow(Date.now() + 60_000)).toBe(100)
    })

    it('remainingNow - aucun parcours - 0', () => {
      expect(useGuidedRevisionStore().remainingNow()).toBe(0)
    })
  })

  describe('heartbeat (signe de vie)', () => {
    it('le serveur a mis le parcours en pause pour inactivité - la vue locale suit', async () => {
      const store = useGuidedRevisionStore()
      store.applyView(view())
      api.heartbeat.mockResolvedValue(ok(view({ status: 'paused', nextActivity: null, version: 4 })))
      await store.heartbeat()
      expect(api.heartbeat).toHaveBeenCalledWith(12)
      expect(store.isPaused).toBe(true)
    })

    it('parcours toujours actif - la vue locale n’est pas remplacée (pas de recalcul du décompte)', async () => {
      const store = useGuidedRevisionStore()
      store.applyView(view())
      const at = store.snapshotAt
      api.heartbeat.mockResolvedValue(ok(view({ remainingSeconds: 590 })))
      await store.heartbeat()
      expect(store.snapshotAt).toBe(at)
    })

    it('réponse qui n’est pas la vue de ce parcours (corps vide, autre parcours) - ignorée, l’état affiché est conservé', async () => {
      const store = useGuidedRevisionStore()
      store.applyView(view())
      for (const body of [{ data: [] }, [], null, view({ runId: 99, status: 'paused' }), { message: 'erreur' }]) {
        api.heartbeat.mockResolvedValue(ok(body))
        await store.heartbeat()
        expect(store.run.runId).toBe(12)
        expect(store.isActive).toBe(true)
      }
    })

    it('parcours en pause ou absent - aucun appel ; erreur réseau - silencieuse', async () => {
      const store = useGuidedRevisionStore()
      await store.heartbeat()
      store.applyView(view({ status: 'paused' }))
      await store.heartbeat()
      expect(api.heartbeat).not.toHaveBeenCalled()
      store.applyView(view())
      api.heartbeat.mockRejectedValue(new Error('réseau'))
      await expect(store.heartbeat()).resolves.toBeUndefined()
      expect(notify).not.toHaveBeenCalled()
    })
  })

  describe('transitions', () => {
    const loaded = () => {
      const store = useGuidedRevisionStore()
      store.applyView(view())
      return store
    }

    it('pause - envoie la version connue et met à jour la vue', async () => {
      const store = loaded()
      api.pause.mockResolvedValue(ok(view({ status: 'paused', version: 4, nextActivity: null })))

      expect(await store.pause()).toBe(true)
      expect(api.pause).toHaveBeenCalledWith(12, { expectedVersion: 3 })
      expect(store.isPaused).toBe(true)
    })

    it('resume - envoie la version connue', async () => {
      const store = loaded()
      api.resume.mockResolvedValue(ok(view({ version: 5 })))
      expect(await store.resume()).toBe(true)
      expect(api.resume).toHaveBeenCalledWith(12, { expectedVersion: 3 })
    })

    it('finish - transmet le motif ; par défaut « user_finished »', async () => {
      const store = loaded()
      api.finish.mockResolvedValue(ok(view({ status: 'completed', outcome: 'completed', nextActivity: null })))

      await store.finish()
      expect(api.finish).toHaveBeenLastCalledWith(12, { expectedVersion: 3, endReason: 'user_finished' })
      expect(store.isTerminal).toBe(true)

      await store.finish('time_limit')
      expect(api.finish).toHaveBeenLastCalledWith(12, { expectedVersion: 3, endReason: 'time_limit' })
    })

    it('abandon - envoie la version connue', async () => {
      const store = loaded()
      api.abandon.mockResolvedValue(ok(view({ status: 'abandoned' })))
      expect(await store.abandon()).toBe(true)
      expect(api.abandon).toHaveBeenCalledWith(12, { expectedVersion: 3 })
    })

    it('skipCurrent - passe l’étape courante avec la version connue', async () => {
      const store = loaded()
      api.sendStepEvent.mockResolvedValue(ok(view({ version: 4, nextActivity: { stepId: 35, type: 'SUMMARY', resourceId: null } })))

      expect(await store.skipCurrent()).toBe(true)
      expect(api.sendStepEvent).toHaveBeenCalledWith(12, 34, { event: 'skip', expectedVersion: 3 })
      expect(store.current.type).toBe('SUMMARY')
    })

    it('skipCurrent - aucune activité proposée - ne fait aucun appel', async () => {
      const store = useGuidedRevisionStore()
      store.applyView(view({ nextActivity: null }))
      expect(await store.skipCurrent()).toBe(false)
      expect(api.sendStepEvent).not.toHaveBeenCalled()
    })

    it('conflit de version (409) - resynchronise la vue avec l’état actuel et prévient', async () => {
      const store = loaded()
      api.pause.mockResolvedValue(ok({ message: 'Le parcours a été modifié, rechargez son état.', currentState: view({ version: 7, status: 'paused' }) }, 409))

      expect(await store.pause()).toBe(false)
      expect(store.run.version).toBe(7)
      expect(store.isPaused).toBe(true)
      expect(notify).toHaveBeenCalledWith('Le parcours a été modifié, rechargez son état.', 'error')
    })

    it('transition refusée sans état - vue inchangée et message du serveur', async () => {
      const store = loaded()
      api.finish.mockResolvedValue(ok({ message: 'Transition impossible.' }, 409))
      expect(await store.finish()).toBe(false)
      expect(store.run.version).toBe(3)
      expect(notify).toHaveBeenCalledWith('Transition impossible.', 'error')
    })
  })

  describe('parcours ouverts', () => {
    it('fetchOpenRuns - charge la liste ; openRunFor retrouve le parcours d’une séance', async () => {
      api.listOpen.mockResolvedValue(ok([{ runId: 12, revisionSessionId: 5, status: 'paused' }, { runId: 9, revisionSessionId: 2, status: 'active' }]))
      const store = useGuidedRevisionStore()

      await store.fetchOpenRuns()

      expect(store.openRunFor(5)).toEqual({ runId: 12, revisionSessionId: 5, status: 'paused' })
      expect(store.openRunFor(99)).toBeNull()
    })

    it('fetchOpenRuns - erreur ou réponse inattendue - liste vide, sans message d’erreur', async () => {
      const store = useGuidedRevisionStore()
      api.listOpen.mockRejectedValueOnce(new Error('x'))
      await store.fetchOpenRuns()
      expect(store.openRuns).toEqual([])
      api.listOpen.mockResolvedValueOnce(ok({ message: 'non' }, 500))
      await store.fetchOpenRuns()
      expect(store.openRuns).toEqual([])
      expect(notify).not.toHaveBeenCalled()
    })
  })

  describe('bilan et réinitialisation', () => {
    it('fetchSummary - succès - mémorise le bilan ; échec - false', async () => {
      const store = useGuidedRevisionStore()
      api.summary.mockResolvedValueOnce(ok({ runId: 12, outcome: 'completed' }))
      expect(await store.fetchSummary(12)).toBe(true)
      expect(store.summary.outcome).toBe('completed')
      api.summary.mockResolvedValueOnce(ok({ message: 'introuvable' }, 404))
      expect(await store.fetchSummary(99)).toBe(false)
    })

    it('reset - oublie le parcours et le bilan', () => {
      const store = useGuidedRevisionStore()
      store.applyView(view())
      store.summary = { runId: 12 }
      store.reset()
      expect(store.run).toBeNull()
      expect(store.summary).toBeNull()
    })
  })
})
