import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createTestingPinia } from '@pinia/testing'

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRoute: () => ({ params: { sessionId: '5' } }), useRouter: () => ({ push }) }))

import GuidedRevisionStartPage from '@/pages/GuidedRevisionStartPage.vue'
import { useRevisionSessionStore } from '@/stores/revisionSessions'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'
import { useLeitnerCardStore } from '@/stores/leitnerCards'

const ButtonStub = { props: ['callback', 'disabled'], template: '<button type="button" :disabled="disabled" @click="callback?.()"><slot /></button>' }
const SESSION = {
  id: 5,
  name: 'Révision de cinématique',
  date: '2026-12-03',
  startTime: '09:00:00',
  endTime: '09:45:00',
  idSystem: 1,
  idTest: 2,
  leitnerSystem: { idSystem: 1, name: 'Cinématique' },
  test: { testId: 2, name: 'Série de cinématique' },
}

// `dueCards` : cartes à revoir renvoyées par le serveur ; `dueFetched` : false simule un échec de chargement.
async function mountPage({ session = SESSION, fetched = true, dueCards = [{ idCard: 1 }], dueFetched = true } = {}) {
  const wrapper = mount(GuidedRevisionStartPage, {
    global: {
      plugins: [
        createTestingPinia({
          createSpy: vi.fn,
          stubActions: true,
          initialState: { revisionSessions: { session }, leitnerCards: { dueCards } },
        }),
      ],
      components: { Button: ButtonStub },
    },
  })
  useRevisionSessionStore().fetchSessionById.mockResolvedValue(fetched)
  useLeitnerCardStore().fetchDueCards.mockResolvedValue(dueFetched)
  await flushPromises()
  return wrapper
}

