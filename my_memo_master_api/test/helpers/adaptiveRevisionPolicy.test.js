const {
  ACTIVITY,
  MASTERY_LEVEL,
  DEFAULT_CONFIG,
  computeMastery,
  classifyMastery,
  computeRecallRate,
  reliableFirstAttemptRate,
  computeApplicationRate,
  hasConfirmedRepeatedFailures,
  nextActivity
} = require('../../helpers/adaptiveRevisionPolicy')

// Génère `total` premières tentatives fiables dont `correct` sont justes (cartes distinctes).
const attempts = (correct, total) =>
  Array.from({ length: total }, (_, i) => ({ cardId: `c${i}`, correct: i < correct, reliable: true }))

const cards = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }))

const makeContext = (overrides = {}) => ({
  remainingSeconds: 1800,
  resources: { hasMindMap: true, hasLeitner: true, hasExercise: false },
  chapterIsNew: false,
  dueCards: cards(10),
  ...overrides
})

describe('computeMastery', () => {
  it('computeMastery - cartes dans les boîtes 4 et 5 - retourne le pourcentage', () => {
    expect(computeMastery({ totalCards: 10, boxCounts: { 1: 2, 2: 2, 3: 1, 4: 3, 5: 2 } })).toBe(50)
  })

  it('computeMastery - aucune carte - retourne null et non 0', () => {
    expect(computeMastery({ totalCards: 0, boxCounts: {} })).toBeNull()
    expect(computeMastery()).toBeNull()
  })

  it('computeMastery - boîtes 4 et 5 absentes - retourne 0', () => {
    expect(computeMastery({ totalCards: 4, boxCounts: { 1: 4 } })).toBe(0)
  })
})

describe('classifyMastery', () => {
  // ARE-UT-20
  it('classifyMastery - bornes 40, 70 et 85 - classe sans ambiguïté', () => {
    expect(classifyMastery(39.99)).toBe(MASTERY_LEVEL.LOW)
    expect(classifyMastery(40)).toBe(MASTERY_LEVEL.PARTIAL)
    expect(classifyMastery(69.99)).toBe(MASTERY_LEVEL.PARTIAL)
    expect(classifyMastery(70)).toBe(MASTERY_LEVEL.SATISFACTORY)
    expect(classifyMastery(84.99)).toBe(MASTERY_LEVEL.SATISFACTORY)
    expect(classifyMastery(85)).toBe(MASTERY_LEVEL.HIGH)
    expect(classifyMastery(0)).toBe(MASTERY_LEVEL.LOW)
    expect(classifyMastery(100)).toBe(MASTERY_LEVEL.HIGH)
  })

  it('classifyMastery - valeur absente - retourne unknown', () => {
    expect(classifyMastery(null)).toBe(MASTERY_LEVEL.UNKNOWN)
    expect(classifyMastery(undefined)).toBe(MASTERY_LEVEL.UNKNOWN)
    expect(classifyMastery(NaN)).toBe(MASTERY_LEVEL.UNKNOWN)
  })

  it('classifyMastery - seuils surchargés - applique la configuration', () => {
    expect(classifyMastery(50, { lowMastery: 60 })).toBe(MASTERY_LEVEL.LOW)
  })
})

