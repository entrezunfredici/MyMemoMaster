// Moteur de décision pur du parcours de révision adaptative (C-07.03, spec §4 à §7 et pseudocode §6.7).
//
// Fonction pure : aucune base de données, aucun réseau, aucune horloge, aucune mutation des entrées.
// Même contexte + même historique + même configuration => même décision (ARE-UT-18).
// Le service (C-07.06) construit `context` et `history` à partir de données validées côté serveur ;
// ce module ne choisit que « la prochaine action admissible ».

// Types d'activités et de décisions retournés par nextActivity().
const ACTIVITY = Object.freeze({
  MINDMAP: 'MINDMAP',
  LEITNER: 'LEITNER',
  REMEDIATION: 'REMEDIATION',
  TARGETED_RECALL: 'TARGETED_RECALL',
  EXERCISE: 'EXERCISE',
  SUMMARY: 'SUMMARY',
  STOP: 'STOP'
})

const MASTERY_LEVEL = Object.freeze({
  UNKNOWN: 'unknown',
  LOW: 'low',
  PARTIAL: 'partial',
  SATISFACTORY: 'satisfactory',
  HIGH: 'high'
})

// Valeurs de départ de la spec §5 : des hypothèses configurables, pas des seuils établis scientifiquement.
// Les clés `defaultSecondsPerCard`, `defaultExerciseSeconds` et `exerciseMasteredRate` n'y figurent pas :
// ajoutées pour rendre `fits()` et `exerciseIsUseful()` calculables en V1 (voir DECISIONS.md).
const DEFAULT_CONFIG = Object.freeze({
  policyVersion: 'are-v1.0',
  lowMastery: 40,
  goodMastery: 70,
  highMastery: 85,
  lowRecall: 50,
  remediationRecall: 70,
  strongRecall: 85,
  minReliableAnswers: 5,
  repeatedFailures: 2,
  maxRemediationCycles: 1,
  maxExerciseSteps: 1,
  minRecallSeconds: 60,
  mapBudgetSeconds: 180,
  summaryReserveSeconds: 30,
  urgentExamDays: 7,
  defaultSecondsPerCard: 30,
  defaultExerciseSeconds: 600,
  exerciseMasteredRate: 85
})

/**
 * Fusionne la configuration fournie avec les valeurs par défaut.
 *
 * @param {Object} [config] - Surcharges partielles
 * @returns {Object} Configuration complète (nouvel objet)
 */
function resolveConfig(config) {
  return { ...DEFAULT_CONFIG, ...(config || {}) }
}

/**
 * Indicateur de mémorisation M : pourcentage de cartes dans les boîtes 4 et 5 (spec §4.1).
 *
 * @param {Object} params
 * @param {number} params.totalCards - Nombre total de cartes accessibles du système
 * @param {Object} [params.boxCounts] - Nombre de cartes par numéro de boîte, ex. { 4: 3, 5: 2 }
 * @returns {number|null} M entre 0 et 100, ou null si aucune carte (absence de mesure, pas 0)
 */
function computeMastery({ totalCards, boxCounts } = {}) {
  if (!Number.isFinite(totalCards) || totalCards <= 0) return null
  const counts = boxCounts || {}
  const mastered = (Number(counts[4]) || 0) + (Number(counts[5]) || 0)
  return (100 * mastered) / totalCards
}

/**
 * Classe M selon les seuils configurés. Bornes : faible [0, 40[, partielle [40, 70[,
 * satisfaisante [70, 85[, élevée [85, 100] (spec §5).
 *
 * @param {number|null} mastery - Valeur de M
 * @param {Object} [config] - Configuration
 * @returns {string} Une valeur de MASTERY_LEVEL
 */
function classifyMastery(mastery, config) {
  const cfg = resolveConfig(config)
  if (mastery === null || mastery === undefined || !Number.isFinite(mastery)) return MASTERY_LEVEL.UNKNOWN
  if (mastery < cfg.lowMastery) return MASTERY_LEVEL.LOW
  if (mastery < cfg.goodMastery) return MASTERY_LEVEL.PARTIAL
  if (mastery < cfg.highMastery) return MASTERY_LEVEL.SATISFACTORY
  return MASTERY_LEVEL.HIGH
}

