// Passage entre le parcours de révision adaptative et les écrans existants (C-07.06). Logique pure, sans Vue ni API :
// l'API ne fournit jamais d'URL (spec §10.3), c'est le front qui convertit « type d'activité + identifiant de ressource »
// en navigation autorisée.

// Types d'activité renvoyés par l'API (nextActivity.type).
export const GUIDED_ACTIVITY = Object.freeze({
  MINDMAP: 'MINDMAP',
  REMEDIATION: 'REMEDIATION',
  LEITNER: 'LEITNER',
  TARGETED_RECALL: 'TARGETED_RECALL',
  EXERCISE: 'EXERCISE',
  SUMMARY: 'SUMMARY',
})

// Signal « l'état du parcours vient de changer » : un écran qui termine une étape ou met le parcours en pause le
// déclenche, le bandeau recharge alors son état. Un événement de la fenêtre plutôt qu'un import du store : les écrans
// (et leurs tests) n'ont pas à dépendre de Pinia pour participer à un parcours.
export const GUIDED_CHANGE_EVENT = 'mmm:guided-revision-changed'

/** Annonce qu'une étape ou le parcours vient de changer d'état (sans effet hors navigateur). */
export function announceGuidedChange() {
  if (typeof window === 'undefined' || typeof CustomEvent !== 'function') return
  window.dispatchEvent(new CustomEvent(GUIDED_CHANGE_EVENT))
}

// Nom de la route du bilan : la page est livrée avec l'orchestrateur (C-07.08). Tant qu'elle n'existe pas, le
// composable useGuidedActivity retombe sur la liste des tâches.
export const GUIDED_SUMMARY_ROUTE = 'guided-revision'

const toPositiveInt = (value) => {
  const text = Array.isArray(value) ? value[0] : value
  if (typeof text === 'number') return Number.isInteger(text) && text > 0 ? text : null
  if (typeof text !== 'string' || !/^\d+$/.test(text)) return null
  const n = Number(text)
  return n > 0 ? n : null
}

/**
 * Lit le parcours et l'étape en cours dans la query d'une route (`?run=12&step=34`).
 *
 * @param {object} [query] - route.query
 * @returns {{ runId: number, stepId: number }|null} null si l'un des deux manque ou est invalide (mode libre)
 */
export function parseGuidedQuery(query) {
  const runId = toPositiveInt(query?.run)
  const stepId = toPositiveInt(query?.step)
  return runId && stepId ? { runId, stepId } : null
}

/**
 * Construit la query qui rattache un écran à une étape de parcours.
 *
 * @param {number} runId - Parcours
 * @param {number} stepId - Étape
 * @returns {{ run: string, step: string }}
 */
export function guidedQuery(runId, stepId) {
  return { run: String(runId), step: String(stepId) }
}

/**
 * Destination d'une activité proposée par le parcours.
 *
 * @param {{ type: string, stepId: number, resourceId: number|null }|null} activity - nextActivity de l'API
 * @param {number} runId - Parcours
 * @returns {object|null} Localisation vue-router, ou null si l'activité est absente, inconnue ou sans ressource
 */
export function routeForActivity(activity, runId) {
  if (!activity || !runId) return null
  const { type, stepId, resourceId } = activity
  if (type === GUIDED_ACTIVITY.SUMMARY) return { name: GUIDED_SUMMARY_ROUTE, params: { runId: String(runId) } }
  if (!stepId || !resourceId) return null
  const query = guidedQuery(runId, stepId)
  if (type === GUIDED_ACTIVITY.LEITNER || type === GUIDED_ACTIVITY.TARGETED_RECALL) {
    return { name: 'flashcardssession', params: { systemId: String(resourceId) }, query }
  }
  if (type === GUIDED_ACTIVITY.MINDMAP || type === GUIDED_ACTIVITY.REMEDIATION) {
    return { name: 'mindmaps', query: { ...query, open: String(resourceId) } }
  }
  if (type === GUIDED_ACTIVITY.EXERCISE) {
    return { name: 'exercise-detail', params: { id: String(resourceId) }, query }
  }
  return null
}