describe('computeRecallRate / reliableFirstAttemptRate', () => {
  // ARE-UT-06
  it('reliableFirstAttemptRate - 2 bonnes réponses sur 2 - retourne null (échantillon insuffisant)', () => {
    expect(reliableFirstAttemptRate(attempts(2, 2))).toBeNull()
    expect(computeRecallRate(attempts(2, 2))).toMatchObject({ rate: 100, sample: 2 })
  })

  it('reliableFirstAttemptRate - 5 réponses fiables - retourne le taux', () => {
    expect(reliableFirstAttemptRate(attempts(3, 5))).toBe(60)
  })

  // ARE-UT-19
  it('computeRecallRate - nouvelle tentative correcte après un échec - ne gonfle pas le taux', () => {
    const list = [
      { cardId: 'a', correct: false, reliable: true },
      { cardId: 'a', correct: true, reliable: true }
    ]
    expect(computeRecallRate(list)).toMatchObject({ rate: 0, sample: 1, correct: 0, failedCardIds: ['a'] })
  })

  // ARE-UT-16
  it('computeRecallRate - correction dégradée ou erreur technique - exclue du taux', () => {
    const list = [
      { cardId: 'a', correct: false, reliable: false },
      { cardId: 'b', correct: false, reliable: false },
      { cardId: 'c', correct: true, reliable: true }
    ]
    expect(computeRecallRate(list)).toMatchObject({ rate: 100, sample: 1, correct: 1, excluded: 2, failedCardIds: [] })
  })

  it('computeRecallRate - première tentative non fiable puis réussie - la seconde ne remplace pas la première', () => {
    const list = [
      { cardId: 'a', correct: false, reliable: false },
      { cardId: 'a', correct: true, reliable: true }
    ]
    expect(computeRecallRate(list)).toMatchObject({ rate: null, sample: 0, excluded: 1 })
  })

  it('computeRecallRate - aucune donnée - retourne null', () => {
    const empty = { rate: null, sample: 0, correct: 0, excluded: 0, failedCardIds: [] }
    expect(computeRecallRate([])).toEqual(empty)
    expect(computeRecallRate(undefined)).toEqual(empty)
  })
})

describe('computeApplicationRate', () => {
  // ARE-UT-15
  it('computeApplicationRate - aucun résultat - retourne null et non 0', () => {
    expect(computeApplicationRate([])).toBeNull()
    expect(computeApplicationRate(undefined)).toBeNull()
  })

  it('computeApplicationRate - plus de 3 tentatives - moyenne des 3 dernières valides', () => {
    const list = [
      { score: 0, total: 10 },
      { score: 5, total: 10 },
      { score: 8, total: 10 },
      { score: 10, total: 10 }
    ]
    expect(computeApplicationRate(list)).toBeCloseTo((50 + 80 + 100) / 3)
  })

  it('computeApplicationRate - tentatives invalides ou total nul - ignorées', () => {
    const list = [
      { score: 3, total: 0 },
      { score: 9, total: 10, valid: false },
      { score: 6, total: 10 }
    ]
    expect(computeApplicationRate(list)).toBe(60)
  })
})

describe('hasConfirmedRepeatedFailures', () => {
  it('hasConfirmedRepeatedFailures - historique non disponible - désactivé même avec des compteurs', () => {
    expect(hasConfirmedRepeatedFailures({ errorHistoryAvailable: false }, { reliableFailureCounts: { 'card:1': 5 } })).toBe(false)
  })

  it('hasConfirmedRepeatedFailures - seuil atteint - retourne true', () => {
    expect(hasConfirmedRepeatedFailures({ errorHistoryAvailable: true }, { reliableFailureCounts: { 'card:1': 2 } })).toBe(true)
  })

  it('hasConfirmedRepeatedFailures - seuil non atteint - retourne false', () => {
    expect(hasConfirmedRepeatedFailures({ errorHistoryAvailable: true }, { reliableFailureCounts: { 'card:1': 1 } })).toBe(false)
  })
})

describe('nextActivity - première activité', () => {
  // ARE-UT-01
  it('nextActivity - nouveau chapitre avec carte mentale et budget - propose la carte mentale', () => {
    const result = nextActivity(makeContext({ chapterIsNew: true }), {})
    expect(result.type).toBe(ACTIVITY.MINDMAP)
    expect(result.reasonCode).toBe('INITIAL_LEARNING')
  })

  // ARE-UT-02
  it('nextActivity - chapitre connu avec cartes dues - propose le rappel Leitner', () => {
    const result = nextActivity(makeContext(), {})
    expect(result.type).toBe(ACTIVITY.LEITNER)
    expect(result.reasonCode).toBe('DUE_CARDS')
    expect(result.parameters.maxCards).toBe(10)
  })

  // ARE-UT-03
  it('nextActivity - maîtrise faible sans preuve de difficulté persistante - rappel et non relecture imposée', () => {
    const result = nextActivity(makeContext({ mastery: 20 }), {})
    expect(result.type).toBe(ACTIVITY.LEITNER)
  })

  it('nextActivity - blocage persistant confirmé avant toute activité - remédiation anticipée', () => {
    const context = makeContext({ errorHistoryAvailable: true })
    const result = nextActivity(context, { reliableFailureCounts: { 'card:4': 2 } })
    expect(result.type).toBe(ACTIVITY.REMEDIATION)
    expect(result.reasonCode).toBe('PERSISTENT_DIFFICULTY')
  })

  it('nextActivity - historique d\'erreurs non disponible - blocage persistant ignoré', () => {
    const result = nextActivity(makeContext({ errorHistoryAvailable: false }), { reliableFailureCounts: { 'card:4': 9 } })
    expect(result.type).toBe(ACTIVITY.LEITNER)
  })
})

