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

function mockApi(proposals, unplacedCards = 0, deferredCards = 0) {
  api.get.mockImplementation((url) =>
    Promise.resolve({
      status: 200,
      data: { data: url === 'planning/preferences' ? preferences : { proposals, unplacedCards, deferredCards } },
    })
  )
}

async function mountOpen() {
  const wrapper = mount(CalendarProposalModalComponent, { props: { open: true } })
  await flushPromises()
  return wrapper
}

describe('CalendarProposalModalComponent', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.post.mockResolvedValue({ status: 201, data: { data: { id: 1 } } })
  })

  it('envoie la date et l’heure locales et n’enregistre rien à l’ouverture', async () => {
    mockApi([proposal('2026-11-30', 'Maths')])
    await mountOpen()
    const [, params] = api.get.mock.calls.find(([url]) => url === 'planning/proposals')
    expect(params.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(params.time).toMatch(/^\d{2}:\d{2}$/)
    expect(api.post).not.toHaveBeenCalled()
  })

  it('crée uniquement les séances cochées puis se ferme', async () => {
    mockApi([proposal('2026-11-30', 'Maths'), proposal('2026-12-01', 'Histoire')])
    const wrapper = await mountOpen()

    await wrapper.find('.proposal-item input').setValue(false)
    await wrapper.find('.btn-submit').trigger('click')
    await flushPromises()

    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post).toHaveBeenCalledWith('revision-sessions', {
      name: 'Histoire', date: '2026-12-01', startTime: '18:00', endTime: '18:30', idSystem: 1,
    })
    expect(wrapper.emitted('created')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('parcours guidé actif — valider des séances proposées valide l’étape de planification', async () => {
    mockApi([proposal('2026-11-30', 'Maths'), proposal('2026-12-01', 'Histoire')])
    api.post
      .mockResolvedValueOnce({ status: 201, data: { data: { id: 7 } } })
      .mockResolvedValueOnce({ status: 201, data: { data: { id: 8 } } })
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

  it('échec complet de la création — l’étape n’est pas validée', async () => {
    mockApi([proposal('2026-11-30', 'Maths')])
    api.post.mockResolvedValue({ status: 500, data: {} })
    const tour = useGuidedTourStore()
    tour.start()
    tour.stepIndex = 3
    const wrapper = await mountOpen()

    await wrapper.find('.btn-submit').trigger('click')
    await flushPromises()

    expect(tour.links.revisionSessionId).toBeNull()
  })

  it('échec en cours de route — garde seulement les séances non créées', async () => {
    mockApi([proposal('2026-11-30', 'Maths'), proposal('2026-12-01', 'Histoire')])
    api.post.mockResolvedValueOnce({ status: 201, data: { data: { id: 1 } } }).mockResolvedValueOnce({ status: 500, data: {} })
    const wrapper = await mountOpen()

    await wrapper.find('.btn-submit').trigger('click')
    await flushPromises()

    expect(wrapper.findAll('.proposal-item')).toHaveLength(1)
    expect(wrapper.find('.proposal-item').text()).toContain('Histoire')
    expect(wrapper.emitted('close')).toBeUndefined()
  })

  it('aucune proposition — message et bouton désactivé', async () => {
    mockApi([], 5)
    const wrapper = await mountOpen()
    expect(wrapper.text()).toContain('Aucune séance à planifier')
    expect(wrapper.text()).toContain('5 cartes sans créneau')
    expect(wrapper.find('.btn-submit').element.disabled).toBe(true)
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
