import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import CalendarMonthComponent from '@/components/calendar/CalendarMonthComponent.vue'

const noel = { label: 'Noël', startDate: '2026-12-19', endDate: '2027-01-03' }

function mountMonth(props = {}) {
  return mount(CalendarMonthComponent, {
    props: {
      year: 2026,
      month: 11, // décembre
      trailingDays: 3,
      isToday: () => false,
      isWeekend: (y, m, d) => d === 5 || d === 6, // samedi 5 et dimanche 6 décembre 2026
      isSelected: () => false,
      getEvents: (y, m, d) => (d === 21 ? [{ label: 'Maths', color: 'blue' }] : []),
      ...props,
    },
  })
}

const cell = (wrapper, day) =>
  wrapper.findAll('.month-day-cell:not(.other-month)')[day - 1]

describe('CalendarMonthComponent — vacances', () => {
  const holidayOn = (y, m, d) => (m === 11 && d >= 19 ? noel : undefined)

  it('teinte les jours de vacances comme les week-ends', () => {
    const wrapper = mountMonth({ holidayOn })
    expect(cell(wrapper, 5).classes()).toContain('weekend') // week-end
    expect(cell(wrapper, 18).classes()).not.toContain('weekend') // veille des vacances
    expect(cell(wrapper, 19).classes()).toContain('weekend') // premier jour de vacances
    expect(cell(wrapper, 25).classes()).toContain('weekend')
  })

  it('annonce les vacances dans le nom accessible du jour, avec les événements', () => {
    const wrapper = mountMonth({ holidayOn })
    expect(cell(wrapper, 18).attributes('aria-label')).toBe('18 Décembre 2026')
    expect(cell(wrapper, 20).attributes('aria-label')).toBe('20 Décembre 2026, vacances (Noël)')
    expect(cell(wrapper, 21).attributes('aria-label')).toBe('21 Décembre 2026, vacances (Noël), 1 événement')
  })

  it('sans information de vacances : rien ne change', () => {
    const wrapper = mountMonth()
    expect(cell(wrapper, 20).classes()).not.toContain('weekend')
    expect(cell(wrapper, 20).attributes('aria-label')).toBe('20 Décembre 2026')
  })
})