describe('nextActivity - transitions après un résultat', () => {
  const afterPractice = (correct, total, extra = {}) => ({
    hasStartedActivity: true,
    hasNewPracticeResult: true,
    firstAttempts: attempts(correct, total),
    attemptedCardIds: [],
    ...extra
  })

  // ARE-UT-04
  it('nextActivity - R = 49 % sur 100 réponses fiables - remédiation prioritaire', () => {
    const result = nextActivity(makeContext(), afterPractice(49, 100))
    expect(result.type).toBe(ACTIVITY.REMEDIATION)
    expect(result.parameters.severity).toBe('high')
  })

  // ARE-UT-05
  it('nextActivity - R = 69 % - remédiation ; R = 70 % - pas de remédiation sur ce seul signal', () => {
    const at69 = nextActivity(makeContext(), afterPractice(69, 100))
    expect(at69.type).toBe(ACTIVITY.REMEDIATION)
    expect(at69.parameters.severity).toBe('normal')
    const at70 = nextActivity(makeContext(), afterPractice(70, 100))
    expect(at70.type).toBe(ACTIVITY.LEITNER)
  })

  // ARE-UT-06 (côté décision)
  it('nextActivity - 2 bonnes réponses sur 2 - aucune conclusion de maîtrise ni de remédiation', () => {
    const result = nextActivity(makeContext(), afterPractice(2, 2))
    expect(result.type).toBe(ACTIVITY.LEITNER)
  })

  it('nextActivity - 2 mauvaises réponses sur 2 - pas de remédiation (échantillon insuffisant)', () => {
    const result = nextActivity(makeContext(), afterPractice(0, 2))
    expect(result.type).toBe(ACTIVITY.LEITNER)
  })

  // ARE-UT-07
  it('nextActivity - R élevé et blocage local confirmé - remédiation malgré le bon score global', () => {
    const context = makeContext({ errorHistoryAvailable: true })
    const result = nextActivity(context, afterPractice(90, 100, { reliableFailureCounts: { 'node:7': 2 } }))
    expect(result.type).toBe(ACTIVITY.REMEDIATION)
  })

  // ARE-UT-08
  it('nextActivity - quota de remédiation épuisé - pas de nouvelle remédiation automatique', () => {
    const result = nextActivity(makeContext(), afterPractice(20, 100, { remediationCount: 1 }))
    expect(result.type).not.toBe(ACTIVITY.REMEDIATION)
    expect(result.type).toBe(ACTIVITY.LEITNER)
  })

  it('nextActivity - remédiation déjà refusée - pas reproposée', () => {
    const result = nextActivity(makeContext(), afterPractice(20, 100, { declinedRemediation: true }))
    expect(result.type).toBe(ACTIVITY.LEITNER)
  })

  it('nextActivity - remédiation sans carte mentale - passe à l\'activité suivante', () => {
    const context = makeContext({ resources: { hasMindMap: false, hasLeitner: true, hasExercise: false } })
    const result = nextActivity(context, afterPractice(20, 100))
    expect(result.type).toBe(ACTIVITY.LEITNER)
  })

  it('nextActivity - résultat déjà consommé - pas de remédiation répétée', () => {
    const result = nextActivity(makeContext(), afterPractice(20, 100, { hasNewPracticeResult: false }))
    expect(result.type).toBe(ACTIVITY.LEITNER)
  })

  it('nextActivity - lacune de concept relevée en exercice - remédiation possible', () => {
    const context = makeContext({ resources: { hasMindMap: true, hasLeitner: false, hasExercise: true } })
    const result = nextActivity(context, { hasStartedActivity: true, hasNewPracticeResult: true, exerciseConceptGap: true })
    expect(result.type).toBe(ACTIVITY.REMEDIATION)
  })
})

