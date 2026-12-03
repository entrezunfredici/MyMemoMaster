// Point d'entrée « Commencer / Reprendre ma révision » de la to-do (C-07.08). Le reste du widget est couvert par
// TodoWidget.test.js.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRouter: () => ({ push }) }))

import TodoWidget from '@/components/TodoWidget.vue'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'

const TODAY = '2026-06-13'
vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`))

const session = (overrides = {}) => ({ id: 1, name: 'Révision Maths', date: TODAY, startTime: '09:00', isDone: false, idSystem: 4, idTest: null, ...overrides })

function mountWidget({ sessions = [], deadlines = [], openRuns = [] } = {}) {
  const wrapper = mount(TodoWidget, {
    global: {
      plugins: [
        createTestingPinia({
          createSpy: vi.fn,
          stubActions: true,
          initialState: {
            revisionSessions: { sessions, todaySessions: [], session: null },
            deadlines: { deadlines, deadline: null },
            guidedRevision: { openRuns },
          },
        }),
      ],
    },
  })
  return wrapper
}

describe('TodoWidget — parcours de révision adaptative', () => {
  beforeEach(() => vi.clearAllMocks())

  it('charge les parcours ouverts à l’affichage', async () => {
    mountWidget({ sessions: [session()] })
    await flushPromises()
    expect(useGuidedRevisionStore().fetchOpenRuns).toHaveBeenCalledTimes(1)
  })

  it('séance non faite avec un système lié - propose « Commencer ma révision »', () => {
    const wrapper = mountWidget({ sessions: [session()] })
    expect(wrapper.find('[data-testid="guided-start-1"]').text()).toBe('Commencer ma révision')
  })

  it('séance avec une série d’exercices seulement - propose aussi le parcours', () => {
    const wrapper = mountWidget({ sessions: [session({ idSystem: null, idTest: 3 })] })
    expect(wrapper.find('[data-testid="guided-start-1"]').exists()).toBe(true)
  })

  it('séance avec un parcours déjà ouvert - propose « Reprendre ma révision »', () => {
    const wrapper = mountWidget({ sessions: [session(), session({ id: 2, name: 'Autre' })], openRuns: [{ runId: 12, revisionSessionId: 1, status: 'paused' }] })
    expect(wrapper.find('[data-testid="guided-start-1"]').text()).toBe('Reprendre ma révision')
    expect(wrapper.find('[data-testid="guided-start-2"]').text()).toBe('Commencer ma révision')
  })

  it('séance sans ressource liée - aucun bouton (rien à orchestrer)', () => {
    const wrapper = mountWidget({ sessions: [session({ idSystem: null, idTest: null })] })
    expect(wrapper.find('[data-testid="guided-start-1"]').exists()).toBe(false)
  })

  it('séance terminée - aucun bouton', async () => {
    const wrapper = mountWidget({ sessions: [session({ isDone: true })] })
    await wrapper.findAll('.todo-tab').find((tab) => tab.text().includes('Terminé')).trigger('click')
    expect(wrapper.find('.todo-item').exists()).toBe(true)
    expect(wrapper.find('[data-testid="guided-start-1"]').exists()).toBe(false)
  })

  it('échéance - aucun bouton', () => {
    const wrapper = mountWidget({ deadlines: [{ id: 1, name: 'DM Physique', dueDate: TODAY, dueTime: '23:59' }] })
    expect(wrapper.find('.todo-item').exists()).toBe(true)
    expect(wrapper.find('[data-testid^="guided-start-"]').exists()).toBe(false)
  })

  it('clic sans parcours - ouvre l’écran de préparation de la séance', async () => {
    const wrapper = mountWidget({ sessions: [session({ id: 7 })] })
    await wrapper.find('[data-testid="guided-start-7"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'guided-revision-start', params: { sessionId: '7' } })
  })

  it('clic avec un parcours ouvert - reprend directement ce parcours', async () => {
    const wrapper = mountWidget({ sessions: [session({ id: 7 })], openRuns: [{ runId: 12, revisionSessionId: 7, status: 'active' }] })
    await wrapper.find('[data-testid="guided-start-7"]').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '12' } })
  })

  it('le bouton n’interfère pas avec la case à cocher de la séance', async () => {
    const wrapper = mountWidget({ sessions: [session()] })
    expect(wrapper.find('input.todo-check').exists()).toBe(true)
    await wrapper.find('[data-testid="guided-start-1"]').trigger('click')
    expect(wrapper.find('input.todo-check').element.checked).toBe(false)
  })
})