describe('GuidedRevisionStartPage', () => {
  beforeEach(() => vi.clearAllMocks())

  it('charge la séance de l’URL et la présente avec ses ressources', async () => {
    const wrapper = await mountPage()
    expect(useRevisionSessionStore().fetchSessionById).toHaveBeenCalledWith(5)
    expect(wrapper.text()).toContain('Révision de cinématique')
    expect(wrapper.text()).toContain('Cartes : Cinématique')
    expect(wrapper.text()).toContain('Exercices : Série de cinématique')
  })

  it('durée proposée - celle du créneau planifié, rappelée sous le champ', async () => {
    const wrapper = await mountPage()
    expect(wrapper.find('#guided-start-minutes').element.value).toBe('45')
    expect(wrapper.find('#guided-start-minutes-hint').text()).toBe('Prévu au calendrier : 45 min.')
  })

  it('créneau sans horaires exploitables - 30 minutes par défaut', async () => {
    const wrapper = await mountPage({ session: { ...SESSION, startTime: null, endTime: null } })
    expect(wrapper.find('#guided-start-minutes').element.value).toBe('30')
    expect(wrapper.find('#guided-start-minutes-hint').text()).toContain('aucune durée')
  })

  it('créneau de plus de 4 heures - durée bornée à 240 minutes', async () => {
    const wrapper = await mountPage({ session: { ...SESSION, startTime: '08:00:00', endTime: '20:00:00' } })
    expect(wrapper.find('#guided-start-minutes').element.value).toBe('240')
  })

  describe('avertissements avant de commencer', () => {
    const PAST = { ...SESSION, date: '2020-01-15' }
    const FUTURE = { ...SESSION, date: '2099-06-06' }

    it('séance du jour ou passée avec des cartes dues - aucun avertissement', async () => {
      const wrapper = await mountPage({ session: PAST })
      expect(wrapper.find('[data-testid="guided-start-warnings"]').exists()).toBe(false)
    })

    it('séance future - prévient qu’elle est lancée en avance, avec sa date', async () => {
      const wrapper = await mountPage({ session: FUTURE })
      expect(wrapper.find('[data-testid="guided-start-warning-early"]').text()).toMatch(/prévue le .*6 juin.* : vous la lancez en avance\./)
    })

    it('aucune carte due - prévient que la révision risque d’être très courte', async () => {
      const wrapper = await mountPage({ session: PAST, dueCards: [] })
      expect(useLeitnerCardStore().fetchDueCards).toHaveBeenCalledWith(1)
      expect(wrapper.find('[data-testid="guided-start-warning-no-due"]').text()).toContain('Aucune carte de ce système n’est à revoir')
    })

    it('séance en avance ET sans carte due - les deux avertissements', async () => {
      const wrapper = await mountPage({ session: FUTURE, dueCards: [] })
      expect(wrapper.findAll('[data-testid^="guided-start-warning-"]')).toHaveLength(2)
    })

    it('chargement des cartes dues en échec - pas de faux avertissement « aucune carte »', async () => {
      const wrapper = await mountPage({ session: PAST, dueCards: [], dueFetched: false })
      expect(wrapper.find('[data-testid="guided-start-warning-no-due"]').exists()).toBe(false)
    })

    it('séance sans système de cartes - aucune requête de cartes dues', async () => {
      const wrapper = await mountPage({ session: { ...PAST, idSystem: null, leitnerSystem: null } })
      expect(useLeitnerCardStore().fetchDueCards).not.toHaveBeenCalled()
      expect(wrapper.find('[data-testid="guided-start-warnings"]').exists()).toBe(false)
    })

    it('les avertissements ne bloquent pas : le bouton Commencer reste actif', async () => {
      const wrapper = await mountPage({ session: FUTURE, dueCards: [] })
      const button = wrapper.findAll('button').find((b) => b.text() === 'Commencer ma révision')
      expect(button.element.disabled).toBe(false)
    })
  })

  it('séance de l’URL différente de celle en mémoire - affichée comme introuvable', async () => {
    const wrapper = await mountPage({ session: { ...SESSION, id: 99 } })
    expect(wrapper.find('[data-testid="guided-start-missing"]').exists()).toBe(true)
    await wrapper.find('[data-testid="guided-start-missing"] button').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'todo' })
  })

  it('séance absente - affichée comme introuvable', async () => {
    const wrapper = await mountPage({ session: null, fetched: false })
    expect(wrapper.find('[data-testid="guided-start-missing"]').exists()).toBe(true)
  })

  it('Commencer - envoie la durée en secondes et le chapitre nouveau puis ouvre l’accueil du parcours', async () => {
    const wrapper = await mountPage()
    useGuidedRevisionStore().start.mockResolvedValue({ run: { runId: 12 }, resumed: false })
    await wrapper.find('#guided-start-minutes').setValue('20')
    await wrapper.find('#guided-start-new').setValue(true)

    await wrapper.findAll('button').find((b) => b.text() === 'Commencer ma révision').trigger('click')
    await flushPromises()

    expect(useGuidedRevisionStore().start).toHaveBeenCalledWith(5, { allocatedSeconds: 1200, chapterIsNew: true })
    expect(push).toHaveBeenCalledWith({ name: 'guided-revision', params: { runId: '12' } })
  })

  it('Commencer - chapitre déjà connu - n’indique pas de chapitre nouveau', async () => {
    const wrapper = await mountPage()
    useGuidedRevisionStore().start.mockResolvedValue({ run: { runId: 12 }, resumed: false })

    await wrapper.findAll('button').find((b) => b.text() === 'Commencer ma révision').trigger('click')
    await flushPromises()

    expect(useGuidedRevisionStore().start).toHaveBeenCalledWith(5, { allocatedSeconds: 2700, chapterIsNew: false })
  })

  it('démarrage refusé - reste sur la page, sans navigation, bouton de nouveau actif', async () => {
    const wrapper = await mountPage()
    useGuidedRevisionStore().start.mockResolvedValue(null)

    const button = wrapper.findAll('button').find((b) => b.text() === 'Commencer ma révision')
    await button.trigger('click')
    await flushPromises()

    expect(push).not.toHaveBeenCalled()
    expect(wrapper.findAll('button').find((b) => b.text() === 'Commencer ma révision').attributes('disabled')).toBeUndefined()
  })

  it.each(['0', '241', '-5', '1.5', ''])('durée « %s » invalide - message d’erreur annoncé et démarrage bloqué', async (value) => {
    const wrapper = await mountPage()
    await wrapper.find('#guided-start-minutes').setValue(value)

    const error = wrapper.find('#guided-start-minutes-error')
    expect(error.exists()).toBe(true)
    expect(error.attributes('role')).toBe('alert')
    expect(wrapper.find('#guided-start-minutes').attributes('aria-invalid')).toBe('true')
    expect(wrapper.find('#guided-start-minutes').attributes('aria-describedby')).toBe('guided-start-minutes-error')

    await wrapper.findAll('button').find((b) => b.text() === 'Commencer ma révision').trigger('click')
    expect(useGuidedRevisionStore().start).not.toHaveBeenCalled()
  })

  it('formulaire soumis au clavier (Entrée) - démarre comme le bouton', async () => {
    const wrapper = await mountPage()
    useGuidedRevisionStore().start.mockResolvedValue({ run: { runId: 12 }, resumed: false })
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(useGuidedRevisionStore().start).toHaveBeenCalledTimes(1)
  })

  it('Annuler - retour à la liste des tâches sans créer de parcours', async () => {
    const wrapper = await mountPage()
    await wrapper.findAll('button').find((b) => b.text() === 'Annuler').trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'todo' })
    expect(useGuidedRevisionStore().start).not.toHaveBeenCalled()
  })

  it('les champs ont un libellé associé (accessibilité)', async () => {
    const wrapper = await mountPage()
    expect(wrapper.find('label[for="guided-start-minutes"]').text()).toBe('Durée à consacrer (minutes)')
    expect(wrapper.find('label[for="guided-start-new"]').text()).toContain('nouveau chapitre')
  })
})
