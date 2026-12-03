import { describe, it, expect, vi, beforeEach } from 'vitest'

const { api } = vi.hoisted(() => ({ api: { get: vi.fn(), post: vi.fn() } }))
vi.mock('@/helpers/api', () => ({ api }))

import { adaptiveRevisionApi } from '@/helpers/adaptiveRevisionApi'

describe('adaptiveRevisionApi — routes du parcours de révision adaptative', () => {
  beforeEach(() => vi.clearAllMocks())

  it('démarrage et lectures', () => {
    adaptiveRevisionApi.start({ revisionSessionId: 3 })
    expect(api.post).toHaveBeenLastCalledWith('adaptive-revisions', { revisionSessionId: 3 })
    adaptiveRevisionApi.get(12)
    expect(api.get).toHaveBeenLastCalledWith('adaptive-revisions/12')
    adaptiveRevisionApi.summary(12)
    expect(api.get).toHaveBeenLastCalledWith('adaptive-revisions/12/summary')
  })

  it('parcours ouverts - GET sur la route de liste', () => {
    adaptiveRevisionApi.listOpen()
    expect(api.get).toHaveBeenLastCalledWith('adaptive-revisions/open')
  })

  it('événement d’étape - route, corps et délai étendu', () => {
    adaptiveRevisionApi.sendStepEvent(12, 34, { event: 'complete', resultReference: 7 })
    expect(api.post).toHaveBeenLastCalledWith(
      'adaptive-revisions/12/steps/34/events',
      { event: 'complete', resultReference: 7 },
      { timeout: 30000 }
    )
  })

  it.each(['pause', 'resume', 'finish', 'abandon'])('%s - POST sur la route du parcours avec un corps vide par défaut', (action) => {
    adaptiveRevisionApi[action](12)
    expect(api.post).toHaveBeenLastCalledWith(`adaptive-revisions/12/${action}`, {})
  })

  it('clôture - transmet le motif et la version attendue', () => {
    adaptiveRevisionApi.finish(12, { endReason: 'time_limit', expectedVersion: 5 })
    expect(api.post).toHaveBeenLastCalledWith('adaptive-revisions/12/finish', { endReason: 'time_limit', expectedVersion: 5 })
  })
})
