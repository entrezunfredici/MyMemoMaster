const { RevisionSession } = require('../models/index')
const leitnerAttemptService = require('./LeitnerAttempt.service')
const policy = require('../helpers/adaptiveRevisionPolicy')
const machine = require('../helpers/adaptiveRevisionStateMachine')

const { ACTIVITY } = policy
const { RUN_STATUS, STEP_STATUS } = machine

// Clôture d'un parcours de révision adaptative (C-07.01) : travail réel, conditions de validation du créneau planifié,
// simulation de ce que le moteur proposerait encore, issue du parcours. Fonctions sans état : le service du parcours
// les appelle en leur passant le parcours, ses étapes et, pour la simulation, sa propre fonction de décision.

// Rejoue le moteur comme si l'étape courante était terminée, sans rien écrire : que proposerait-il encore ? Une
// consultation (carte mentale, remédiation) est supposée faite et la simulation continue, car elle n'est jamais
// exigée ; des cartes ou un exercice à proposer arrêtent la simulation (il reste du travail prévu).
async function simulateRemainingPlan(run, rows, decide) {
  const asActive = { ...(typeof run.get === 'function' ? run.get({ plain: true }) : run), status: RUN_STATUS.ACTIVE }
  const simulated = rows.map((r) => ({ ...r }))
  const last = simulated[simulated.length - 1]
  if (last && ![STEP_STATUS.COMPLETED, STEP_STATUS.SKIPPED, STEP_STATUS.FAILED].includes(last.status)) {
    last.status = STEP_STATUS.COMPLETED
  }
  for (let i = 0; i < 6; i++) {
    const decision = await decide(asActive, simulated)
    if ([ACTIVITY.SUMMARY, ACTIVITY.STOP].includes(decision.type)) return { nothingLeft: true, decision }
    if ([ACTIVITY.LEITNER, ACTIVITY.TARGETED_RECALL, ACTIVITY.EXERCISE].includes(decision.type)) {
      return { nothingLeft: false, decision }
    }
    simulated.push({
      sequence: simulated.reduce((max, s) => Math.max(max, s.sequence), 0) + 1,
      activityType: decision.type,
      status: STEP_STATUS.COMPLETED,
      reasonCode: decision.reasonCode,
      parameters: decision.parameters
    })
  }
  return { nothingLeft: false, decision: null }
}

// Travail réellement effectué dans le parcours (spec §10.4) : une consultation de carte mentale terminée, un exercice
// terminé, ou au moins une carte répondue. Un clic « Continuer » sans carte traitée ne compte pas.
async function hasWorkDone(run, steps) {
  const consulted = steps.some(
    (s) => [ACTIVITY.MINDMAP, ACTIVITY.REMEDIATION, ACTIVITY.EXERCISE].includes(s.activityType) && s.status === STEP_STATUS.COMPLETED
  )
  if (consulted) return true
  const { attemptedCardIds } = await leitnerAttemptService.getRunAttempts(run.id, run.userId)
  return attemptedCardIds.length > 0
}