describe('nextActivity - rappel ciblé', () => {
  const afterRemediation = { hasStartedActivity: true, remediationDone: true, remediationCount: 1, targetedRecallResolved: false }

  it('nextActivity - cartes échouées dues maintenant - rappel ciblé officiel', () => {
    const context = makeContext({ hasFailedCards: true, failedCardsDueNow: true, dueCards: [] })
    const result = nextActivity(context, afterRemediation)
    expect(result.type).toBe(ACTIVITY.TARGETED_RECALL)
    expect(result.parameters.officialReview).toBe(true)
  })

  it('nextActivity - cartes échouées non dues avec entraînement séparé - rappel ciblé sans effet officiel', () => {
    const context = makeContext({ hasFailedCards: true, practiceOnlyModeAvailable: true, dueCards: [] })
    const result = nextActivity(context, afterRemediation)
    expect(result.type).toBe(ACTIVITY.TARGETED_RECALL)
    expect(result.parameters.officialReview).toBe(false)
  })

  it('nextActivity - rappel ciblé officiel - ne propose que les cartes échouées encore dues', () => {
    const context = makeContext({ hasFailedCards: true, failedCardsDueNow: true, failedCardIds: [2, 3, 4], dueCards: [{ id: 3 }, { id: 9 }] })
    const result = nextActivity(context, afterRemediation)
    expect(result.parameters).toEqual({ officialReview: true, cardIds: [3] })
  })

  it('nextActivity - rappel ciblé en entraînement séparé - propose toutes les cartes échouées', () => {
    const context = makeContext({ hasFailedCards: true, practiceOnlyModeAvailable: true, failedCardIds: [2, 3], dueCards: [] })
    const result = nextActivity(context, afterRemediation)
    expect(result.parameters).toEqual({ officialReview: false, cardIds: [2, 3] })
  })

  it('nextActivity - rappel ciblé sans liste d identifiants fournie - cardIds vide (aucune borne)', () => {
    const context = makeContext({ hasFailedCards: true, failedCardsDueNow: true, dueCards: [] })
    expect(nextActivity(context, afterRemediation).parameters.cardIds).toEqual([])
  })

  // ARE-UT-09
  it('nextActivity - cartes échouées non dues et pas de mode entraînement - pas de rappel anticipé officiel', () => {
    const context = makeContext({ hasFailedCards: true, dueCards: [] })
    const result = nextActivity(context, afterRemediation)
    expect(result.type).not.toBe(ACTIVITY.TARGETED_RECALL)
    expect(result.type).toBe(ACTIVITY.SUMMARY)
  })

  it('nextActivity - rappel ciblé déjà résolu - pas reproposé', () => {
    const context = makeContext({ hasFailedCards: true, failedCardsDueNow: true, dueCards: [] })
    const result = nextActivity(context, { ...afterRemediation, targetedRecallResolved: true })
    expect(result.type).toBe(ACTIVITY.SUMMARY)
  })
})