/**
 * Taux de rappel actif sur les premières tentatives fiables, avec la taille de l'échantillon (spec §4.2).
 * Seule la première tentative de chaque carte dans le parcours compte ; une tentative suivante
 * (consolidation) ne gonfle jamais le taux. Une première tentative non fiable (correction dégradée,
 * erreur technique) est exclue du taux sans être remplacée par la suivante.
 *
 * @param {Array<{cardId: *, correct: boolean, reliable: boolean}>} attempts - Tentatives, ordre chronologique
 * @returns {{rate: number|null, sample: number, correct: number, excluded: number, failedCardIds: Array}}
 *   Taux en % (null si aucune donnée fiable), nombre de réponses fiables, nombre de bonnes réponses parmi elles,
 *   nombre de premières tentatives exclues (non fiables) et cartes dont la première tentative fiable est fausse
 */
function computeRecallRate(attempts) {
  const seen = new Set()
  const failedCardIds = []
  let sample = 0
  let correct = 0
  let excluded = 0
  for (const attempt of attempts || []) {
    if (seen.has(attempt.cardId)) continue
    seen.add(attempt.cardId)
    if (attempt.reliable !== true) {
      excluded += 1
      continue
    }
    sample += 1
    if (attempt.correct === true) correct += 1
    else failedCardIds.push(attempt.cardId)
  }
  return { rate: sample === 0 ? null : (100 * correct) / sample, sample, correct, excluded, failedCardIds }
}

/**
 * Taux de rappel utilisable pour décider : null tant que l'échantillon est trop petit.
 *
 * @param {Array} attempts - Voir computeRecallRate
 * @param {number} [minReliableAnswers] - Échantillon minimal (5 par défaut)
 * @returns {number|null} R en %, ou null si moins de `minReliableAnswers` réponses fiables
 */
function reliableFirstAttemptRate(attempts, minReliableAnswers = DEFAULT_CONFIG.minReliableAnswers) {
  const { rate, sample } = computeRecallRate(attempts)
  return sample < minReliableAnswers ? null : rate
}

/**
 * Indicateur d'application A : moyenne des scores normalisés des 3 dernières tentatives valides (spec §4.3).
 *
 * @param {Array<{score: number, total: number, valid?: boolean}>} attempts - Tentatives, de la plus ancienne à la plus récente
 * @returns {number|null} A en %, ou null si aucun résultat exploitable (jamais 0 par défaut)
 */
function computeApplicationRate(attempts) {
  const valid = (attempts || []).filter(
    (a) => a && a.valid !== false && Number.isFinite(a.score) && Number.isFinite(a.total) && a.total > 0
  )
  const lastThree = valid.slice(-3)
  if (lastThree.length === 0) return null
  const sum = lastThree.reduce((acc, a) => acc + (100 * a.score) / a.total, 0)
  return sum / lastThree.length
}

/**
 * Détecte un blocage local confirmé (erreurs fiables répétées sur une carte ou une notion).
 * Désactivé tant que l'historique des erreurs n'est pas journalisé : on ne le déduit jamais
 * des compteurs cumulés (spec §10.2).
 *
 * @param {Object} context - Contexte ; `errorHistoryAvailable` doit valoir true
 * @param {Object} history - Historique ; `reliableFailureCounts` : { clé: nombre d'erreurs fiables }
 * @param {Object} [config] - Configuration
 * @returns {boolean} true si au moins une clé atteint le seuil `repeatedFailures`
 */
function hasConfirmedRepeatedFailures(context, history, config) {
  const cfg = resolveConfig(config)
  if (!context || context.errorHistoryAvailable !== true) return false
  const counts = (history && history.reliableFailureCounts) || {}
  return Object.values(counts).some((n) => Number(n) >= cfg.repeatedFailures)
}