// Conditions de validation du créneau planifié (règle du produit, 2026-12-05) :
//   - le moteur est arrivé au bilan : il n'a plus rien à proposer ;
//   - chaque carte proposée dans un bloc Leitner ou un rappel ciblé a été validée par l'étudiant (réponse, ou « je ne
//     sais pas » : une tentative est journalisée dans les deux cas) ;
//   - chaque exercice proposé est terminé, son résultat enregistré ;
//   - un travail réel a eu lieu.
// Une étape invalidée (ressource supprimée, accès révoqué : `failed`) n'est pas exigée. Une étape passée (`skipped`)
// reste exigée : passer un bloc entier n'est pas l'avoir fait. La carte mentale n'est jamais exigée.
// `current` : étape courante, lue avant sa mise à jour de clôture.
async function slotRequirements(run, steps, current = null) {
  const plain = (step) => (typeof step.get === 'function' ? step.get({ plain: true }) : step)
  const rows = steps.map(plain)
  const last = current ? plain(current) : rows[rows.length - 1]
  const atSummary = Boolean(last) && last.activityType === ACTIVITY.SUMMARY
  const required = rows.filter((st) => st.status !== STEP_STATUS.FAILED)

  const requiredCards = new Set()
  required
    .filter((st) => [ACTIVITY.LEITNER, ACTIVITY.TARGETED_RECALL].includes(st.activityType))
    .forEach((st) => ((st.parameters && st.parameters.cardIds) || []).forEach((id) => requiredCards.add(id)))
  const { attemptedCardIds } = await leitnerAttemptService.getRunAttempts(run.id, run.userId)
  const answered = new Set(attemptedCardIds)
  const cardsAnswered = [...requiredCards].filter((id) => answered.has(id)).length

  // Un exercice interrompu par une pause puis reproposé à la reprise n'est exigé qu'une fois (sa dernière étape).
  const exercises = required
    .filter((st) => st.activityType === ACTIVITY.EXERCISE)
    .filter((st, _, all) => st.status !== STEP_STATUS.INTERRUPTED || !all.some((other) => other.sequence > st.sequence))
  const exercisesDone = exercises.filter((st) => st.status === STEP_STATUS.COMPLETED).length

  const workDone = await hasWorkDone(run, rows)
  // `finishable` : tout ce qui a été proposé est fait ; il ne manque que l'atteinte du bilan.
  const finishable = workDone && cardsAnswered === requiredCards.size && exercisesDone === exercises.length
  return {
    complete: atSummary && finishable,
    finishable,
    atSummary,
    workDone,
    cardsRequired: requiredCards.size,
    cardsAnswered,
    exercisesRequired: exercises.length,
    exercisesDone
  }
}

// Issue d'un parcours terminé, pour distinguer l'effort accompli de la réussite et ne jamais confondre une séance
// complète avec la maîtrise du chapitre :
//   completed          travail réel, bilan atteint, toutes les cartes et tous les exercices proposés faits
//   partial            travail réel, mais clôturé avant la fin des activités proposées (ou en en laissant)
//   no_activity_needed aucune activité prioritaire à proposer (rien de dû, rien d'utile)
//   no_work            clôturé sans aucun travail effectué
//   abandoned          abandonné (les résultats déjà enregistrés sont conservés)
// `null` tant que le parcours est actif ou en pause. `slotValidated` : le créneau d'origine est marqué fait.
async function closure(run, steps) {
  const workDone = await hasWorkDone(run, steps)
  const requirements = await slotRequirements(run, steps)
  const terminal = [RUN_STATUS.COMPLETED, RUN_STATUS.ABANDONED].includes(run.status)
  let outcome = null
  if (run.status === RUN_STATUS.ABANDONED) {
    outcome = 'abandoned'
  } else if (terminal) {
    const last = steps[steps.length - 1]
    const atSummary = Boolean(last) && last.activityType === ACTIVITY.SUMMARY
    if (workDone) outcome = requirements.complete ? 'completed' : 'partial'
    else outcome = atSummary && last.reasonCode === 'NO_PRIORITY_ACTIVITY' ? 'no_activity_needed' : 'no_work'
  }
  const slot = run.revisionSessionId ? await RevisionSession.findByPk(run.revisionSessionId) : null
  // `outcome` et `slotValidated` portent déjà le verdict : seule la progression est exposée.
  const { cardsRequired, cardsAnswered, exercisesRequired, exercisesDone } = requirements
  const progress = { cardsRequired, cardsAnswered, exercisesRequired, exercisesDone }
  return { outcome, workDone, slotValidated: Boolean(slot && slot.isDone), requirements: progress }
}

module.exports = { hasWorkDone, slotRequirements, simulateRemainingPlan, closure }