describe('nextActivity - exercices', () => {
  const exerciseOnly = (exercise, extra = {}) =>
    makeContext({
      resources: { hasMindMap: false, hasLeitner: false, hasExercise: true },
      dueCards: [],
      exercise,
      ...extra
    })

  // ARE-UT-10
  it('nextActivity - aucun Leitner et série liée réalisable - propose l\'exercice', () => {
    const result = nextActivity(exerciseOnly({ estimatedSeconds: 600 }), {})
    expect(result.type).toBe(ACTIVITY.EXERCISE)
    expect(result.estimatedSeconds).toBe(600)
  })

  // ARE-UT-13
  it('nextActivity - exercice trop long pour le budget - ne le lance pas automatiquement', () => {
    const result = nextActivity(exerciseOnly({ estimatedSeconds: 1200 }, { remainingSeconds: 600 }), {})
    expect(result.type).toBe(ACTIVITY.SUMMARY)
  })

  it('nextActivity - durée d\'exercice inconnue - utilise la durée par défaut prudente', () => {
    const tooShort = nextActivity(exerciseOnly(null, { remainingSeconds: 300 }), {})
    expect(tooShort.type).toBe(ACTIVITY.SUMMARY)
    const longEnough = nextActivity(exerciseOnly(null, { remainingSeconds: 700 }), {})
    expect(longEnough.type).toBe(ACTIVITY.EXERCISE)
  })

  // ARE-UT-15 (côté décision)
  it('nextActivity - A inconnu - proposé et non traité comme 0 ou comme maîtrisé', () => {
    const result = nextActivity(exerciseOnly({ estimatedSeconds: 300 }, { applicationRate: null }), {})
    expect(result.type).toBe(ACTIVITY.EXERCISE)
  })

  it('nextActivity - exercice déjà maîtrisé et pas d\'examen proche - bilan', () => {
    const result = nextActivity(exerciseOnly({ estimatedSeconds: 300 }, { applicationRate: 95 }), {})
    expect(result.type).toBe(ACTIVITY.SUMMARY)
  })

  it('nextActivity - exercice déjà maîtrisé mais examen proche - propose quand même l\'exercice', () => {
    const result = nextActivity(exerciseOnly({ estimatedSeconds: 300 }, { applicationRate: 95, examIsUrgent: true }), {})
    expect(result.type).toBe(ACTIVITY.EXERCISE)
  })

  it('nextActivity - quota d\'exercices atteint - pas de nouvel exercice', () => {
    const result = nextActivity(exerciseOnly({ estimatedSeconds: 300 }), { exerciseCount: 1, hasStartedActivity: true })
    expect(result.type).toBe(ACTIVITY.SUMMARY)
  })

  it('nextActivity - exercice refusé - pas reproposé', () => {
    const result = nextActivity(exerciseOnly({ estimatedSeconds: 300 }), { declinedExercise: true })
    expect(result.type).toBe(ACTIVITY.SUMMARY)
  })

  it('nextActivity - rappel faible, remédiation consommée, exercice non guidé - bilan', () => {
    const context = exerciseOnly({ estimatedSeconds: 300 })
    const history = {
      hasStartedActivity: true,
      firstAttempts: attempts(2, 10),
      remediationCount: 1
    }
    expect(nextActivity(context, history).type).toBe(ACTIVITY.SUMMARY)
  })

  it('nextActivity - rappel faible mais exercice guidé - propose l\'exercice', () => {
    const context = exerciseOnly({ estimatedSeconds: 300 }, { exerciseIsGuided: true })
    const history = { hasStartedActivity: true, firstAttempts: attempts(2, 10), remediationCount: 1 }
    expect(nextActivity(context, history).type).toBe(ACTIVITY.EXERCISE)
  })

  it('nextActivity - rappel faible mais examen proche - propose l\'exercice', () => {
    const context = exerciseOnly({ estimatedSeconds: 300 }, { examIsUrgent: true })
    const history = { hasStartedActivity: true, firstAttempts: attempts(2, 10), remediationCount: 1 }
    expect(nextActivity(context, history).type).toBe(ACTIVITY.EXERCISE)
  })

  it('nextActivity - cartes dues puis traitées et R élevé - enchaîne sur l\'exercice', () => {
    const context = makeContext({
      resources: { hasMindMap: true, hasLeitner: true, hasExercise: true },
      dueCards: cards(3),
      exercise: { estimatedSeconds: 300 }
    })
    const history = {
      hasStartedActivity: true,
      hasNewPracticeResult: true,
      firstAttempts: attempts(9, 10),
      attemptedCardIds: [1, 2, 3]
    }
    expect(nextActivity(context, history).type).toBe(ACTIVITY.EXERCISE)
  })
})