function normalizeHistory(history) {
  return {
    paused: false,
    abandoned: false,
    hasStartedActivity: false,
    hasNewPracticeResult: false,
    remediationCount: 0,
    declinedRemediation: false,
    remediationDone: false,
    targetedRecallResolved: false,
    declinedLeitner: false,
    declinedExercise: false,
    declinedMindMap: false,
    leitnerBlockWithoutProgress: false,
    exerciseCount: 0,
    exerciseConceptGap: false,
    mapVisited: false,
    attemptedCardIds: [],
    firstAttempts: [],
    reliableFailureCounts: {},
    ...(history || {})
  }
}

function normalizeContext(context) {
  return {
    chapterIsNew: false,
    errorHistoryAvailable: false,
    hasFailedCards: false,
    failedCardIds: [],
    failedCardsDueNow: false,
    practiceOnlyModeAvailable: false,
    hasKnownWeakness: false,
    examIsUrgent: false,
    exerciseIsGuided: false,
    applicationRate: null,
    dueCards: [],
    exercise: null,
    ...context,
    resources: { hasMindMap: false, hasLeitner: false, hasExercise: false, ...(context.resources || {}) }
  }
}

// Temps utilisable pour une activité : le budget restant moins la réserve du bilan.
function usableSeconds(context, cfg) {
  return Math.max(0, context.remainingSeconds - cfg.summaryReserveSeconds)
}

function exerciseEstimatedSeconds(context, cfg) {
  const estimate = context.exercise && context.exercise.estimatedSeconds
  return Number.isFinite(estimate) ? estimate : cfg.defaultExerciseSeconds
}

// fits() : l'activité tient dans le budget restant, correction et réserve de bilan comprises.
function fits(type, context, cfg) {
  const usable = usableSeconds(context, cfg)
  switch (type) {
    case ACTIVITY.MINDMAP:
    case ACTIVITY.REMEDIATION:
      return usable >= cfg.mapBudgetSeconds
    case ACTIVITY.TARGETED_RECALL:
    case ACTIVITY.LEITNER:
      return usable >= cfg.minRecallSeconds && Math.floor(usable / cfg.defaultSecondsPerCard) >= 1
    case ACTIVITY.EXERCISE:
      // CHOIX: ne jamais tronquer un exercice assigné : s'il ne tient pas, on ne le lance pas
      // RAISON: spec §7.1 (la série est proposée ultérieurement)
      return usable >= exerciseEstimatedSeconds(context, cfg)
    default:
      return false
  }
}

// Ensemble fini et ordonné de cartes dues non encore traitées dans ce parcours (sans doublon).
function selectDueUnattemptedCards(context, history) {
  const attempted = new Set(history.attemptedCardIds)
  const seen = new Set()
  const cards = []
  for (const card of context.dueCards) {
    const id = card && typeof card === 'object' ? card.id : card
    if (attempted.has(id) || seen.has(id)) continue
    seen.add(id)
    cards.push(id)
  }
  return cards
}

function limitByTime(cardIds, context, cfg) {
  const maxByTime = Math.floor(usableSeconds(context, cfg) / cfg.defaultSecondsPerCard)
  return cardIds.slice(0, Math.max(0, maxByTime))
}

// Un exercice est utile s'il n'est pas déjà maîtrisé, sauf examen proche (spec §6.5, §7.3).
function exerciseIsUseful(context, cfg) {
  if (context.examIsUrgent) return true
  const a = context.applicationRate
  return a === null || a === undefined || a < cfg.exerciseMasteredRate
}

function decision(type, reasonCode, extra) {
  return { type, reasonCode, estimatedSeconds: 0, parameters: {}, ...(extra || {}) }
}

