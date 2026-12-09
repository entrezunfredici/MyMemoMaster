import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import CalendarProposalModalComponent from '@/components/calendar/CalendarProposalModalComponent.vue'
import { api } from '@/helpers/api'
import { useGuidedTourStore } from '@/stores/guidedTour'

vi.mock('@/helpers/api', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn() } }))

const preferences = { days: [1, 2], startTime: '18:00', endTime: '21:00', sessionMinutes: 30, maxPerDay: 1 }
const proposal = (date, name) => ({ date, startTime: '18:00', endTime: '18:30', idSystem: 1, name, cards: 12, exam: null })

// Les propositions reçoivent leur identifiant (`p1`, `p2`…) comme le fait le serveur, avec l'aperçu signé `planId`.
function mockApi(proposals, unplacedCards = 0, deferredCards = 0) {
  const identified = proposals.map((p, index) => ({ proposalId: `p${index + 1}`, ...p }))
  api.get.mockImplementation((url) =>
    Promise.resolve({
      status: 200,
      data: {
        data: url === 'planning/preferences' ? preferences : { planId: 'apercu-signe', proposals: identified, unplacedCards, deferredCards },
      },
    })
  )
}

const confirmed = (...ids) => ({ status: 201, data: { data: { sessions: ids.map((id) => ({ id })), replayed: false } } })
const confirmCalls = () => api.post.mock.calls.filter(([url]) => url === 'planning/confirm')

async function mountOpen() {
  const wrapper = mount(CalendarProposalModalComponent, { props: { open: true } })
  await flushPromises()
  return wrapper
}