describe('nextActivity - bilan, temps et ressources', () => {
  // ARE-UT-11
  it('nextActivity - aucune ressource autorisée - bilan avec motif explicite', () => {
    const context = makeContext({ resources: { hasMindMap: false, hasLeitner: false, hasExercise: false } })
    const result = nextActivity(context, {})
    expect(result).toMatchObject({ type: ACTIVITY.SUMMARY, reasonCode: 'NO_RESOURCE' })
  })

  // ARE-UT-12
  it('nextActivity - temps restant égal ou inférieur à la réserve - bilan', () => {
    expect(nextActivity(makeContext({ remainingSeconds: 30 }), {})).toMatchObject({ type: ACTIVITY.SUMMARY, reasonCode: 'TIME_LIMIT' })
    expect(nextActivity(makeContext({ remainingSeconds: 10 }), {})).toMatchObject({ type: ACTIVITY.SUMMARY, reasonCode: 'TIME_LIMIT' })
    expect(nextActivity(makeContext({ remainingSeconds: 0 }), {}).reasonCode).toBe('TIME_LIMIT')
  })

  it('nextActivity - temps juste au-dessus de la réserve mais trop court pour un bloc - bilan sans travail démarré', () => {
    const result = nextActivity(makeContext({ remainingSeconds: 60 }), {})
    expect(result).toMatchObject({ type: ACTIVITY.SUMMARY, reasonCode: 'NO_PRIORITY_ACTIVITY' })
  })

  // ARE-UT-14
  it('nextActivity - carte mentale refusée - pas de boucle de proposition', () => {
    const history = { declinedMindMap: true }
    const context = makeContext({ chapterIsNew: true, hasKnownWeakness: true, dueCards: [] })
    const result = nextActivity(context, history)
    expect(result.type).toBe(ACTIVITY.SUMMARY)
  })

  it('nextActivity - carte mentale déjà consultée - pas reproposée pour une faiblesse', () => {
    const context = makeContext({ hasKnownWeakness: true, dueCards: [] })
    const result = nextActivity(context, { mapVisited: true, hasStartedActivity: true })
    expect(result.type).toBe(ACTIVITY.SUMMARY)
  })

  // ARE-UT-17
  it('nextActivity - aucune carte due et aucune autre activité utile - bilan sans travail requis', () => {
    const context = makeContext({ dueCards: [], resources: { hasMindMap: false, hasLeitner: true, hasExercise: false } })
    expect(nextActivity(context, {})).toMatchObject({ type: ACTIVITY.SUMMARY, reasonCode: 'NO_PRIORITY_ACTIVITY' })
  })

  it('nextActivity - travail déjà effectué et plus rien d\'utile - bilan de fin', () => {
    const context = makeContext({ dueCards: [] })
    const result = nextActivity(context, { hasStartedActivity: true })
    expect(result.reasonCode).toBe('NO_FURTHER_USEFUL_ACTIVITY')
  })

  it('nextActivity - faiblesse connue sans carte due - consultation ciblée de la carte mentale', () => {
    const context = makeContext({ dueCards: [], hasKnownWeakness: true })
    expect(nextActivity(context, {})).toMatchObject({ type: ACTIVITY.MINDMAP, reasonCode: 'WEAKNESS_WITHOUT_DUE_CARDS' })
  })

  it('nextActivity - parcours en pause ou abandonné - arrêt', () => {
    expect(nextActivity(makeContext(), { paused: true })).toMatchObject({ type: ACTIVITY.STOP, reasonCode: 'PAUSED' })
    expect(nextActivity(makeContext(), { abandoned: true })).toMatchObject({ type: ACTIVITY.STOP, reasonCode: 'ABANDONED' })
  })
})

