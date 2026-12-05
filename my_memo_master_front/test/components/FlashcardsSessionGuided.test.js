// Session Leitner dans un parcours de révision adaptative (C-07.06) : ?run=&step= dans l'URL. Le mode libre est
// couvert par FlashcardsSessionPage.test.js ; ici, seul ce que le parcours ajoute.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { reactive } from 'vue'
import { createTestingPinia } from '@pinia/testing'
import FlashcardsSessionPage from '@/pages/FlashcardsSessionPage.vue'
import { useLeitnerCardStore } from '@/stores/leitnerCards'
import { useLeitnerReviewSessionStore } from '@/stores/leitnerReviewSessions'

const { mockPush, mockHasRoute, state, api, notify } = vi.hoisted(() => ({
  mockPush: vi.fn(),
  mockHasRoute: vi.fn(),
  state: { route: null },
  api: { sendStepEvent: vi.fn(), pause: vi.fn() },
  notify: vi.fn(),
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, useRouter: () => ({ push: mockPush, hasRoute: mockHasRoute }), useRoute: () => state.route }
})
vi.mock('@/helpers/adaptiveRevisionApi', () => ({ adaptiveRevisionApi: api }))
vi.mock('@/helpers/notif', () => ({ notif: { notify } }))

const ButtonStub = {
  props: ['callback', 'disabled'],
  template: '<button :disabled="disabled" @click="callback?.()"><slot /></button>',
}

const card = (id) => ({
  idCard: id,
  idBox: 1,
  idQuestion: id,
  leitnerBox: { level: 1, idSystem: 1 },
  question: { statement: `Question numéro ${id}` },
})
const ALL_CARDS = [card(1), card(2), card(3)]

const stepView = (activity) => ({ status: 200, data: { runId: 12, version: 2, status: 'active', nextActivity: activity } })
const block = (cardIds) => ({ stepId: 34, type: 'LEITNER', resourceId: 1, parameters: cardIds ? { cardIds } : {} })

function mountSession(cards = ALL_CARDS) {
  return mount(FlashcardsSessionPage, {
    global: {
      plugins: [
        createTestingPinia({
          createSpy: vi.fn,
          stubActions: true,
          initialState: {
            leitnerCards: { dueCards: cards.map((c) => ({ ...c })), lastCorrection: null },
            leitnerSystems: { system: { idSystem: 1, name: 'Système Test' } },
            leitnerBoxes: { boxes: [{ idBox: 1, idSystem: 1, level: 1 }] },
          },
        }),
      ],
      components: { Button: ButtonStub },
    },
  })
}

const click = async (wrapper, label) => {
  await wrapper.findAll('button').find((b) => b.text().includes(label))?.trigger('click')
  await flushPromises()
}

// Corrige la carte affichée avec la réponse donnée.
const answerCurrent = async (wrapper, correct = true) => {
  const cardStore = useLeitnerCardStore()
  cardStore.submitResponse.mockImplementation(async () => {
    cardStore.lastCorrection = { success: correct, score: correct ? 0.9 : 0.1, correction: 'Paris', explanation: '', decision_zone: 'high' }
    return true
  })
  await wrapper.find('textarea').setValue('Paris')
  await click(wrapper, 'Valider')
}

