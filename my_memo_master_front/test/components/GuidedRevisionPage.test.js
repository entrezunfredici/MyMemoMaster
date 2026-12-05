import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

const { push, api, notify } = vi.hoisted(() => ({
  push: vi.fn(),
  api: { get: vi.fn(), pause: vi.fn(), resume: vi.fn(), finish: vi.fn(), abandon: vi.fn(), sendStepEvent: vi.fn(), summary: vi.fn(), start: vi.fn(), listOpen: vi.fn() },
  notify: vi.fn(),
}))
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRoute: () => ({ params: { runId: '12' } }), useRouter: () => ({ push }) }))
vi.mock('@/helpers/adaptiveRevisionApi', () => ({ adaptiveRevisionApi: api }))
vi.mock('@/helpers/notif', () => ({ notif: { notify } }))

import GuidedRevisionPage from '@/pages/GuidedRevisionPage.vue'

const ButtonStub = { props: ['callback', 'disabled'], template: '<button :disabled="disabled" @click="callback?.()"><slot /></button>' }
const activity = (extra = {}) => ({ stepId: 34, type: 'LEITNER', resourceId: 1, reasonCode: 'DUE_CARDS', estimatedSeconds: 600, parameters: {}, ...extra })
const view = (extra = {}) => ({ runId: 12, version: 3, status: 'active', remainingSeconds: 1500, nextActivity: activity(), ...extra })
const ok = (data) => ({ status: 200, data })
const summary = (extra = {}) => ({
  runId: 12,
  status: 'active',
  outcome: null,
  workDone: true,
  slotValidated: false,
  effort: { activeSeconds: 754, cardsProcessed: 8, completedActivities: 2 },
  success: { recall: { rate: 62.5, sample: 8, sufficient: true, excludedUnreliable: 0 }, exercises: [] },
  activities: [],
  skippedActivities: [],
  mastery: { before: 20, after: 45, levelAfter: 'partial' },
  remaining: { dueCards: 3, nextReviewAt: null },
  ...extra,
})

const mounted = []
async function mountPage(loaded = view(), sum = summary()) {
  api.get.mockResolvedValue(ok(loaded))
  api.summary.mockResolvedValue(ok(sum))
  const wrapper = mount(GuidedRevisionPage, { global: { components: { Button: ButtonStub } } })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}
const click = async (wrapper, testId) => {
  await wrapper.find(`[data-testid="${testId}"]`).trigger('click')
  await flushPromises()
}
const buttonByText = (wrapper, text) => wrapper.findAll('button').find((b) => b.text().includes(text))

