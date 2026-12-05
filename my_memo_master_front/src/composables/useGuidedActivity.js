// Rattache un écran existant (session Leitner, carte mentale, exercice) à une étape d'un parcours de révision
// adaptative (C-07.06). Sans `?run=&step=` dans l'URL, l'écran reste en mode libre : `isGuided` vaut false et aucune
// fonction n'appelle l'API. Le serveur décide de la suite : cet écran démarre l'étape, la termine, puis suit la
// prochaine activité renvoyée.
//
// CHOIX: runId, stepId et isGuided sont des computed lus dans la route à chaque appel
// RAISON: deux blocs Leitner consécutifs gardent la même route (seule la query change) : le composant n'est pas
// remonté, il doit réagir au changement d'étape.
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { adaptiveRevisionApi } from '@/helpers/adaptiveRevisionApi'
import { parseGuidedQuery, routeForActivity, announceGuidedChange, GUIDED_SUMMARY_ROUTE } from '@/helpers/adaptiveRevisionRoutes'
import { notif } from '@/helpers/notif'

// Repli si la page de bilan n'est pas enregistrée dans le routeur : la liste des tâches, point d'entrée du parcours.
const FALLBACK_AFTER_SUMMARY = { name: 'todo' }

/**
 * @returns {{
 *   isGuided: import('vue').ComputedRef<boolean>,
 *   runId: import('vue').ComputedRef<number|null>,
 *   stepId: import('vue').ComputedRef<number|null>,
 *   busy: import('vue').Ref<boolean>,
 *   finished: import('vue').Ref<boolean>,
 *   nextActivity: import('vue').Ref<object|null>,
 *   reset: () => void,
 *   begin: () => Promise<{ ok: boolean, activity: object|null }>,
 *   complete: (extra?: object) => Promise<boolean>,
 *   pause: () => Promise<boolean>,
 *   goNext: () => Promise<void>
 * }}
 */
export function useGuidedActivity() {
  const route = useRoute()
  const router = useRouter()

  const ids = computed(() => parseGuidedQuery(route?.query))
  const isGuided = computed(() => ids.value !== null)
  const runId = computed(() => (ids.value ? ids.value.runId : null))
  const stepId = computed(() => (ids.value ? ids.value.stepId : null))

  const busy = ref(false)
  // Vrai une fois l'étape terminée côté serveur ; nextActivity contient alors la suite proposée.
  const finished = ref(false)
  const nextActivity = ref(null)

  /** Oublie l'issue de l'étape précédente (à appeler quand l'écran passe à une nouvelle étape). */
  const reset = () => {
    finished.value = false
    nextActivity.value = null
  }

  // Envoie un événement d'étape. Retourne la vue du parcours, ou null (message déjà affiché) si l'API refuse.
  const sendEvent = async (body) => {
    busy.value = true
    try {
      const resp = await adaptiveRevisionApi.sendStepEvent(runId.value, stepId.value, body)
      if (!resp || resp.status !== 200) {
        notif.notify(resp?.data?.message || "Erreur lors de l'enregistrement de l'étape.", 'error')
        return null
      }
      return resp.data
    } catch {
      notif.notify("Erreur lors de l'enregistrement de l'étape.", 'error')
      return null
    } finally {
      busy.value = false
    }
  }

  /**
   * Démarre l'étape (idempotent : rejouer l'événement sur une étape déjà démarrée est sans effet) et retourne ses
   * paramètres, par exemple la liste de cartes d'un bloc Leitner.
   *
   * @returns {Promise<{ ok: boolean, activity: object|null }>} `ok` vaut false si l'API refuse ; `activity` est
   *   l'étape courante (type, resourceId, parameters) si elle correspond à cet écran
   */
  const begin = async () => {
    if (!isGuided.value) return { ok: true, activity: null }
    const view = await sendEvent({ event: 'start' })
    if (!view) return { ok: false, activity: null }
    // Le démarrage incrémente la version du parcours : le bandeau (qui a pu charger l'état avant) doit se resynchroniser,
    // sinon « Terminer » / « Pause » envoient une version périmée et reçoivent un 409.
    announceGuidedChange()
    const activity = view.nextActivity && view.nextActivity.stepId === stepId.value ? view.nextActivity : null
    return { ok: true, activity }
  }

  /**
   * Termine l'étape. Pour un exercice, `extra.resultReference` est l'identifiant du résultat enregistré.
   *
   * @param {{ resultReference?: number }} [extra]
   * @returns {Promise<boolean>} true si l'étape est terminée côté serveur
   */
  const complete = async (extra = {}) => {
    if (!isGuided.value) return false
    const view = await sendEvent({ event: 'complete', ...extra })
    if (!view) return false
    nextActivity.value = view.nextActivity
    finished.value = true
    announceGuidedChange()
    return true
  }

  /**
   * Met le parcours en pause (sortie volontaire d'un écran) : le temps actif est figé, l'étape en cours est marquée
   * interrompue et pourra être reproposée à la reprise.
   *
   * @returns {Promise<boolean>} true si le parcours est en pause
   */
  const pause = async () => {
    if (!isGuided.value) return false
    busy.value = true
    try {
      const resp = await adaptiveRevisionApi.pause(runId.value)
      if (!resp || resp.status !== 200) {
        notif.notify(resp?.data?.message || 'Erreur lors de la mise en pause du parcours.', 'error')
        return false
      }
      announceGuidedChange()
      return true
    } catch {
      notif.notify('Erreur lors de la mise en pause du parcours.', 'error')
      return false
    } finally {
      busy.value = false
    }
  }

  /** Suit l'activité proposée par le serveur ; retombe sur la liste des tâches si elle n'a pas de destination. */
  const goNext = async () => {
    const location = routeForActivity(nextActivity.value, runId.value)
    const known = location && (location.name !== GUIDED_SUMMARY_ROUTE || router.hasRoute?.(GUIDED_SUMMARY_ROUTE) === true)
    await router.push(known ? location : FALLBACK_AFTER_SUMMARY)
  }

  return { isGuided, runId, stepId, busy, finished, nextActivity, reset, begin, complete, pause, goNext }
}
