import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { setActivePinia, createPinia } from 'pinia'
import CalendarAgendaComponent from '@/components/calendar/CalendarAgendaComponent.vue'
import { usePlanningStore } from '@/stores/planning'

function mountWithToday(today) {
  usePlanningStore().priorities = { overdue: [], today, upcoming: [] }
  return mount(CalendarAgendaComponent, { global: { stubs: { TodoWidget: true } } })
}

const deck = { type: 'leitner', systemId: 1, name: 'Maths', cardsDue: 4 }

describe('CalendarAgendaComponent — priorité d’examen', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('paquet relié à un examen — affiche l’examen et le délai', () => {
    const wrapper = mountWithToday([{ ...deck, exam: { name: 'DS algèbre', daysUntil: 3 } }])
    expect(wrapper.find('.agenda-exam').text()).toBe('DS algèbre dans 3 j')
  })

  it('examen le jour même — affiche « aujourd’hui »', () => {
    const wrapper = mountWithToday([{ ...deck, exam: { name: 'DS algèbre', daysUntil: 0 } }])
    expect(wrapper.find('.agenda-exam').text()).toBe("DS algèbre aujourd'hui")
  })

  it('paquet sans examen — aucune mention', () => {
    const wrapper = mountWithToday([{ ...deck, exam: null }])
    expect(wrapper.find('.agenda-exam').exists()).toBe(false)
    expect(wrapper.find('.agenda-name').text()).toBe('Maths (4)')
  })
})
