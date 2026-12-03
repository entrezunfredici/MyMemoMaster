// Machine à états du parcours de révision adaptative (C-07.04, spec §9.3). Fonctions pures, sans accès aux données.
// Deux niveaux : le parcours (Run) et ses étapes (Step). Une transition déjà appliquée est idempotente : rejouer
// le même événement (double clic, requête répétée) retourne l'état courant sans le modifier ni lever d'erreur.

const RUN_STATUS = Object.freeze({
  ACTIVE: 'active',
  PAUSED: 'paused',
  COMPLETED: 'completed',
  ABANDONED: 'abandoned'
})

const RUN_EVENT = Object.freeze({
  PAUSE: 'pause',
  RESUME: 'resume',
  FINISH: 'finish',
  ABANDON: 'abandon'
})

const STEP_STATUS = Object.freeze({
  OFFERED: 'offered',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  SKIPPED: 'skipped',
  FAILED: 'failed',
  INTERRUPTED: 'interrupted'
})

const STEP_EVENT = Object.freeze({
  START: 'start',
  COMPLETE: 'complete',
  SKIP: 'skip',
  FAIL: 'fail',
  INTERRUPT: 'interrupt'
})

const RUN_TRANSITIONS = Object.freeze({
  [RUN_STATUS.ACTIVE]: {
    [RUN_EVENT.PAUSE]: RUN_STATUS.PAUSED,
    [RUN_EVENT.FINISH]: RUN_STATUS.COMPLETED,
    [RUN_EVENT.ABANDON]: RUN_STATUS.ABANDONED
  },
  [RUN_STATUS.PAUSED]: {
    [RUN_EVENT.RESUME]: RUN_STATUS.ACTIVE,
    [RUN_EVENT.FINISH]: RUN_STATUS.COMPLETED,
    [RUN_EVENT.ABANDON]: RUN_STATUS.ABANDONED
  },
  [RUN_STATUS.COMPLETED]: {},
  [RUN_STATUS.ABANDONED]: {}
})

const STEP_TRANSITIONS = Object.freeze({
  [STEP_STATUS.OFFERED]: {
    [STEP_EVENT.START]: STEP_STATUS.IN_PROGRESS,
    [STEP_EVENT.SKIP]: STEP_STATUS.SKIPPED,
    [STEP_EVENT.FAIL]: STEP_STATUS.FAILED
  },
  [STEP_STATUS.IN_PROGRESS]: {
    [STEP_EVENT.COMPLETE]: STEP_STATUS.COMPLETED,
    [STEP_EVENT.SKIP]: STEP_STATUS.SKIPPED,
    [STEP_EVENT.FAIL]: STEP_STATUS.FAILED,
    [STEP_EVENT.INTERRUPT]: STEP_STATUS.INTERRUPTED
  },
  [STEP_STATUS.COMPLETED]: {},
  [STEP_STATUS.SKIPPED]: {},
  [STEP_STATUS.FAILED]: {},
  [STEP_STATUS.INTERRUPTED]: {}
})

// Statuts d'étape qui ne changent plus : l'étape ne peut plus être exécutée ni reproposée telle quelle.
const TERMINAL_STEP_STATUSES = Object.freeze([
  STEP_STATUS.COMPLETED,
  STEP_STATUS.SKIPPED,
  STEP_STATUS.FAILED,
  STEP_STATUS.INTERRUPTED
])

// Statuts de parcours qui n'acceptent plus aucun événement.
const TERMINAL_RUN_STATUSES = Object.freeze([RUN_STATUS.COMPLETED, RUN_STATUS.ABANDONED])

function applyTransition(table, current, event, label) {
  const row = table[current]
  if (!row) {
    throw Object.assign(new Error(`${label} : état inconnu « ${current} »`), { statusCode: 400 })
  }
  const next = row[event]
  if (next) return { status: next, changed: true }
  // Idempotence : l'événement a déjà produit l'état courant.
  const alreadyApplied = Object.keys(table).some((from) => table[from][event] === current)
  if (alreadyApplied) return { status: current, changed: false }
  throw Object.assign(new Error(`${label} : l'action « ${event} » est impossible depuis l'état « ${current} »`), {
    statusCode: 409
  })
}

/**
 * Applique un événement à un parcours.
 *
 * @param {string} current - Statut courant (RUN_STATUS)
 * @param {string} event - Événement (RUN_EVENT)
 * @returns {{ status: string, changed: boolean }} Nouveau statut ; `changed` vaut false si l'événement était déjà appliqué
 * @throws {Error} statusCode 409 si la transition est impossible, 400 si l'état est inconnu
 */
function nextRunStatus(current, event) {
  return applyTransition(RUN_TRANSITIONS, current, event, 'Parcours')
}

/**
 * Applique un événement à une étape.
 *
 * @param {string} current - Statut courant (STEP_STATUS)
 * @param {string} event - Événement (STEP_EVENT)
 * @returns {{ status: string, changed: boolean }} Nouveau statut ; `changed` vaut false si l'événement était déjà appliqué
 * @throws {Error} statusCode 409 si la transition est impossible, 400 si l'état est inconnu
 */
function nextStepStatus(current, event) {
  return applyTransition(STEP_TRANSITIONS, current, event, 'Étape')
}

module.exports = {
  RUN_STATUS,
  RUN_EVENT,
  STEP_STATUS,
  STEP_EVENT,
  TERMINAL_STEP_STATUSES,
  TERMINAL_RUN_STATUSES,
  nextRunStatus,
  nextStepStatus
}
