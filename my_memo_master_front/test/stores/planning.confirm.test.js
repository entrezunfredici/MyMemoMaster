import { describe, it, expect, vi, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { usePlanningStore } from '@/stores/planning'
import { useRevisionSessionStore } from '@/stores/revisionSessions'
import { api } from '@/helpers/api'

vi.mock('@/helpers/api', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn() } }))

const body = { planId: 'apercu', selectedProposalIds: ['p1'], idempotencyKey: 'cle-unique-0001' }

describe('planning store — confirmPlan', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('201 — rend les séances créées', async () => {
    api.post.mockResolvedValue({ status: 201, data: { data: { sessions: [{ id: 1 }], replayed: false } } })
    expect(await usePlanningStore().confirmPlan(body)).toEqual({ ok: true, sessions: [{ id: 1 }], replayed: false })
    expect(api.post).toHaveBeenCalledWith('planning/confirm', body)
  })

  it('200 — un renvoi retrouve les séances déjà enregistrées', async () => {
    api.post.mockResolvedValue({ status: 200, data: { data: { sessions: [{ id: 1 }], replayed: true } } })
    expect(await usePlanningStore().confirmPlan(body)).toMatchObject({ ok: true, replayed: true })
  })

  it('409 — rend le message et le diagnostic des créneaux', async () => {
    const conflicts = [{ proposalId: 'p1', reason: 'SESSION_OVERLAP', message: 'Ce créneau chevauche une autre séance.' }]
    api.post.mockResolvedValue({ status: 409, data: { message: 'Plan inapplicable.', conflicts } })
    expect(await usePlanningStore().confirmPlan(body)).toEqual({ ok: false, status: 409, message: 'Plan inapplicable.', conflicts })
  })

  it('erreur réseau — échec sans diagnostic, sans exception', async () => {
    api.post.mockRejectedValue(new Error('réseau'))
    expect(await usePlanningStore().confirmPlan(body)).toEqual({
      ok: false,
      message: 'Erreur lors de la confirmation du plan de révision.',
      conflicts: [],
    })
  })
})

describe('revisionSessions store — addSessions', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('ajoute les séances sans doublon', () => {
    const store = useRevisionSessionStore()
    store.sessions = [{ id: 1 }]
    store.addSessions([{ id: 1 }, { id: 2 }])
    expect(store.sessions.map((s) => s.id)).toEqual([1, 2])
  })
})