describe('GuidedRevisionPage', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })
  afterEach(() => {
    vi.useRealTimers()
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
  })

  describe('chargement', () => {
    it('affiche un état de chargement puis la proposition', async () => {
      api.get.mockResolvedValue(ok(view()))
      const wrapper = mount(GuidedRevisionPage, { global: { components: { Button: ButtonStub } } })
      mounted.push(wrapper)
      expect(wrapper.find('[role="status"]').text()).toContain('Chargement')
      await flushPromises()
      expect(wrapper.find('[data-testid="guided-proposal"]').exists()).toBe(true)
    })

    it('parcours introuvable - message clair et retour aux tâches', async () => {
      api.get.mockResolvedValue({ status: 404, data: { message: 'Parcours de révision introuvable.' } })
      const wrapper = mount(GuidedRevisionPage, { global: { components: { Button: ButtonStub } } })
      mounted.push(wrapper)
      await flushPromises()

      expect(wrapper.find('[data-testid="guided-hub-missing"]').text()).toContain('Révision introuvable')
      await buttonByText(wrapper, 'Retour à mes tâches').trigger('click')
      expect(push).toHaveBeenCalledWith({ name: 'todo' })
    })
  })

  describe('prochaine activité', () => {
    it('explique pourquoi cette activité est proposée, sa durée et le temps restant', async () => {
      const wrapper = await mountPage()
      expect(wrapper.find('#guided-proposal-title').text()).toBe('Révision des cartes')
      expect(wrapper.find('[data-testid="guided-proposal-reason"]').text()).toBe('Vous avez des cartes à revoir aujourd’hui : entraînez votre mémoire.')
      expect(wrapper.text()).toContain('Environ 10 min.')
      expect(wrapper.find('[data-testid="guided-remaining"]').text()).toBe('25:00')
    })

    it('découverte d’un chapitre - propose la carte mentale avec la raison associée', async () => {
      const wrapper = await mountPage(view({ nextActivity: activity({ type: 'MINDMAP', reasonCode: 'INITIAL_LEARNING', resourceId: 5 }) }))
      expect(wrapper.find('#guided-proposal-title').text()).toBe('Carte mentale')
      expect(wrapper.find('[data-testid="guided-proposal-reason"]').text()).toContain('Vous découvrez ce chapitre')
    })

    it('Commencer cette activité - ouvre l’outil correspondant avec le parcours et l’étape', async () => {
      const wrapper = await mountPage()
      await click(wrapper, 'guided-start-activity')
      expect(push).toHaveBeenCalledWith({ name: 'flashcardssession', params: { systemId: '1' }, query: { run: '12', step: '34' } })
    })

    it('parcours en pause - l’indique et reprend avant d’ouvrir l’outil', async () => {
      const wrapper = await mountPage(view({ status: 'paused' }))
      expect(wrapper.find('[data-testid="guided-paused"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="guided-start-activity"]').text()).toBe('Reprendre')
      expect(wrapper.find('[data-testid="guided-hub-pause"]').exists()).toBe(false)
      api.resume.mockResolvedValue(ok(view({ version: 4 })))

      await click(wrapper, 'guided-start-activity')

      expect(api.resume).toHaveBeenCalledWith(12, { expectedVersion: 3 })
      expect(push).toHaveBeenCalledWith({ name: 'flashcardssession', params: { systemId: '1' }, query: { run: '12', step: '34' } })
    })

    it('reprise refusée par le serveur - aucune navigation', async () => {
      const wrapper = await mountPage(view({ status: 'paused' }))
      api.resume.mockResolvedValue({ status: 409, data: { message: 'Transition impossible.' } })
      await click(wrapper, 'guided-start-activity')
      expect(push).not.toHaveBeenCalled()
      expect(notify).toHaveBeenCalledWith('Transition impossible.', 'error')
    })

    it('parcours en pause SANS activité proposée (réponse réelle du serveur) - écran de reprise, pas le bilan', async () => {
      // Le serveur n'expose aucune activité hors d'un parcours actif : nextActivity vaut null quand le parcours est en pause.
      const wrapper = await mountPage(view({ status: 'paused', nextActivity: null }))
      expect(wrapper.find('[data-testid="guided-summary"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="guided-paused"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="guided-hub-skip"]').exists()).toBe(false)
      api.resume.mockResolvedValue(ok(view({ version: 4 })))
      await click(wrapper, 'guided-start-activity')
      expect(api.resume).toHaveBeenCalledWith(12, { expectedVersion: 3 })
      expect(push).toHaveBeenCalled()
    })

    it('Mettre en pause - suspend le parcours et propose ensuite de le reprendre', async () => {
      const wrapper = await mountPage()
      api.pause.mockResolvedValue(ok(view({ status: 'paused', version: 4 })))

      await click(wrapper, 'guided-hub-pause')

      expect(api.pause).toHaveBeenCalledWith(12, { expectedVersion: 3 })
      expect(wrapper.find('[data-testid="guided-paused"]').exists()).toBe(true)
      expect(wrapper.find('[data-testid="guided-start-activity"]').text()).toBe('Reprendre')
    })

    it('Passer cette activité - passe l’étape et affiche la suivante proposée par le serveur', async () => {
      const wrapper = await mountPage()
      api.sendStepEvent.mockResolvedValue(ok(view({ version: 4, nextActivity: activity({ stepId: 35, type: 'EXERCISE', resourceId: 8, reasonCode: 'APPLICATION_OR_EXAM' }) })))

      await click(wrapper, 'guided-hub-skip')

      expect(api.sendStepEvent).toHaveBeenCalledWith(12, 34, { event: 'skip', expectedVersion: 3 })
      expect(wrapper.find('#guided-proposal-title').text()).toBe('Exercices')
      expect(wrapper.find('[data-testid="guided-proposal-reason"]').text()).toContain('suffisamment consolidées')
    })

    it('Passer - plus rien à proposer - bascule sur le bilan', async () => {
      const wrapper = await mountPage()
      api.sendStepEvent.mockResolvedValue(ok(view({ version: 4, nextActivity: activity({ stepId: 36, type: 'SUMMARY', resourceId: null, reasonCode: 'NO_FURTHER_USEFUL_ACTIVITY' }) })))

      await click(wrapper, 'guided-hub-skip')

      expect(wrapper.find('[data-testid="guided-summary"]').exists()).toBe(true)
      expect(api.summary).toHaveBeenCalledWith(12)
    })

    it('Terminer ma révision - demande confirmation puis affiche le bilan du parcours terminé', async () => {
      const wrapper = await mountPage()
      api.finish.mockResolvedValue(ok(view({ status: 'completed', outcome: 'partial', nextActivity: null, version: 4 })))
      api.summary.mockResolvedValue(ok(summary({ status: 'completed', outcome: 'partial', slotValidated: true })))

      await click(wrapper, 'guided-hub-finish')
      expect(wrapper.find('[role="dialog"]').attributes('aria-label')).toBe('Terminer ma révision')
      expect(api.finish).not.toHaveBeenCalled()
      await wrapper.find('.btn-modal-danger').trigger('click')
      await flushPromises()

      expect(api.finish).toHaveBeenCalledWith(12, { expectedVersion: 3, endReason: 'user_finished' })
      expect(wrapper.find('[data-testid="guided-summary-message"]').text()).toBe('Séance clôturée avant la fin : le travail réalisé est conservé.')
    })
  })

  describe('bilan', () => {
    const summaryView = (extra = {}) => view({ nextActivity: activity({ stepId: 40, type: 'SUMMARY', resourceId: null, reasonCode: 'NO_FURTHER_USEFUL_ACTIVITY' }), ...extra })

    it('plus d’activité à proposer - bilan avec effort, résultats et suite', async () => {
      const wrapper = await mountPage(summaryView())
      const text = wrapper.text()
      expect(wrapper.find('h1').text()).toBe('Bilan de votre révision')
      expect(wrapper.find('[data-testid="guided-summary-message"]').text()).toBe('Vous avez fait le tour de ce qui était utile pour cette séance.')
      expect(text).toContain('Temps de révision : 12 min 34 s')
      expect(text).toContain('Cartes traitées : 8')
      expect(text).toContain('Activités terminées : 2')
      expect(wrapper.find('[data-testid="guided-recall"]').text()).toBe('63 % de bonnes réponses du premier coup (8 cartes)')
      expect(wrapper.find('[data-testid="guided-mastery"]').text()).toBe('Maîtrise de vos cartes (cartes arrivées en boîte 4 ou 5) : 20 % → 45 %.')
      expect(text).toContain('3 carte(s) encore à revoir aujourd’hui.')
    })

    it('trop peu de réponses fiables - « données insuffisantes » plutôt qu’un taux trompeur', async () => {
      const wrapper = await mountPage(summaryView(), summary({ success: { recall: { rate: null, sample: 2, sufficient: false, excludedUnreliable: 0 }, exercises: [] } }))
      expect(wrapper.find('[data-testid="guided-recall"]').text()).toContain('Données insuffisantes')
      expect(wrapper.find('[data-testid="guided-recall"]').text()).not.toMatch(/\d+ %/)
    })

    it('corrections dégradées - signale qu’elles ne sont pas comptées', async () => {
      const wrapper = await mountPage(summaryView(), summary({ success: { recall: { rate: 50, sample: 6, sufficient: true, excludedUnreliable: 2 }, exercises: [] } }))
      expect(wrapper.text()).toContain('2 réponse(s) corrigée(s) en mode dégradé non comptée(s).')
    })

    it('exercices - affiche chaque score réel', async () => {
      const wrapper = await mountPage(summaryView(), summary({ success: { recall: { rate: null, sample: 0, sufficient: false, excludedUnreliable: 0 }, exercises: [{ score: 7, total: 10, rate: 70 }] } }))
      expect(wrapper.find('[data-testid="guided-exercise"]').text()).toBe('Exercice : 7 / 10 (70 %)')
    })

    it('activités passées - listées avec leur nom', async () => {
      const wrapper = await mountPage(summaryView(), summary({ skippedActivities: ['MINDMAP', 'EXERCISE'] }))
      expect(wrapper.text()).toContain('Activités passées : Carte mentale, Exercices')
    })

    it('rappelle qu’une séance terminée ne veut pas dire chapitre maîtrisé', async () => {
      const wrapper = await mountPage(summaryView())
      expect(wrapper.text()).toContain('Terminer une séance ne veut pas dire maîtriser tout le chapitre')
    })

    it('prochaine échéance - affichée quand elle existe', async () => {
      const wrapper = await mountPage(summaryView(), summary({ remaining: { dueCards: 0, nextReviewAt: '2026-12-10T08:30:00.000Z' } }))
      expect(wrapper.text()).toContain('Prochaine échéance :')
    })

    it('maîtrise inchangée malgré des cartes réussies - montre la progression et explique pourquoi', async () => {
      const wrapper = await mountPage(
        summaryView(),
        summary({ mastery: { before: 0, after: 0, levelAfter: 'low', advancedCards: 4, resetCards: 2 } })
      )
      expect(wrapper.find('[data-testid="guided-mastery"]').text()).toContain('0 % → 0 %')
      expect(wrapper.find('[data-testid="guided-progress"]').text()).toBe(
        '4 carte(s) montée(s) d’une boîte, 2 retombée(s) en boîte 1 : la maîtrise n’évolue qu’une fois les cartes arrivées en boîte 4 ou 5.'
      )
    })

    it('aucune carte traitée - pas de ligne de progression', async () => {
      const wrapper = await mountPage(
        summaryView(),
        summary({ mastery: { before: 10, after: 10, levelAfter: 'low', advancedCards: 0, resetCards: 0 } })
      )
      expect(wrapper.find('[data-testid="guided-progress"]').exists()).toBe(false)
    })

    it('maîtrise inconnue - aucune ligne de maîtrise', async () => {
      const wrapper = await mountPage(summaryView(), summary({ mastery: { before: null, after: null, levelAfter: 'unknown' } }))
      expect(wrapper.find('[data-testid="guided-mastery"]').exists()).toBe(false)
    })

    it('parcours encore ouvert - propose de terminer, avec le motif de la raison du bilan', async () => {
      const wrapper = await mountPage(summaryView({ nextActivity: activity({ stepId: 40, type: 'SUMMARY', resourceId: null, reasonCode: 'NO_PRIORITY_ACTIVITY' }) }))
      api.finish.mockResolvedValue(ok(view({ status: 'completed', outcome: 'no_activity_needed', nextActivity: null, version: 4 })))
      api.summary.mockResolvedValue(ok(summary({ status: 'completed', outcome: 'no_activity_needed' })))

      await click(wrapper, 'guided-finish')
      await wrapper.find('.btn-modal-danger').trigger('click')
      await flushPromises()

      expect(api.finish).toHaveBeenCalledWith(12, { expectedVersion: 3, endReason: 'no_activity' })
      expect(wrapper.find('[data-testid="guided-summary-message"]').text()).toBe('Aucune activité n’était nécessaire aujourd’hui.')
      expect(wrapper.find('[data-testid="guided-finish"]').exists()).toBe(false)
    })

    it('temps écoulé - motif « time_limit »', async () => {
      const wrapper = await mountPage(summaryView({ nextActivity: activity({ stepId: 40, type: 'SUMMARY', resourceId: null, reasonCode: 'TIME_LIMIT' }) }))
      expect(wrapper.find('[data-testid="guided-summary-message"]').text()).toBe('Votre créneau est terminé. Votre travail a été enregistré.')
      api.finish.mockResolvedValue(ok(view({ status: 'completed', nextActivity: null, version: 4 })))
      await click(wrapper, 'guided-finish')
      await wrapper.find('.btn-modal-danger').trigger('click')
      await flushPromises()
      expect(api.finish).toHaveBeenCalledWith(12, { expectedVersion: 3, endReason: 'time_limit' })
    })

    it('parcours terminé et créneau validé - le confirme et propose la suite', async () => {
      const wrapper = await mountPage(view({ status: 'completed', outcome: 'completed', nextActivity: null }), summary({ status: 'completed', outcome: 'completed', slotValidated: true }))
      expect(wrapper.find('[data-testid="guided-summary-message"]').text()).toBe('Séance terminée : le travail proposé est fait.')
      expect(wrapper.find('[data-testid="guided-slot-validated"]').text()).toBe('Votre séance est validée dans votre calendrier.')
      expect(wrapper.find('[data-testid="guided-finish"]').exists()).toBe(false)

      await buttonByText(wrapper, 'Planifier une autre séance').trigger('click')
      expect(push).toHaveBeenCalledWith({ name: 'calendar' })
      await buttonByText(wrapper, 'Retour à mes tâches').trigger('click')
      expect(push).toHaveBeenCalledWith({ name: 'todo' })
    })

    it('parcours clôturé avec du travail restant - dit ce qu’il manquait pour valider la séance', async () => {
      const requirements = { cardsRequired: 6, cardsAnswered: 2, exercisesRequired: 1, exercisesDone: 0 }
      const wrapper = await mountPage(
        view({ status: 'completed', outcome: 'partial', nextActivity: null, requirements }),
        summary({ status: 'completed', outcome: 'partial', slotValidated: false, requirements })
      )
      expect(wrapper.find('[data-testid="guided-slot-validated"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="guided-slot-remaining"]').text()).toBe(
        'Pour valider la séance, il restait : 4 cartes à valider et 1 exercice à terminer.'
      )
    })

    it('parcours terminé et validé - n’affiche pas de travail restant', async () => {
      const requirements = { cardsRequired: 6, cardsAnswered: 6, exercisesRequired: 0, exercisesDone: 0 }
      const wrapper = await mountPage(
        view({ status: 'completed', outcome: 'completed', nextActivity: null, requirements }),
        summary({ status: 'completed', outcome: 'completed', slotValidated: true, requirements })
      )
      expect(wrapper.find('[data-testid="guided-slot-remaining"]').exists()).toBe(false)
    })

    it('parcours terminé sans validation du créneau - n’affirme pas qu’il est validé', async () => {
      const wrapper = await mountPage(view({ status: 'completed', outcome: 'no_work', nextActivity: null }), summary({ status: 'completed', outcome: 'no_work', slotValidated: false, workDone: false }))
      expect(wrapper.find('[data-testid="guided-slot-validated"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="guided-summary-message"]').text()).toBe('Séance clôturée sans activité.')
    })

    it('parcours abandonné - message qui conserve les résultats', async () => {
      const wrapper = await mountPage(view({ status: 'abandoned', outcome: 'abandoned', nextActivity: null }), summary({ status: 'abandoned', outcome: 'abandoned' }))
      expect(wrapper.find('[data-testid="guided-summary-message"]').text()).toContain('conservés')
    })

    it('bilan indisponible - la page reste utilisable avec le message', async () => {
      api.get.mockResolvedValue(ok(summaryView()))
      api.summary.mockResolvedValue({ status: 500, data: {} })
      const wrapper = mount(GuidedRevisionPage, { global: { components: { Button: ButtonStub } } })
      mounted.push(wrapper)
      await flushPromises()
      expect(wrapper.find('h1').text()).toBe('Bilan de votre révision')
      expect(notify).toHaveBeenCalledWith('Erreur lors de la lecture du bilan.', 'error')
    })
  })
})
