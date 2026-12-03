// Exercice dans un parcours de révision adaptative (?run=&step=, C-07.06). Le mode libre est couvert par
// ExerciseDetailPage.test.js ; ici, seul ce que le parcours ajoute.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'
import { setActivePinia } from 'pinia'
import ExerciseDetailPage from '@/pages/ExerciseDetailPage.vue'
import { useTestStore } from '@/stores/tests'
import { useTestResultStore } from '@/stores/testResults'

const { mockPush, mockHasRoute, state, api, notify } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockHasRoute: vi.fn(),
  state: { route: { params: { id: '1' }, query: {} } },
  api: { sendStepEvent: vi.fn(), pause: vi.fn() },
  notify: vi.fn(),
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useRouter: () => ({ push: mockPush, hasRoute: mockHasRoute }), useRoute: () => state.route }
})
vi.mock('@/helpers/adaptiveRevisionApi', () => ({ adaptiveRevisionApi: api }))
vi.mock('@/helpers/notif', () => ({ notif: { notify } }))

const TEST = {
  testId: 1,
  name: 'Série liée',
  subjectId: 1,
  subject: { name: 'Histoire' },
  question: [{ idQuestion: 1, type: 'open', statement: 'Capitale de la France ?', content: { correct_answer: 'Paris' } }],
}
const SUBMIT_RESULT = { score: 1, total: 1, resultId: 77, results: [{ questionId: 1, correct: true, correctAnswer: 'Paris', explanation: null }] }
const stepView = (activity) => ({ status: 200, data: { runId: 12, version: 2, status: 'active', nextActivity: activity } })

async function mountPage(query) {
  state.route = { params: { id: '1' }, query }
  const pinia = createTestingPinia({
    createSpy: vi.fn,
    stubActions: true,
    initialState: { tests: { test: TEST, tests: [] }, testResults: { results: [], history: [] } },
  })
  setActivePinia(pinia)
  useTestStore().fetchTestById.mockResolvedValue(true)
  useTestResultStore().fetchByTest.mockResolvedValue(true)
  useTestResultStore().submitTest.mockResolvedValue(SUBMIT_RESULT)

  const wrapper = mount(ExerciseDetailPage, { global: { plugins: [pinia], stubs: { RouterLink: { template: '<a><slot /></a>' } } } })
  await flushPromises()
  return wrapper
}

const submitQuiz = async (wrapper) => {
  await wrapper.find('textarea').setValue('Paris')
  await wrapper.findAll('button').find((b) => b.text().includes('Vérifier'))?.trigger('click')
  await flushPromises()
}

describe('ExerciseDetailPage — parcours de révision adaptative', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    mockHasRoute.mockReturnValue(false)
    api.sendStepEvent.mockResolvedValue(stepView({ stepId: 34, type: 'EXERCISE', resourceId: 1, parameters: {} }))
  })

  it('parcours - démarre l’étape côté serveur avant d’afficher le quiz', async () => {
    const wrapper = await mountPage({ run: '12', step: '34' })

    expect(api.sendStepEvent).toHaveBeenCalledWith(12, 34, { event: 'start' })
    expect(wrapper.text()).toContain('Capitale de la France ?')
    expect(wrapper.find('[data-testid="guided-next"]').exists()).toBe(false)
  })

  it('mode libre - aucun appel au parcours et aucun bouton « Activité suivante »', async () => {
    const wrapper = await mountPage({})
    await submitQuiz(wrapper)

    expect(api.sendStepEvent).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="guided-next"]').exists()).toBe(false)
  })

  it('étape refusée par le serveur - affiche l’indisponibilité à la place du quiz', async () => {
    api.sendStepEvent.mockResolvedValue({ status: 409, data: { message: "Le parcours n'est pas actif." } })
    const wrapper = await mountPage({ run: '12', step: '34' })

    const blocked = wrapper.find('[data-testid="guided-blocked"]')
    expect(blocked.exists()).toBe(true)
    expect(blocked.attributes('role')).toBe('status')
    expect(wrapper.text()).not.toContain('Capitale de la France ?')
    expect(notify).toHaveBeenCalledWith("Le parcours n'est pas actif.", 'error')
  })

  it('résultats affichés - propose « Activité suivante » ; avant, le bouton n’existe pas', async () => {
    const wrapper = await mountPage({ run: '12', step: '34' })
    expect(wrapper.find('[data-testid="guided-next"]').exists()).toBe(false)

    await submitQuiz(wrapper)

    expect(wrapper.find('[data-testid="guided-next"]').text()).toBe('Activité suivante')
  })

  it('« Activité suivante » - termine l’étape avec le résultat réellement enregistré puis suit la suite', async () => {
    const wrapper = await mountPage({ run: '12', step: '34' })
    await submitQuiz(wrapper)
    api.sendStepEvent.mockResolvedValue(stepView({ stepId: 40, type: 'SUMMARY', resourceId: null, parameters: {} }))

    await wrapper.find('[data-testid="guided-next"]').trigger('click')
    await flushPromises()

    expect(api.sendStepEvent).toHaveBeenLastCalledWith(12, 34, { event: 'complete', resultReference: 77 })
    // La page de bilan n'existe pas encore (C-07.08) : repli sur la liste des tâches.
    expect(mockPush).toHaveBeenCalledWith({ name: 'todo' })
  })

  it('nouvel essai avant de continuer - le résultat transmis est le dernier enregistré', async () => {
    const wrapper = await mountPage({ run: '12', step: '34' })
    await submitQuiz(wrapper)
    useTestResultStore().submitTest.mockResolvedValue({ ...SUBMIT_RESULT, resultId: 88 })
    await wrapper.findAll('button').find((b) => b.text().includes('Recommencer'))?.trigger('click')
    await flushPromises()
    await submitQuiz(wrapper)

    await wrapper.find('[data-testid="guided-next"]').trigger('click')
    await flushPromises()

    expect(api.sendStepEvent).toHaveBeenLastCalledWith(12, 34, { event: 'complete', resultReference: 88 })
  })

  it('résultat refusé par le serveur - on reste sur les résultats, sans navigation', async () => {
    const wrapper = await mountPage({ run: '12', step: '34' })
    await submitQuiz(wrapper)
    api.sendStepEvent.mockResolvedValue({ status: 400, data: { message: "Résultat d'exercice introuvable ou non associé à cette étape." } })

    await wrapper.find('[data-testid="guided-next"]').trigger('click')
    await flushPromises()

    expect(mockPush).not.toHaveBeenCalled()
    expect(notify).toHaveBeenCalledWith("Résultat d'exercice introuvable ou non associé à cette étape.", 'error')
    expect(wrapper.find('[data-testid="guided-next"]').exists()).toBe(true)
  })
})