describe('FlashcardsSessionPage — parcours de révision adaptative', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    state.route = reactive({ params: { systemId: '1' }, query: { run: '12', step: '34' } })
    mockHasRoute.mockReturnValue(false)
    api.sendStepEvent.mockResolvedValue(stepView(block([3, 1])))
    api.pause.mockResolvedValue({ status: 200, data: {} })
  })

  describe('démarrage', () => {
    it('démarre l’étape côté serveur puis ne propose que les cartes du bloc, dans son ordre', async () => {
      const wrapper = mountSession()
      await flushPromises()

      expect(api.sendStepEvent).toHaveBeenCalledWith(12, 34, { event: 'start' })
      expect(useLeitnerCardStore().dueCards.map((c) => c.idCard)).toEqual([3, 1])
      expect(wrapper.text()).toContain('Question numéro 3')
      expect(wrapper.text()).toContain('1 / 2')
    })

    it('bloc sans liste de cartes - garde toutes les cartes dues', async () => {
      api.sendStepEvent.mockResolvedValue(stepView(block(null)))
      mountSession()
      await flushPromises()

      expect(useLeitnerCardStore().dueCards).toHaveLength(3)
    })

    it('étape courante différente de celle de l’écran - garde toutes les cartes dues', async () => {
      api.sendStepEvent.mockResolvedValue(stepView({ ...block([3]), stepId: 99 }))
      mountSession()
      await flushPromises()

      expect(useLeitnerCardStore().dueCards).toHaveLength(3)
    })

    it('mode libre - aucun appel à l’API du parcours et toutes les cartes dues', async () => {
      state.route = reactive({ params: { systemId: '1' }, query: {} })
      const wrapper = mountSession()
      await flushPromises()

      expect(api.sendStepEvent).not.toHaveBeenCalled()
      expect(useLeitnerCardStore().dueCards).toHaveLength(3)
      expect(wrapper.find('[data-testid="guided-blocked"]').exists()).toBe(false)
    })

    it('étape refusée par le serveur - affiche l’indisponibilité, aucune carte, et propose de revenir aux tâches', async () => {
      api.sendStepEvent.mockResolvedValue({ status: 409, data: { message: "Le parcours n'est pas actif." } })
      const wrapper = mountSession()
      await flushPromises()

      const blocked = wrapper.find('[data-testid="guided-blocked"]')
      expect(blocked.exists()).toBe(true)
      expect(blocked.attributes('role')).toBe('status')
      expect(wrapper.text()).not.toContain('Question numéro')
      expect(notify).toHaveBeenCalledWith("Le parcours n'est pas actif.", 'error')

      await click(wrapper, 'Retour à mes tâches')
      expect(mockPush).toHaveBeenCalledWith({ name: 'todo' })
    })
  })

  describe('réponses', () => {
    it('envoie le runId avec chaque réponse', async () => {
      const wrapper = mountSession()
      await flushPromises()

      await answerCurrent(wrapper)

      expect(useLeitnerCardStore().submitResponse).toHaveBeenCalledWith(3, 'Paris', 12)
    })

    it('parcours guidé - « Je ne sais pas » : validation possible sans réponse, envoyée vide avec le runId', async () => {
      const wrapper = mountSession()
      await flushPromises()
      const cardStore = useLeitnerCardStore()
      cardStore.submitResponse.mockImplementation(async () => {
        cardStore.lastCorrection = { success: false, score: 0, correction: 'Paris', explanation: '', decision_zone: null }
        return true
      })

      const button = wrapper.findAll('button').find((b) => b.text() === 'Je ne sais pas')
      expect(button).toBeDefined()
      expect(button.attributes('disabled')).toBeUndefined()
      await button.trigger('click')
      await flushPromises()

      expect(cardStore.submitResponse).toHaveBeenCalledWith(expect.any(Number), '', 12)
      expect(wrapper.text()).toContain('Continuer')
    })

    it('parcours guidé - dès qu’une réponse est saisie, le bouton redevient « Valider »', async () => {
      const wrapper = mountSession()
      await flushPromises()
      await wrapper.find('textarea').setValue('Paris')
      expect(wrapper.findAll('button').some((b) => b.text() === 'Valider')).toBe(true)
      expect(wrapper.findAll('button').some((b) => b.text() === 'Je ne sais pas')).toBe(false)
    })

    it('mode libre - la réponse part sans runId (appel historique)', async () => {
      state.route = reactive({ params: { systemId: '1' }, query: {} })
      const wrapper = mountSession()
      await flushPromises()

      await answerCurrent(wrapper)

      expect(useLeitnerCardStore().submitResponse).toHaveBeenCalledWith(1, 'Paris')
    })
  })

  describe('fin du bloc', () => {
    const finishBlock = async (wrapper) => {
      await answerCurrent(wrapper)
      await click(wrapper, 'Continuer')
      await answerCurrent(wrapper)
      await click(wrapper, 'Continuer')
    }

    it('termine l’étape côté serveur et propose l’activité suivante choisie par le serveur', async () => {
      const wrapper = mountSession()
      await flushPromises()
      api.sendStepEvent.mockResolvedValue(stepView({ stepId: 35, type: 'MINDMAP', resourceId: 5, parameters: {} }))

      await finishBlock(wrapper)

      expect(api.sendStepEvent).toHaveBeenCalledWith(12, 34, { event: 'complete' })
      expect(wrapper.text()).toContain('Session terminée')
      const next = wrapper.find('[data-testid="guided-next"]')
      expect(next.text()).toBe('Activité suivante')
      expect(next.attributes('disabled')).toBeUndefined()

      await next.trigger('click')
      expect(mockPush).toHaveBeenCalledWith({ name: 'mindmaps', query: { run: '12', step: '35', open: '5' } })
    })

    it('enregistrement de l’étape en cours - le bouton est désactivé jusqu’à la réponse du serveur', async () => {
      const wrapper = mountSession()
      await flushPromises()
      let release
      api.sendStepEvent.mockReturnValue(new Promise((resolve) => { release = resolve }))

      await finishBlock(wrapper)

      const pending = wrapper.find('[data-testid="guided-next"]')
      expect(pending.attributes('disabled')).toBeDefined()
      expect(pending.text()).toBe('Enregistrement...')

      release(stepView({ stepId: 35, type: 'LEITNER', resourceId: 1, parameters: {} }))
      await flushPromises()
      expect(wrapper.find('[data-testid="guided-next"]').attributes('disabled')).toBeUndefined()
    })

    it('mode libre - le bouton de fin renvoie aux systèmes, sans appel au parcours', async () => {
      state.route = reactive({ params: { systemId: '1' }, query: {} })
      const wrapper = mountSession([card(1), card(2)])
      await flushPromises()

      await finishBlock(wrapper)
      await click(wrapper, 'Retour aux systèmes')

      expect(api.sendStepEvent).not.toHaveBeenCalled()
      expect(wrapper.find('[data-testid="guided-next"]').exists()).toBe(false)
      expect(mockPush).toHaveBeenCalledWith('/flashcards')
    })

    it('la session est toujours journalisée pour le temps de révision', async () => {
      const wrapper = mountSession()
      await flushPromises()

      await finishBlock(wrapper)

      expect(useLeitnerReviewSessionStore().logSession).toHaveBeenCalledWith(1, 2, expect.any(Number), true)
    })
  })

  describe('bloc vide', () => {
    it('cartes du bloc plus dues - propose de continuer, termine l’étape puis suit la suite', async () => {
      api.sendStepEvent.mockResolvedValueOnce(stepView(block([99])))
      const wrapper = mountSession()
      await flushPromises()

      expect(wrapper.text()).toContain('Aucune carte à réviser')
      api.sendStepEvent.mockResolvedValue(stepView({ stepId: 36, type: 'SUMMARY', resourceId: null, parameters: {} }))
      await click(wrapper, 'Continuer ma révision')

      expect(api.sendStepEvent).toHaveBeenLastCalledWith(12, 34, { event: 'complete' })
      // La page de bilan n'existe pas encore (C-07.08) : repli sur la liste des tâches.
      expect(mockPush).toHaveBeenCalledWith({ name: 'todo' })
    })

    it('mode libre - liste vide - bouton historique vers les systèmes', async () => {
      state.route = reactive({ params: { systemId: '1' }, query: {} })
      const wrapper = mountSession([])
      await flushPromises()

      expect(wrapper.find('[data-testid="guided-skip"]').exists()).toBe(false)
      await click(wrapper, 'Retour aux systèmes')
      expect(mockPush).toHaveBeenCalledWith('/flashcards')
    })
  })

  describe('sortie en cours de bloc', () => {
    it('après une carte corrigée - demande confirmation, termine l’étape puis met le parcours en pause', async () => {
      const wrapper = mountSession()
      await flushPromises()
      await answerCurrent(wrapper)
      api.sendStepEvent.mockClear()

      await click(wrapper, 'Retour')
      const dialog = wrapper.find('[role="dialog"]')
      expect(dialog.attributes('aria-label')).toBe('Mettre le parcours en pause')
      expect(dialog.text()).toContain('Les cartes déjà corrigées sont conservées')
      expect(api.pause).not.toHaveBeenCalled()

      await wrapper.find('.btn-modal-danger').trigger('click')
      await flushPromises()

      expect(api.sendStepEvent).toHaveBeenCalledWith(12, 34, { event: 'complete' })
      expect(api.pause).toHaveBeenCalledWith(12)
      expect(mockPush).toHaveBeenCalledWith({ name: 'todo' })
      expect(useLeitnerReviewSessionStore().logSession).toHaveBeenCalledWith(1, 1, expect.any(Number), false)
    })

    it('aucune carte corrigée - met seulement le parcours en pause (l’étape sera reproposée)', async () => {
      const wrapper = mountSession()
      await flushPromises()
      api.sendStepEvent.mockClear()

      await click(wrapper, 'Retour')
      await wrapper.find('.btn-modal-danger').trigger('click')
      await flushPromises()

      expect(api.sendStepEvent).not.toHaveBeenCalled()
      expect(api.pause).toHaveBeenCalledWith(12)
      expect(mockPush).toHaveBeenCalledWith({ name: 'todo' })
    })

    it('annulation - le parcours n’est pas touché', async () => {
      const wrapper = mountSession()
      await flushPromises()
      api.sendStepEvent.mockClear()

      await click(wrapper, 'Retour')
      await wrapper.find('.btn-modal-cancel').trigger('click')

      expect(api.pause).not.toHaveBeenCalled()
      expect(api.sendStepEvent).not.toHaveBeenCalled()
      expect(mockPush).not.toHaveBeenCalled()
    })

    it('mise en pause refusée - la navigation a tout de même lieu et le message du serveur est affiché', async () => {
      api.pause.mockResolvedValue({ status: 409, data: { message: 'Transition impossible.' } })
      const wrapper = mountSession()
      await flushPromises()

      await click(wrapper, 'Retour')
      await wrapper.find('.btn-modal-danger').trigger('click')
      await flushPromises()

      expect(notify).toHaveBeenCalledWith('Transition impossible.', 'error')
      expect(mockPush).toHaveBeenCalledWith({ name: 'todo' })
    })

    it('mode libre - la sortie garde la modale et la redirection historiques', async () => {
      state.route = reactive({ params: { systemId: '1' }, query: {} })
      const wrapper = mountSession()
      await flushPromises()

      await click(wrapper, 'Retour')
      expect(wrapper.find('[role="dialog"]').attributes('aria-label')).toBe('Quitter la session')
      await wrapper.find('.btn-modal-danger').trigger('click')
      await flushPromises()

      expect(api.pause).not.toHaveBeenCalled()
      expect(mockPush).toHaveBeenCalledWith('/flashcards')
    })
  })

  describe('changement d’étape sans remontage', () => {
    it('une nouvelle étape de même route - réinitialise la session et démarre la nouvelle étape', async () => {
      const wrapper = mountSession()
      await flushPromises()
      await answerCurrent(wrapper)
      expect(wrapper.text()).toContain('Continuer')

      // La vraie API recharge la liste complète des cartes dues avant que le nouveau bloc ne la filtre.
      const cardStore = useLeitnerCardStore()
      cardStore.fetchDueCards.mockImplementation(async () => {
        cardStore.dueCards = ALL_CARDS.map((c) => ({ ...c }))
      })
      api.sendStepEvent.mockResolvedValue(stepView({ stepId: 35, type: 'LEITNER', resourceId: 1, parameters: { cardIds: [2] } }))
      state.route.query.step = '35'
      await flushPromises()

      expect(api.sendStepEvent).toHaveBeenLastCalledWith(12, 35, { event: 'start' })
      expect(wrapper.text()).toContain('1 / 1')
      expect(wrapper.text()).not.toContain('Continuer')
    })
  })
})
