// Point d'entrée « Commencer / Reprendre ma révision » de la fiche d'une séance du calendrier (C-07.08). Le « Lancer la
// session » existant (outil en mode libre) est conservé : les outils restent accessibles directement.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRouter: () => ({ push }) }))

import CalendarEventModalComponent from '@/components/calendar/CalendarEventModalComponent.vue'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'

const session = (overrides = {}) => ({
  id: 5,
  name: 'Révision de cinématique',
  date: '2026-12-03',
  startTime: '09:00:00',
  endTime: '09:30:00',
  isDone: false,
  idSystem: 1,
  idTest: null,
  leitnerSystem: { idSystem: 1, name: 'Cinématique' },
  ...overrides,
})
const revisionEvent = (overrides = {}) => ({ type: 'revision', id: 5, label: 'Révision de cinématique', session: session(overrides) })

function mountModal(event, openRuns = []) {
  return mount(CalendarEventModalComponent, {
    props: { event },
    global: {
      plugins: [createTestingPinia({ createSpy: vi.fn, stubActions: true, initialState: { guidedRevision: { openRuns } } })],
      stubs: { ReminderWidget: true, Transition: false },
    },
  })
}

const guidedButton = (wrapper) => wrapper.find('[data-testid="guided-start"]')
const launchButton = (wrapper) => wrapper.findAll('button').find((b) => b.text() === 'Lancer la session')

describe('CalendarEventModalComponent — parcours de révision adaptative', () => {
  beforeEach(() => vi.clearAllMocks())

  it('charge les parcours ouverts à l’affichage', async () => {
    mountModal(revisionEvent())
    await flushPromises()
    expect(useGuidedRevisionStore().fetchOpenRuns).toHaveBeenCalledTimes(1)
  })

  it('séance non faite avec un système - propose « Commencer ma révision » en plus de « Lancer la session »', () => {
    const wrapper = mountModal(revisionEvent())
    expect(guidedButton(wrapper).text()).toBe('Commencer ma révision')
    expect(launchButton(wrapper).exists()).toBe(true)
  })

  it('parcours ouvert - propose « Reprendre ma révision »', () => {
    const wrapper = mountModal(revisionEvent(), [{ runId: 12, revisionSessionId: 5, status: 'paused' }])
    expect(guidedButton(wrapper).text()).toBe('Reprendre ma révision')
  })

  it('clic sans parcours - ouvre l’écran de préparation', async () => {
    const wrapper = mountModal(revisionEvent())
    await guidedButton(wrapper).trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'guided-revision-start', params: { sessionId: '5' } })
  })

  it('clic avec parcours ouvert - reprend ce parcours', async () => {
    const wrapper = mountModal(revisionEvent(), [{ runId: 12, revisionSessionId: 5, status: 'active' }])
    await guidedButton(wrapper).trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '12' } })
  })

  it('« Lancer la session » reste le lancement direct en mode libre', async () => {
    const wrapper = mountModal(revisionEvent())
    await launchButton(wrapper).trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'flashcardssession', params: { systemId: 1 } })
  })

  it('séance terminée - pas de parcours, mais le lancement direct reste disponible', () => {
    const wrapper = mountModal(revisionEvent({ isDone: true }))
    expect(guidedButton(wrapper).exists()).toBe(false)
    expect(launchButton(wrapper).exists()).toBe(true)
  })

  it('séance sans système ni série - aucun bouton de lancement', () => {
    const wrapper = mountModal(revisionEvent({ idSystem: null, idTest: null, leitnerSystem: null }))
    expect(guidedButton(wrapper).exists()).toBe(false)
    expect(launchButton(wrapper)).toBeUndefined()
  })

  it('séance avec une série d’exercices seulement - propose le parcours', () => {
    const wrapper = mountModal(revisionEvent({ idSystem: null, idTest: 3, leitnerSystem: null }))
    expect(guidedButton(wrapper).exists()).toBe(true)
  })

  it('événement qui n’est pas une séance de révision - aucun bouton de parcours', () => {
    const wrapper = mountModal({ type: 'deadline', id: 9, label: 'DM' })
    expect(guidedButton(wrapper).exists()).toBe(false)
  })
})
