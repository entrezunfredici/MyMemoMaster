// Textes affichés par le parcours de révision adaptative (C-07.08, spec §8.1 et §8.3). Logique pure : le serveur
// renvoie des codes (type d'activité, raison, issue), le front choisit les mots. Un code inconnu retombe sur une
// valeur neutre plutôt que d'afficher un identifiant technique.

const ACTIVITY_LABELS = {
  MINDMAP: 'Carte mentale',
  REMEDIATION: 'Carte mentale : notions à retravailler',
  LEITNER: 'Révision des cartes',
  TARGETED_RECALL: 'Nouvelle tentative sur vos erreurs',
  EXERCISE: 'Exercices',
  SUMMARY: 'Bilan',
}

// Raisons expliquées à l'étudiant, une phrase courte et sans jargon (exemples du §8.1 de la spec).
const REASON_MESSAGES = {
  INITIAL_LEARNING: 'Vous découvrez ce chapitre : commencez par consulter votre carte mentale.',
  DUE_CARDS: 'Vous avez des cartes à revoir aujourd’hui : entraînez votre mémoire.',
  PRACTICE_DIFFICULTIES: 'Certaines réponses sont à retravailler : revenez sur les notions signalées par votre carte mentale.',
  PERSISTENT_DIFFICULTY: 'Une même notion vous a posé problème plusieurs fois : relisez-la dans votre carte mentale avant de continuer.',
  TARGETED_RETRY: 'Retentez les cartes que vous avez manquées.',
  APPLICATION_OR_EXAM: 'Vos connaissances sont suffisamment consolidées pour tenter ces exercices.',
  WEAKNESS_WITHOUT_DUE_CARDS: 'Aucune carte à revoir, mais une notion reste fragile : consultez-la sur votre carte mentale.',
  NO_RESOURCE: 'Cette séance n’a aucune ressource disponible.',
  NO_PRIORITY_ACTIVITY: 'Aucune activité prioritaire aujourd’hui : vos cartes ne sont pas encore dues.',
  NO_FURTHER_USEFUL_ACTIVITY: 'Vous avez fait le tour de ce qui était utile pour cette séance.',
  TIME_LIMIT: 'Votre créneau est terminé. Votre travail a été enregistré.',
}

// Issue d'un parcours terminé (AdaptiveRevision.service#_closure) : l'effort est valorisé, sans jamais assimiler une
// séance complète à la maîtrise du chapitre.
const OUTCOME_MESSAGES = {
  completed: 'Séance terminée : le travail proposé est fait.',
  partial: 'Séance clôturée avant la fin : le travail réalisé est conservé.',
  no_activity_needed: 'Aucune activité n’était nécessaire aujourd’hui.',
  no_work: 'Séance clôturée sans activité.',
  abandoned: 'Séance abandonnée : vos résultats déjà enregistrés sont conservés.',
}

/** @param {string} type - Type d'activité de l'API @returns {string} Nom affiché de l'activité */
export function activityLabel(type) {
  return ACTIVITY_LABELS[type] || 'Activité'
}

/** @param {string} reasonCode - Raison renvoyée par le moteur @returns {string} Phrase d'explication, ou '' si inconnue */
export function reasonMessage(reasonCode) {
  return REASON_MESSAGES[reasonCode] || ''
}

/**
 * Ce qu'il restait à faire pour valider la séance (cartes non validées, exercices non terminés), en une phrase.
 *
 * @param {{cardsRequired?: number, cardsAnswered?: number, exercisesRequired?: number, exercisesDone?: number}|null} requirements
 * @returns {string} Phrase, ou '' si rien ne manquait
 */
export function remainingWorkMessage(requirements) {
  if (!requirements) return ''
  const cards = Math.max(0, (requirements.cardsRequired ?? 0) - (requirements.cardsAnswered ?? 0))
  const exercises = Math.max(0, (requirements.exercisesRequired ?? 0) - (requirements.exercisesDone ?? 0))
  const parts = []
  if (cards > 0) parts.push(`${cards} carte${cards > 1 ? 's' : ''} à valider`)
  if (exercises > 0) parts.push(`${exercises} exercice${exercises > 1 ? 's' : ''} à terminer`)
  return parts.length ? `Pour valider la séance, il restait : ${parts.join(' et ')}.` : ''
}

/** @param {string|null} outcome - Issue du parcours @returns {string} Phrase de conclusion, ou '' si inconnue */
export function outcomeMessage(outcome) {
  return OUTCOME_MESSAGES[outcome] || ''
}

/**
 * Temps restant affiché en minutes et secondes (« 12:05 »). Les minutes ne passent pas en heures : un budget de 90
 * minutes s'affiche « 90:00 ».
 *
 * @param {number} seconds - Temps restant
 * @returns {string} « mm:ss », « 0:00 » pour une valeur négative ou invalide
 */
export function formatRemaining(seconds) {
  const total = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** @param {number} seconds - Durée estimée @returns {number} Minutes, au moins 1 */
export function estimatedMinutes(seconds) {
  return Math.max(1, Math.round((Number.isFinite(seconds) ? seconds : 0) / 60))
}

/**
 * Motif de clôture à envoyer selon la dernière raison proposée par le moteur : le serveur décide seul de valider
 * ou non le créneau, ce motif ne fait qu'indiquer pourquoi le parcours se termine.
 *
 * @param {string|null} reasonCode - Raison de l'étape de bilan courante
 * @returns {'time_limit'|'no_activity'|'user_finished'}
 */
export function endReasonFor(reasonCode) {
  if (reasonCode === 'TIME_LIMIT') return 'time_limit'
  if (reasonCode === 'NO_PRIORITY_ACTIVITY') return 'no_activity'
  return 'user_finished'
}
