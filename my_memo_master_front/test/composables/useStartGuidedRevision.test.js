import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

const { router } = vi.hoisted(() => ({ router: { push: vi.fn() } }))
vi.mock('vue-router', () => ({ useRouter: () => router }))
vi.mock('@/helpers/adaptiveRevisionApi', () => ({ adaptiveRevisionApi: { listOpen: vi.fn() } }))

import { useStartGuidedRevision } from '@/composables/useStartGuidedRevision'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'
import { adaptiveRevisionApi } from '@/helpers/adaptiveRevisionApi'

const session = (extra = {}) => ({ id: 5, isDone: false, idSystem: 1, idTest: null, ...extra })

describe('useStartGuidedRevision', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  describe('canGuide', () => {
    it.each([
      [session(), true],
      [session({ idSystem: null, idTest: 3 }), true],
      [session({ idSystem: null, idTest: null }), false],
      [session({ isDone: true }), false],
      [null, false],
      [undefined, false],
    ])('canGuide - %j - %s', (value, expected) => {
      expect(useStartGuidedRevision().canGuide(value)).toBe(expected)
    })
  })

  describe('label', () => {
    it('label - sans parcours ouvert - « Commencer ma révision »', () => {
      expect(useStartGuidedRevision().label(session())).toBe('Commencer ma révision')
    })

    it('label - parcours ouvert pour cette séance - « Reprendre ma révision »', () => {
      useGuidedRevisionStore().openRuns = [{ runId: 12, revisionSessionId: 5, status: 'paused' }]
      const { label } = useStartGuidedRevision()
      expect(label(session())).toBe('Reprendre ma révision')
      expect(label(session({ id: 6 }))).toBe('Commencer ma révision')
    })
  })

  describe('launch', () => {
    it('launch - aucun parcours - ouvre l’écran de préparation de la séance', async () => {
      await useStartGuidedRevision().launch(session())
      expect(router.push).toHaveBeenCalledWith({ name: 'guided-revision-start', params: { sessionId: '5' } })
    })

    it('launch - parcours ouvert - reprend directement ce parcours', async () => {
      useGuidedRevisionStore().openRuns = [{ runId: 12, revisionSessionId: 5, status: 'active' }]
      await useStartGuidedRevision().launch(session())
      expect(router.push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '12' } })
    })
  })

  it('loadOpenRuns - charge les parcours ouverts dans le store', async () => {
    adaptiveRevisionApi.listOpen.mockResolvedValue({ status: 200, data: [{ runId: 12, revisionSessionId: 5, status: 'active' }] })
    await useStartGuidedRevision().loadOpenRuns()
    expect(useGuidedRevisionStore().openRunFor(5)).toMatchObject({ runId: 12 })
  })
})