/**
 * Choisit la prochaine activité admissible du parcours (pseudocode spec §6.7).
 *
 * @param {Object} context - Contexte validé côté serveur
 * @param {number} context.remainingSeconds - Temps actif restant du budget de séance
 * @param {{hasMindMap: boolean, hasLeitner: boolean, hasExercise: boolean}} context.resources - Ressources accessibles
 * @param {boolean} [context.chapterIsNew] - Chapitre explicitement nouveau
 * @param {Array<{id: *}|*>} [context.dueCards] - Cartes dues retournées par le moteur Leitner officiel
 * @param {boolean} [context.errorHistoryAvailable] - Historique d'erreurs fiable disponible (sinon blocage persistant désactivé)
 * @param {boolean} [context.hasFailedCards] - Cartes échouées dans ce parcours
 * @param {Array} [context.failedCardIds] - Identifiants de ces cartes : bornent le rappel ciblé (vide : pas de borne)
 * @param {boolean} [context.failedCardsDueNow] - Ces cartes sont dues maintenant (rappel officiel)
 * @param {boolean} [context.practiceOnlyModeAvailable] - Entraînement séparé sans effet sur les boîtes disponible
 * @param {boolean} [context.hasKnownWeakness] - Faiblesse identifiée sans carte due
 * @param {boolean} [context.examIsUrgent] - Examen explicitement lié à moins de `urgentExamDays` jours
 * @param {boolean} [context.exerciseIsGuided] - L'exercice est un exemple guidé
 * @param {number|null} [context.applicationRate] - A, null si inconnu
 * @param {{estimatedSeconds?: number}|null} [context.exercise] - Série liée
 * @param {Object} [history] - Historique du parcours (drapeaux, quotas, premières tentatives)
 * @param {Object} [config] - Surcharges de DEFAULT_CONFIG
 * @returns {{type: string, reasonCode: string, estimatedSeconds: number, parameters: Object}} Décision
 * @throws {TypeError} Si le contexte est absent ou si `remainingSeconds` n'est pas un nombre fini
 */