describe('nextActivity - volume de cartes borné', () => {
  it('nextActivity - créneau court de 5 minutes et 50 cartes dues - petit lot borné par le temps', () => {
    const result = nextActivity(makeContext({ remainingSeconds: 300, dueCards: cards(50) }), {})
    expect(result.type).toBe(ACTIVITY.LEITNER)
    // (300 - 30 s de réserve) / 30 s par carte = 9 cartes
    expect(result.parameters.maxCards).toBe(9)
    expect(result.parameters.cardIds).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9])
    expect(result.estimatedSeconds).toBe(270)
  })

  it('nextActivity - cartes déjà traitées dans le parcours - exclues du bloc', () => {
    const result = nextActivity(makeContext({ dueCards: cards(5) }), { attemptedCardIds: [1, 2] })
    expect(result.parameters.cardIds).toEqual([3, 4, 5])
  })

  it('nextActivity - doublons dans les cartes dues - dédoublonnés', () => {
    const result = nextActivity(makeContext({ dueCards: [{ id: 1 }, { id: 1 }, { id: 2 }] }), {})
    expect(result.parameters.cardIds).toEqual([1, 2])
  })

  it('nextActivity - toutes les cartes dues déjà traitées - plus de bloc Leitner', () => {
    const result = nextActivity(makeContext({ dueCards: cards(2) }), { attemptedCardIds: [1, 2], hasStartedActivity: true })
    expect(result.type).toBe(ACTIVITY.SUMMARY)
  })

  it('nextActivity - bloc précédent sans carte traitée - pas relancé avec les mêmes cartes', () => {
    const result = nextActivity(makeContext(), { hasStartedActivity: true, leitnerBlockWithoutProgress: true })
    expect(result.type).toBe(ACTIVITY.SUMMARY)
  })

  it('nextActivity - Leitner refusé - pas reproposé', () => {
    const result = nextActivity(makeContext(), { declinedLeitner: true })
    expect(result.type).toBe(ACTIVITY.SUMMARY)
  })

  it('nextActivity - cartes dues exprimées par identifiants simples - acceptées', () => {
    const result = nextActivity(makeContext({ dueCards: [7, 8] }), {})
    expect(result.parameters.cardIds).toEqual([7, 8])
  })
})

describe('nextActivity - propriétés générales', () => {
  // ARE-UT-18
  it('nextActivity - même contexte et même historique - décision identique et entrées non modifiées', () => {
    const context = makeContext({ dueCards: cards(4), exercise: { estimatedSeconds: 300 } })
    const history = { hasStartedActivity: true, firstAttempts: attempts(3, 10), attemptedCardIds: [1] }
    const contextBefore = JSON.stringify(context)
    const historyBefore = JSON.stringify(history)
    const first = nextActivity(context, history)
    const second = nextActivity(context, history)
    expect(second).toEqual(first)
    expect(JSON.stringify(context)).toBe(contextBefore)
    expect(JSON.stringify(history)).toBe(historyBefore)
  })

  it('nextActivity - historique et configuration omis - utilise les valeurs par défaut', () => {
    expect(nextActivity(makeContext()).type).toBe(ACTIVITY.LEITNER)
  })

  it('nextActivity - configuration surchargée - applique les nouveaux seuils', () => {
    const history = { hasStartedActivity: true, hasNewPracticeResult: true, firstAttempts: attempts(75, 100) }
    expect(nextActivity(makeContext(), history).type).toBe(ACTIVITY.LEITNER)
    expect(nextActivity(makeContext(), history, { remediationRecall: 80 }).type).toBe(ACTIVITY.REMEDIATION)
  })

  it('nextActivity - contexte absent - lève une TypeError en français', () => {
    expect(() => nextActivity(undefined)).toThrow('Le contexte de révision est obligatoire')
  })

  it('nextActivity - temps restant invalide - lève une TypeError', () => {
    expect(() => nextActivity({ remainingSeconds: 'abc', resources: {} })).toThrow(TypeError)
    expect(() => nextActivity({ remainingSeconds: NaN, resources: {} })).toThrow(TypeError)
  })

  it('DEFAULT_CONFIG - valeurs de la spec §5 - gelée et conforme', () => {
    expect(Object.isFrozen(DEFAULT_CONFIG)).toBe(true)
    expect(DEFAULT_CONFIG).toMatchObject({
      lowMastery: 40,
      goodMastery: 70,
      highMastery: 85,
      remediationRecall: 70,
      minReliableAnswers: 5,
      maxRemediationCycles: 1,
      summaryReserveSeconds: 30
    })
  })
})
