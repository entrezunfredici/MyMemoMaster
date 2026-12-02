import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import EtablissementHolidaysTab from '@/components/classroom/etablissement/EtablissementHolidaysTab.vue'
import { CONFIRM_ACTION_KEY } from '@/composables/useConfirmAction'
import { api } from '@/helpers/api'

vi.mock('@/helpers/api', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() } }))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn() } }))

const noel = { label: 'Noël', startDate: '2026-12-19', endDate: '2027-01-03' }
const zoneA = { id: 1, name: 'Zone A', zone: 'A', etablissementId: null, periods: [noel] }
const zoneB = { id: 2, name: 'Zone B', zone: 'B', etablissementId: null, periods: [] }
const interne = { id: 10, name: 'Calendrier interne', zone: null, etablissementId: 5, periods: [] }

const askConfirm = vi.fn()

function mockApi({ scheduleId = null, schedules = [zoneA, zoneB, interne] } = {}) {
  const schedule = schedules.find((s) => s.id === scheduleId) || null
  api.get.mockImplementation((url) =>
    Promise.resolve({
      status: 200,
      data: { data: url.endsWith('/holidays') ? { scheduleId, schedule } : schedules },
    })
  )
}

async function mountTab() {
  const wrapper = mount(EtablissementHolidaysTab, {
    props: { etabId: 5 },
    global: { provide: { [CONFIRM_ACTION_KEY]: askConfirm } },
  })
  await flushPromises()
  return wrapper
}

describe('EtablissementHolidaysTab', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('charge le choix et les plannings, officiels d’abord puis privés', async () => {
    mockApi()
    const wrapper = await mountTab()
    expect(api.get).toHaveBeenCalledWith('etablissements/5/holidays')
    expect(api.get).toHaveBeenCalledWith('holiday-schedules')
    const labels = wrapper.findAll('select option').map((o) => o.text())
    expect(labels).toEqual(['Aucune vacance', 'Zone A (officiel)', 'Zone B (officiel)', 'Calendrier interne'])
  })

  it('affiche les périodes du planning choisi', async () => {
    mockApi({ scheduleId: 1 })
    const wrapper = await mountTab()
    expect(wrapper.find('ul[aria-label="Périodes de vacances appliquées"]').text()).toContain('Noël : du 19/12/2026 au 03/01/2027')
  })

  it('signale un planning officiel pas encore synchronisé', async () => {
    mockApi({ scheduleId: 2 })
    const wrapper = await mountTab()
    expect(wrapper.text()).toContain('pas encore de dates')
  })

  it('enregistre le planning choisi, et null pour aucune vacance', async () => {
    mockApi({ scheduleId: 1 })
    api.put.mockResolvedValue({ status: 200, data: { data: { scheduleId: 2, schedule: zoneB } } })
    const wrapper = await mountTab()

    const save = wrapper.findAll('button').find((b) => b.text() === 'Enregistrer')
    expect(save.attributes('disabled')).toBeDefined()

    await wrapper.find('select').setValue(2)
    await save.trigger('click')
    expect(api.put).toHaveBeenCalledWith('etablissements/5/holidays', { scheduleId: 2 })
  })

  it('crée un planning propre et le propose au choix', async () => {
    mockApi()
    const created = { id: 11, name: 'Fermeture', zone: null, etablissementId: 5, periods: [] }
    api.post.mockResolvedValue({ status: 201, data: { data: created } })
    const wrapper = await mountTab()

    await wrapper.findAll('button').find((b) => b.text() === 'Créer un planning').trigger('click')
    await wrapper.find('form input[type="text"]').setValue('Fermeture')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(api.post).toHaveBeenCalledWith('holiday-schedules', { name: 'Fermeture', periods: [] })
    expect(wrapper.findAll('select option').map((o) => o.text())).toContain('Fermeture')
  })

  it('refuse une période incomplète ou inversée sans appeler l’API', async () => {
    mockApi()
    const wrapper = await mountTab()
    await wrapper.findAll('button').find((b) => b.text() === 'Créer un planning').trigger('click')
    await wrapper.find('form input[type="text"]').setValue('Test')
    await wrapper.findAll('button').find((b) => b.text() === 'Ajouter une période').trigger('click')

    await wrapper.find('form').trigger('submit')
    expect(wrapper.find('[role="alert"]').text()).toContain('nom, un début et une fin')

    const [label, start, end] = wrapper.findAll('form input').slice(1)
    await label.setValue('Stage')
    await start.setValue('2027-03-09')
    await end.setValue('2027-03-01')
    await wrapper.find('form').trigger('submit')
    expect(wrapper.find('[role="alert"]').text()).toContain('postérieure ou égale')
    expect(api.post).not.toHaveBeenCalled()
  })

  it('demande confirmation avant de supprimer un planning propre', async () => {
    mockApi()
    api.del.mockResolvedValue({ status: 200, data: {} })
    const wrapper = await mountTab()

    await wrapper.findAll('button').find((b) => b.text() === 'Supprimer').trigger('click')
    expect(api.del).not.toHaveBeenCalled()
    const [title, message, action] = askConfirm.mock.calls[0]
    expect(title).toBe('Supprimer le planning')
    expect(message).toContain('Calendrier interne')

    await action()
    expect(api.del).toHaveBeenCalledWith('holiday-schedules/10')
  })
})