function nextActivity(context, history, config) {
  if (!context || typeof context !== 'object') {
    throw new TypeError('Le contexte de révision est obligatoire')
  }
  if (!Number.isFinite(context.remainingSeconds)) {
    throw new TypeError('Le temps restant du contexte doit être un nombre fini')
  }
  const cfg = resolveConfig(config)
  const ctx = normalizeContext(context)
  const hist = normalizeHistory(history)

  if (hist.paused) return decision(ACTIVITY.STOP, 'PAUSED')
  if (hist.abandoned) return decision(ACTIVITY.STOP, 'ABANDONED')

  if (ctx.remainingSeconds <= cfg.summaryReserveSeconds) {
    return decision(ACTIVITY.SUMMARY, 'TIME_LIMIT')
  }

  const { hasMindMap, hasLeitner, hasExercise } = ctx.resources
  if (!hasMindMap && !hasLeitner && !hasExercise) {
    return decision(ACTIVITY.SUMMARY, 'NO_RESOURCE')
  }

  // R vaut null si l'échantillon est insuffisant ou la correction non fiable : jamais de niveau inféré.
  const recallRate = reliableFirstAttemptRate(hist.firstAttempts, cfg.minReliableAnswers)
  const persistentBlock = hasConfirmedRepeatedFailures(ctx, hist, cfg)
  const weakRecall = recallRate !== null && recallRate < cfg.remediationRecall
  const needRemediation = weakRecall || persistentBlock || hist.exerciseConceptGap
  const mindMapOffered = hist.mapVisited || hist.declinedMindMap
  const remediationAllowed =
    hasMindMap &&
    hist.remediationCount < cfg.maxRemediationCycles &&
    !hist.declinedRemediation &&
    fits(ACTIVITY.REMEDIATION, ctx, cfg)

  // Acquisition ou remédiation anticipée, avant toute activité.
  if (!hist.hasStartedActivity && hasMindMap && !mindMapOffered && fits(ACTIVITY.MINDMAP, ctx, cfg)) {
    if (ctx.chapterIsNew) {
      return decision(ACTIVITY.MINDMAP, 'INITIAL_LEARNING', { estimatedSeconds: cfg.mapBudgetSeconds })
    }
    if (persistentBlock && hist.remediationCount < cfg.maxRemediationCycles) {
      return decision(ACTIVITY.REMEDIATION, 'PERSISTENT_DIFFICULTY', { estimatedSeconds: cfg.mapBudgetSeconds })
    }
  }

  // Remédiation après un résultat : consommé une seule fois, jamais en boucle.
  if (hist.hasNewPracticeResult && needRemediation && remediationAllowed) {
    return decision(ACTIVITY.REMEDIATION, 'PRACTICE_DIFFICULTIES', {
      estimatedSeconds: cfg.mapBudgetSeconds,
      parameters: { severity: recallRate !== null && recallRate < cfg.lowRecall ? 'high' : 'normal' }
    })
  }

  // Après la remédiation : une seule nouvelle tentative ciblée, sans rappel anticipé officiel forcé.
  if (hist.remediationDone && !hist.targetedRecallResolved) {
    if (ctx.hasFailedCards && fits(ACTIVITY.TARGETED_RECALL, ctx, cfg)) {
      if (ctx.failedCardsDueNow || ctx.practiceOnlyModeAvailable) {
        // Rappel officiel : seules les cartes échouées encore dues ; entraînement séparé : toutes les échouées.
        const due = new Set(ctx.dueCards.map((card) => (card && typeof card === 'object' ? card.id : card)))
        const cardIds = ctx.failedCardsDueNow ? ctx.failedCardIds.filter((id) => due.has(id)) : ctx.failedCardIds
        return decision(ACTIVITY.TARGETED_RECALL, 'TARGETED_RETRY', {
          estimatedSeconds: cfg.minRecallSeconds,
          parameters: { officialReview: ctx.failedCardsDueNow === true, cardIds }
        })
      }
    }
  }

  // Rappel officiel : cartes dues non traitées, volume borné par le temps restant.
  if (hasLeitner && !hist.declinedLeitner && !hist.leitnerBlockWithoutProgress) {
    const cards = selectDueUnattemptedCards(ctx, hist)
    if (cards.length > 0 && fits(ACTIVITY.LEITNER, ctx, cfg)) {
      const limited = limitByTime(cards, ctx, cfg)
      return decision(ACTIVITY.LEITNER, 'DUE_CARDS', {
        estimatedSeconds: limited.length * cfg.defaultSecondsPerCard,
        parameters: { maxCards: limited.length, cardIds: limited }
      })
    }
  }

  // Exercices : pas de verrou global sur M ; une difficulté de rappel n'oriente vers un exercice
  // que s'il est guidé ou si un examen est proche.
  if (hasExercise && hist.exerciseCount < cfg.maxExerciseSteps) {
    if (!hist.declinedExercise && fits(ACTIVITY.EXERCISE, ctx, cfg) && exerciseIsUseful(ctx, cfg)) {
      if (!weakRecall || ctx.exerciseIsGuided || ctx.examIsUrgent) {
        return decision(ACTIVITY.EXERCISE, 'APPLICATION_OR_EXAM', {
          estimatedSeconds: exerciseEstimatedSeconds(ctx, cfg)
        })
      }
    }
  }

  // Alternative simple : faiblesse connue sans carte due.
  if (hasMindMap && ctx.hasKnownWeakness && !mindMapOffered && fits(ACTIVITY.MINDMAP, ctx, cfg)) {
    return decision(ACTIVITY.MINDMAP, 'WEAKNESS_WITHOUT_DUE_CARDS', { estimatedSeconds: cfg.mapBudgetSeconds })
  }

  return decision(
    ACTIVITY.SUMMARY,
    hist.hasStartedActivity ? 'NO_FURTHER_USEFUL_ACTIVITY' : 'NO_PRIORITY_ACTIVITY'
  )
}

module.exports = {
  ACTIVITY,
  MASTERY_LEVEL,
  DEFAULT_CONFIG,
  resolveConfig,
  computeMastery,
  classifyMastery,
  computeRecallRate,
  reliableFirstAttemptRate,
  computeApplicationRate,
  hasConfirmedRepeatedFailures,
  nextActivity
}