describe('CalendarProposalModalComponent', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.post.mockResolvedValue(confirmed(1))
  })

  it('envoie la date et l’heure locales et n’enregistre rien à l’ouverture', async () => {
    mockApi([proposal('2026-11-30', 'Maths')])
    await mountOpen()
    const [, params] = api.get.mock.calls.find(([url]) => url === 'planning/proposals')
    expect(params.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(params.time).toMatch(/^\d{2}:\d{2}$/)
    expect(params.timeZone).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
    expect(api.post).not.toHaveBeenCalled()
  })

  it('confirme uniquement les séances cochées en une seule requête, puis se ferme', async () => {
    mockApi([proposal('2026-11-30', 'Maths'), proposal('2026-12-01', 'Histoire')])
    api.post.mockResolvedValue(confirmed(5))
    const wrapper = await mountOpen()

    await wrapper.find('.proposal-item input').setValue(false)
    await wrapper.find('.btn-submit').trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post).toHaveBeenCalledWith('planning/confirm', {
      planId: 'apercu-signe',
      selectedProposalIds: ['p2'],
      idempotencyKey: expect.stringMatching(/^[A-Za-z0-9_-]{8,64}$/),
    })
    expect(wrapper.emitted('created')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('parcours guidé actif — valider des séances proposées valide l’étape de planification', async () => {
    mockApi([proposal('2026-11-30', 'Maths'), proposal('2026-12-01', 'Histoire')])
    api.post.mockResolvedValue(confirmed(7, 8))
    const tour = useGuidedTourStore()
    tour.start()
    tour.stepIndex = 3
    const wrapper = await mountOpen()

    await wrapper.find('.btn-submit').trigger('click')
    await flushPromises()

    expect(tour.links.revisionSessionId).toBe(8)
    expect(tour.currentStepDone).toBe(true)
  })

  it('parcours guidé inactif — aucun lien enregistré', async () => {
    mockApi([proposal('2026-11-30', 'Maths')])
    const tour = useGuidedTourStore()
    const wrapper = await mountOpen()

    await wrapper.find('.btn-submit').trigger('click')
    await flushPromises()

    expect(tour.links.revisionSessionId).toBeNull()
  })

  it('erreur serveur — message, aucune séance ajoutée, l’étape n’est pas validée, la fenêtre reste ouverte', async () => {
    mockApi([proposal('2026-11-30', 'Maths')])
    api.post.mockResolvedValue({ status: 500, data: { message: 'Erreur lors de la confirmation du plan de révision.' } })
    const tour = useGuidedTourStore()
    tour.start()
    tour.stepIndex = 3
    const wrapper = await mountOpen()

    await wrapper.find('.btn-submit').trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').text()).toContain('Erreur lors de la confirmation')
    expect(tour.links.revisionSessionId).toBeNull()
    expect(wrapper.emitted('close')).toBeUndefined()
    expect(wrapper.findAll('.proposal-item')).toHaveLength(1)
  })

  it('conflit (409) — rien n’est créé, le diagnostic est affiché créneau par créneau et le plan peut être recalculé', async () => {
    mockApi([proposal('2026-11-30', 'Maths'), proposal('2026-12-01', 'Histoire')])
    api.post.mockResolvedValue({
      status: 409,
      data: {
        message: "Le plan n'est plus applicable : recalculez-le ou retirez les créneaux concernés.",
        conflicts: [{ proposalId: 'p1', reason: 'COURSE_OVERLAP', message: 'Ce créneau chevauche un cours de votre calendrier.' }],
      },
    })
    const wrapper = await mountOpen()

    await wrapper.find('.btn-submit').trigger('click')
    await flushPromises()

    const alert = wrapper.find('[role="alert"]')
    expect(alert.text()).toContain("n'est plus applicable")
    expect(alert.text()).toContain('Maths')
    expect(alert.text()).toContain('chevauche un cours')
    expect(wrapper.findAll('.proposal-item')).toHaveLength(2) // la liste est conservée, rien n'a été créé
    expect(wrapper.emitted('close')).toBeUndefined()

    api.get.mockClear()
    await alert.find('button').trigger('click')
    await flushPromises()

    expect(api.get).toHaveBeenCalledWith('planning/proposals', expect.any(Object))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('renvoi du même contenu — même clé d’idempotence ; sélection modifiée — nouvelle clé', async () => {
    mockApi([proposal('2026-11-30', 'Maths'), proposal('2026-12-01', 'Histoire')])
    api.post.mockResolvedValue({ status: 500, data: {} })
    const wrapper = await mountOpen()

    await wrapper.find('.btn-submit').trigger('click')
    await flushPromises()
    await wrapper.find('.btn-submit').trigger('click')
    await flushPromises()
    await wrapper.find('.proposal-item input').setValue(false)
    await wrapper.find('.btn-submit').trigger('click')
    await flushPromises()

    const [first, second, third] = confirmCalls().map(([, body]) => body)
    expect(second.idempotencyKey).toBe(first.idempotencyKey)
    expect(third.selectedProposalIds).toEqual(['p2'])
    expect(third.idempotencyKey).not.toBe(first.idempotencyKey)
  })

  it('aucune proposition — message et bouton désactivé', async () => {
    mockApi([], 5)
    const wrapper = await mountOpen()
    expect(wrapper.text()).toContain('Aucune séance à planifier')
    expect(wrapper.text()).toContain('5 cartes sans créneau')
    expect(wrapper.find('.btn-submit').element.disabled).toBe(true)
  })

  it('échec du calcul — message d’erreur et nouvel essai, pas confondu avec un plan vide', async () => {
    api.get.mockImplementation((url) =>
      url === 'planning/preferences'
        ? Promise.resolve({ status: 200, data: { data: preferences } })
        : Promise.resolve({ status: 500, data: { message: 'Erreur serveur.' } })
    )
    const wrapper = await mountOpen()

    expect(wrapper.find('[role="alert"]').text()).toContain('n\'a pas pu être calculé')
    expect(wrapper.text()).not.toContain('Aucune séance à planifier')

    mockApi([proposal('2026-11-30', 'Maths')])
    await wrapper.find('[role="alert"] button').trigger('click')
    await flushPromises()

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Maths')
  })

  it('affiche l’heure de l’échéance quand elle est connue', async () => {
    const withExam = { ...proposal('2026-11-30', 'Maths'), exam: { name: 'DS maths', dueDate: '2026-11-30', dueTime: '19:00' } }
    mockApi([withExam])
    const wrapper = await mountOpen()
    expect(wrapper.text()).toContain('à 19:00')
  })

  it('explique que les cartes d’une matière maîtrisée sont regroupées pour plus tard', async () => {
    mockApi([proposal('2026-11-30', 'Maths')], 0, 6)
    const wrapper = await mountOpen()
    expect(wrapper.text()).toContain('seront proposées plus tard')
    expect(wrapper.text()).not.toContain('sans créneau')
  })

  it('enregistrer les disponibilités recalcule les propositions', async () => {
    mockApi([])
    api.put.mockResolvedValue({ status: 200, data: { data: preferences } })
    const wrapper = await mountOpen()
    api.get.mockClear()

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(api.put).toHaveBeenCalledWith('planning/preferences', preferences)
    expect(api.get).toHaveBeenCalledWith('planning/proposals', expect.any(Object))
  })
})
