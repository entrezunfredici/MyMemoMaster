const { Op } = require('sequelize')
const {
  instance,
  AdaptiveRevisionRun,
  AdaptiveRevisionStep,
  RevisionSession,
  LeitnerSystem,
  LeitnerSystemsUsers,
  LeitnerCard,
  LeitnerBox,
  Diagramme,
  TestResult
} = require('../models/index')
const leitnerCardService = require('./LeitnerCard.service')
const leitnerAttemptService = require('./LeitnerAttempt.service')
const testService = require('./Test.service')
const policy = require('../helpers/adaptiveRevisionPolicy')
const machine = require('../helpers/adaptiveRevisionStateMachine')

const { ACTIVITY } = policy
const { RUN_STATUS, RUN_EVENT, STEP_STATUS, STEP_EVENT } = machine

const MIN_ALLOCATED_SECONDS = 60
// Inactivité au-delà de laquelle un parcours actif est mis en pause automatiquement (surchargeable pour les tests).
const IDLE_PAUSE_SECONDS = (() => {
  const n = parseInt(process.env.ADAPTIVE_IDLE_PAUSE_SECONDS, 10)
  return Number.isNaN(n) || n < 1 ? 600 : n
})()
const MAX_ALLOCATED_SECONDS = 4 * 3600
const PRACTICE_ACTIVITIES = [ACTIVITY.LEITNER, ACTIVITY.EXERCISE]
const CONSULTATION_ACTIVITIES = [ACTIVITY.MINDMAP, ACTIVITY.REMEDIATION]

function httpError(statusCode, message, extra) {
  return Object.assign(new Error(message), { statusCode }, extra || {})
}

function toSeconds(timeString) {
  const [h, m, s] = String(timeString).split(':').map((part) => parseInt(part, 10) || 0)
  return h * 3600 + m * 60 + s
}

// Service du parcours de révision adaptative (C-07.04). Le serveur est la source de vérité : il résout les ressources
// et les droits, appelle le moteur de décision pur (helpers/adaptiveRevisionPolicy.js) et persiste les transitions.
// Les lectures (contexte, historique) se font avant la transaction ; la transaction n'écrit que le résultat, protégé
// par un contrôle de version : une requête concurrente ou rejouée ne peut pas produire une double transition.
class AdaptiveRevisionService {
  // Horloge isolée pour pouvoir la remplacer dans les tests.
  _now() {
    return new Date()
  }

  /**
   * Démarre un parcours pour une séance planifiée, ou retrouve celui qui est déjà actif ou en pause.
   *
   * @param {number} userId - Propriétaire de la séance
   * @param {object} data - { revisionSessionId, allocatedSeconds?, chapterIsNew? }
   * @returns {Promise<object>} Vue du parcours (voir _toView) avec `resumed` : true si un parcours ouvert existait déjà
   * @throws {Error} statusCode 400 (séance ou durée invalide), 404 (séance introuvable)
   */
  async startRun(userId, data) {
    const { revisionSessionId, allocatedSeconds, chapterIsNew = false } = data || {}
    if (!Number.isInteger(revisionSessionId)) throw httpError(400, 'La séance de révision est obligatoire.')

    const session = await RevisionSession.findOne({ where: { id: revisionSessionId, userId } })
    if (!session) throw httpError(404, 'Séance de révision introuvable.')

    const existing = await this._findOpenRun(userId, revisionSessionId)
    if (existing) return { ...(await this.getRun(existing.id, userId)), resumed: true }

    const allocated = this._resolveAllocatedSeconds(session, allocatedSeconds)
    const system = session.idSystem ? await LeitnerSystem.findByPk(session.idSystem) : null
    const canReadSystem = system ? await this._canReadSystem(userId, system.idSystem) : false
    const initialMetrics = canReadSystem ? await this._computeSystemMetrics(system.idSystem) : null

    const runData = {
      userId,
      revisionSessionId,
      idSystem: canReadSystem ? system.idSystem : null,
      idTest: session.idTest || null,
      idMindMap: canReadSystem ? system.idMindMap || null : null,
      status: RUN_STATUS.ACTIVE,
      chapterIsNew: chapterIsNew === true,
      allocatedSeconds: allocated,
      activeElapsedSeconds: 0,
      activeSince: this._now(),
      lastActivityAt: this._now(),
      startedAt: this._now(),
      policyVersion: policy.DEFAULT_CONFIG.policyVersion,
      initialMetrics,
      version: 1
    }

    const decision = await this._decide(runData, [])

    try {
      const runId = await instance.transaction(async (transaction) => {
        const created = await AdaptiveRevisionRun.create(runData, { transaction })
        const step = await this._createStep(created.id, 1, decision, created, transaction)
        await created.update({ currentStepId: step.id }, { transaction })
        return created.id
      })
      return { ...(await this.getRun(runId, userId)), resumed: false }
    } catch (error) {
      // Démarrage concurrent : l'index unique partiel a refusé le doublon, on retrouve le parcours gagnant.
      if (error?.name === 'SequelizeUniqueConstraintError') {
        const winner = await this._findOpenRun(userId, revisionSessionId)
        if (winner) return { ...(await this.getRun(winner.id, userId)), resumed: true }
      }
      throw error
    }
  }

  /**
   * Parcours ouverts (actifs ou en pause) de l'utilisateur, pour afficher « Reprendre ma révision » sur les séances
   * qui en ont déjà un. Ne retourne jamais ceux d'un autre utilisateur.
   *
   * @param {number} userId - Propriétaire
   * @returns {Promise<Array<{ runId: number, revisionSessionId: number|null, status: string }>>} Du plus récent au plus ancien
   */
  async listOpenRuns(userId) {
    const runs = await AdaptiveRevisionRun.findAll({
      where: { userId, status: [RUN_STATUS.ACTIVE, RUN_STATUS.PAUSED] },
      order: [['id', 'DESC']]
    })
    // Un parcours quitté sans pause est mis en pause ici : la liste ne présente jamais comme « en cours » un parcours
    // que l'étudiant a abandonné il y a longtemps.
    const fresh = []
    for (const run of runs) fresh.push(await this._pauseIfIdle(run))
    return fresh.map((run) => ({
      runId: run.id,
      revisionSessionId: run.revisionSessionId,
      status: run.status,
      remainingSeconds: this._remainingSeconds(run, this._now())
    }))
  }

  /**
   * Signe de vie d'un écran de parcours ouvert : repousse l'échéance d'inactivité sans modifier la version (une
   * action concurrente de l'étudiant ne doit jamais échouer à cause d'un battement). Sans effet sur un parcours en
   * pause ou terminé ; un parcours déjà mis en pause pour inactivité est renvoyé tel quel pour que l'écran le sache.
   *
   * @param {number} runId - Parcours
   * @param {number} userId - Propriétaire
   * @returns {Promise<object>} Vue du parcours
   * @throws {Error} statusCode 404
   */
  async heartbeat(runId, userId) {
    const run = await this._loadRun(runId, userId)
    if (run.status === RUN_STATUS.ACTIVE) {
      await AdaptiveRevisionRun.update({ lastActivityAt: this._now() }, { where: { id: run.id, status: RUN_STATUS.ACTIVE } })
    }
    return await this._toView(run)
  }

  /**
   * Lit l'état d'un parcours (lecture seule : ne recalcule aucune décision).
   *
   * @param {number} runId - Parcours
   * @param {number} userId - Propriétaire
   * @returns {Promise<object>} Vue du parcours
   * @throws {Error} statusCode 404 si le parcours n'existe pas ou n'appartient pas à l'utilisateur
   */
  async getRun(runId, userId) {
    const run = await this._loadRun(runId, userId)
    return await this._toView(run)
  }

  /**
   * Applique un événement à une étape (démarrer, terminer, passer, échec, interruption) puis, si l'étape est
   * terminée, propose la suivante. Rejouer un événement déjà appliqué retourne l'état courant sans le modifier.
   *
   * @param {number} runId - Parcours
   * @param {number} stepId - Étape visée
   * @param {number} userId - Propriétaire
   * @param {object} payload - { event, expectedVersion?, resultReference? } ; resultReference : identifiant d'un
   *   TestResult enregistré, exigé pour terminer un exercice
   * @returns {Promise<object>} Vue du parcours après l'événement
   * @throws {Error} statusCode 400 (événement ou résultat invalide), 404, 409 (transition impossible ou conflit de version)
   */
  async applyStepEvent(runId, stepId, userId, payload) {
    const { event, expectedVersion, resultReference } = payload || {}
    if (!Object.values(STEP_EVENT).includes(event)) throw httpError(400, 'Événement d\'étape inconnu.')

    const run = await this._loadRun(runId, userId)
    const steps = await this._loadSteps(run.id)
    const step = steps.find((s) => s.id === stepId)
    if (!step) throw httpError(404, 'Étape introuvable.')

    const transition = machine.nextStepStatus(step.status, event)
    if (!transition.changed) return await this._toView(run)
    if (run.status !== RUN_STATUS.ACTIVE) throw httpError(409, 'Le parcours n\'est pas actif.')
    await this._assertVersion(run, expectedVersion)

    const now = this._now()
    const stepChanges = { status: transition.status }
    if (event === STEP_EVENT.START) stepChanges.startedAt = now
    if (transition.status !== STEP_STATUS.IN_PROGRESS) stepChanges.endedAt = now
    if (event === STEP_EVENT.COMPLETE) Object.assign(stepChanges, await this._completionData(run, step, resultReference))

    const updatedSteps = steps.map((s) => (s.id === step.id ? { ...s.get({ plain: true }), ...stepChanges } : s.get({ plain: true })))
    const advance = [STEP_EVENT.COMPLETE, STEP_EVENT.SKIP, STEP_EVENT.FAIL].includes(event)
    const decision = advance ? await this._decide(run, updatedSteps) : null
    const nextSequence = steps.reduce((max, s) => Math.max(max, s.sequence), 0) + 1

    await instance.transaction(async (transaction) => {
      await step.update(stepChanges, { transaction })
      const runChanges = {}
      if (decision) {
        const created = await this._createStep(run.id, nextSequence, decision, run, transaction)
        runChanges.currentStepId = created.id
      }
      await this._bumpRun(run, runChanges, transaction)
    })
    return await this.getRun(run.id, userId)
  }

  /**
   * Met le parcours en pause : le temps actif est figé et l'étape en cours est marquée interrompue.
   *
   * @param {number} runId - Parcours
   * @param {number} userId - Propriétaire
   * @param {number} [expectedVersion] - Version connue du client
   * @returns {Promise<object>} Vue du parcours
   * @throws {Error} statusCode 404, 409
   */
  async pauseRun(runId, userId, expectedVersion) {
    return await this._changeRunStatus(runId, userId, RUN_EVENT.PAUSE, expectedVersion)
  }

  /**
   * Reprend un parcours en pause : revalide les ressources et les droits, puis redécide la suite.
   * Une activité proposée qui n'est plus réalisable est invalidée (échec) et remplacée.
   *
   * @param {number} runId - Parcours
   * @param {number} userId - Propriétaire
   * @param {number} [expectedVersion] - Version connue du client
   * @returns {Promise<object>} Vue du parcours
   * @throws {Error} statusCode 404, 409
   */
  async resumeRun(runId, userId, expectedVersion) {
    return await this._changeRunStatus(runId, userId, RUN_EVENT.RESUME, expectedVersion)
  }

  /**
   * Clôture le parcours. Idempotent. Si au moins une activité pédagogique a réellement été effectuée, le créneau
   * planifié d'origine est validé (`isDone`) par son identifiant, dans la même transaction. Un motif `no_activity`, une
   * pause, un abandon ou une clôture sans aucun travail ne valident rien (spec §10.4).
   *
   * @param {number} runId - Parcours
   * @param {number} userId - Propriétaire
   * @param {object} [options] - { expectedVersion?, endReason? } (endReason : 'user_finished' par défaut)
   * @returns {Promise<object>} Vue du parcours, avec `outcome`, `workDone` et `slotValidated`
   * @throws {Error} statusCode 404, 409
   */
  async finishRun(runId, userId, options = {}) {
    return await this._changeRunStatus(runId, userId, RUN_EVENT.FINISH, options.expectedVersion, options.endReason || 'user_finished')
  }

  /**
   * Abandonne le parcours sans effacer les résultats déjà enregistrés. Idempotent.
   *
   * @param {number} runId - Parcours
   * @param {number} userId - Propriétaire
   * @param {number} [expectedVersion] - Version connue du client
   * @returns {Promise<object>} Vue du parcours
   * @throws {Error} statusCode 404, 409
   */
  async abandonRun(runId, userId, expectedVersion) {
    return await this._changeRunStatus(runId, userId, RUN_EVENT.ABANDON, expectedVersion, 'abandoned_by_user')
  }

  /**
   * Bilan du parcours (spec §8.3) : distingue l'effort accompli (durée, cartes traitées, activités) de la réussite
   * (rappel fiable, exercices), sans jamais assimiler une séance complète à la maîtrise du chapitre.
   *
   * @param {number} runId - Parcours
   * @param {number} userId - Propriétaire
   * @returns {Promise<object>} { runId, status, endReason, outcome, workDone, slotValidated, effort, success, activities,
   *   skippedActivities, mastery, remaining }
   * @throws {Error} statusCode 404 si le parcours n'existe pas ou n'appartient pas à l'utilisateur
   */
  async getSummary(runId, userId) {
    const run = await this._loadRun(runId, userId)
    const steps = await this._loadSteps(run.id)
    const now = this._now()
    const { firstAttempts, attemptedCardIds } = await leitnerAttemptService.getRunAttempts(run.id, userId)
    const recall = policy.computeRecallRate(firstAttempts)
    const minReliable = policy.DEFAULT_CONFIG.minReliableAnswers

    const performed = steps.filter(
      (s) =>
        s.activityType !== ACTIVITY.SUMMARY &&
        [STEP_STATUS.COMPLETED, STEP_STATUS.INTERRUPTED, STEP_STATUS.IN_PROGRESS].includes(s.status)
    )
    const asActivity = (s) => ({
      type: s.activityType,
      status: s.status,
      reasonCode: s.reasonCode,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      metrics: s.metrics || null
    })

    let mastery = null
    let remaining = null
    if (run.idSystem && (await this._canReadSystem(userId, run.idSystem))) {
      const current = await this._computeSystemMetrics(run.idSystem)
      // Progression visible même quand M (cartes des boîtes 4 et 5 seulement) ne bouge pas : une carte réussie
      // monte d'une boîte, une carte ratée retombe en boîte 1. Première réponse de chaque carte dans ce parcours.
      const firstByCard = new Map()
      for (const attempt of firstAttempts) if (!firstByCard.has(attempt.cardId)) firstByCard.set(attempt.cardId, attempt)
      const outcomes = [...firstByCard.values()]
      mastery = {
        before: run.initialMetrics ? run.initialMetrics.mastery : null,
        after: current.mastery,
        levelAfter: current.masteryLevel,
        advancedCards: outcomes.filter((a) => a.correct).length,
        resetCards: outcomes.filter((a) => !a.correct).length
      }
      const attempted = new Set(attemptedCardIds)
      const due = await leitnerCardService.getDueCards(run.idSystem)
      remaining = {
        dueCards: due.filter((card) => !attempted.has(card.idCard)).length,
        nextReviewAt: await this._nextReviewAt(run.idSystem, now)
      }
    }

    return {
      runId: run.id,
      status: run.status,
      endReason: run.endReason || null,
      ...(await this._closure(run, steps)),
      effort: {
        activeSeconds: (run.activeElapsedSeconds || 0) + this._activeDelta(run, now),
        cardsProcessed: attemptedCardIds.length,
        completedActivities: performed.filter((s) => s.status === STEP_STATUS.COMPLETED).length
      },
      success: {
        // « Données insuffisantes » plutôt qu'un taux trompeur sur un petit échantillon (spec §4.2).
        recall: {
          rate: recall.sample >= minReliable ? recall.rate : null,
          sample: recall.sample,
          sufficient: recall.sample >= minReliable,
          excludedUnreliable: recall.excluded
        },
        exercises: performed.filter((s) => s.activityType === ACTIVITY.EXERCISE && s.metrics).map((s) => s.metrics)
      },
      activities: performed.map(asActivity),
      skippedActivities: steps.filter((s) => s.status === STEP_STATUS.SKIPPED).map((s) => s.activityType),
      mastery,
      remaining
    }
  }

  // ─── Transitions du parcours ───────────────────────────────────────────────

  async _changeRunStatus(runId, userId, event, expectedVersion, endReason) {
    const run = await this._loadRun(runId, userId)
    const transition = machine.nextRunStatus(run.status, event)
    if (!transition.changed) return await this._toView(run)
    await this._assertVersion(run, expectedVersion)

    const now = this._now()
    const steps = await this._loadSteps(run.id)
    const current = steps.find((s) => s.id === run.currentStepId)
    const runChanges = { status: transition.status }
    const stepOps = []
    const leavingActive = run.status === RUN_STATUS.ACTIVE

    if (leavingActive) {
      runChanges.activeElapsedSeconds = run.activeElapsedSeconds + this._activeDelta(run, now)
      runChanges.activeSince = null
    }
    if (current && current.status === STEP_STATUS.IN_PROGRESS) {
      stepOps.push([current, { status: STEP_STATUS.INTERRUPTED, endedAt: now }])
    }

    let nextDecision = null
    let nextSequence = null
    let validateSlot = false
    if (event === RUN_EVENT.RESUME) {
      runChanges.activeSince = now
      const resumed = { ...run.get({ plain: true }), ...runChanges }
      const stepsAfterPause = steps.map((s) => s.get({ plain: true }))
      nextDecision = await this._decide(resumed, stepsAfterPause)
      const keepCurrent =
        current && current.status === STEP_STATUS.OFFERED && current.activityType === nextDecision.type
      if (keepCurrent) {
        nextDecision = null
      } else {
        // Ressource supprimée ou accès révoqué : l'activité proposée est invalidée et remplacée.
        if (current && current.status === STEP_STATUS.OFFERED) {
          stepOps.push([current, { status: STEP_STATUS.FAILED, endedAt: now }])
        }
        nextSequence = steps.reduce((max, s) => Math.max(max, s.sequence), 0) + 1
      }
    }
    if (event === RUN_EVENT.FINISH || event === RUN_EVENT.ABANDON) {
      runChanges.endedAt = now
      runChanges.endReason = endReason
      if (event === RUN_EVENT.FINISH && current && current.activityType === ACTIVITY.SUMMARY && current.status === STEP_STATUS.OFFERED) {
        stepOps.push([current, { status: STEP_STATUS.COMPLETED, startedAt: now, endedAt: now }])
      }
      // CHOIX: le créneau n'est validé que si le parcours est réellement terminé (DECISIONS.md 2026-12-05) : bilan
      // atteint, toutes les cartes proposées validées (réponse ou « je ne sais pas »), tous les exercices proposés
      // terminés. Le serveur le vérifie lui-même, sans se fier au motif envoyé par le client.
      // RAISON: un seuil fixe (cartes, durée) est faux pour un système de 3 cartes comme pour un de 80 ; `no_activity`
      // reste un moyen explicite de clôturer sans valider.
      validateSlot =
        event === RUN_EVENT.FINISH &&
        endReason !== 'no_activity' &&
        Boolean(run.revisionSessionId) &&
        (await this._slotRequirements(run, steps, current)).complete
    }

    await instance.transaction(async (transaction) => {
      for (const [stepRow, changes] of stepOps) await stepRow.update(changes, { transaction })
      if (validateSlot) {
        await RevisionSession.update(
          { isDone: true },
          { where: { id: run.revisionSessionId, userId: run.userId, isDone: false }, transaction }
        )
      }
      if (nextDecision) {
        const created = await this._createStep(run.id, nextSequence, nextDecision, run, transaction)
        runChanges.currentStepId = created.id
      }
      await this._bumpRun(run, runChanges, transaction)
    })
    return await this.getRun(run.id, userId)
  }

  // Travail réellement effectué dans le parcours (spec §10.4) : une consultation de carte mentale terminée, un exercice
  // terminé, ou au moins une carte répondue. Un clic « Continuer » sans carte traitée ne compte pas.
  async _hasWorkDone(run, steps) {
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
  async _slotRequirements(run, steps, current = null) {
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

    const exercises = required.filter((st) => st.activityType === ACTIVITY.EXERCISE)
    const exercisesDone = exercises.filter((st) => st.status === STEP_STATUS.COMPLETED).length

    const workDone = await this._hasWorkDone(run, rows)
    const complete =
      atSummary && workDone && cardsAnswered === requiredCards.size && exercisesDone === exercises.length
    return {
      complete,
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
  async _closure(run, steps) {
    const workDone = await this._hasWorkDone(run, steps)
    const requirements = await this._slotRequirements(run, steps)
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
    const progress = { ...requirements }
    delete progress.complete // `outcome` et `slotValidated` portent déjà ce verdict
    return { outcome, workDone, slotValidated: Boolean(slot && slot.isDone), requirements: progress }
  }

  // Mise à jour conditionnelle : une requête concurrente a déjà modifié le parcours si 0 ligne est touchée.
  async _bumpRun(run, changes, transaction) {
    const [affected] = await AdaptiveRevisionRun.update(
      { lastActivityAt: this._now(), ...changes, version: run.version + 1 },
      { where: { id: run.id, version: run.version }, transaction }
    )
    if (affected === 0) throw await this._conflict(run)
  }

  async _assertVersion(run, expectedVersion) {
    if (expectedVersion !== undefined && expectedVersion !== null && expectedVersion !== run.version) {
      throw await this._conflict(run)
    }
  }

  // Conflit de version : l'erreur transporte l'état actuel pour que le front se resynchronise (spec §10.3).
  async _conflict(run) {
    const fresh = await AdaptiveRevisionRun.findByPk(run.id)
    const currentState = fresh ? await this._toView(fresh) : null
    return httpError(409, 'Le parcours a été modifié, rechargez son état.', { currentState })
  }

  // ─── Décision ──────────────────────────────────────────────────────────────

  // Construit le contexte et l'historique, puis délègue au moteur pur.
  async _decide(run, steps) {
    const context = await this._buildContext(run)
    const history = await this._buildHistory(run, steps)
    return policy.nextActivity(context, history)
  }

  async _buildContext(run) {
    const now = this._now()
    const system = run.idSystem ? await this._canReadSystem(run.userId, run.idSystem) : false
    const hasMindMap = system && run.idMindMap ? await this._canReadMindMap(run.userId, run.idMindMap) : false
    const hasExercise = run.idTest ? Boolean(await testService.findOne(run.idTest, run.userId)) : false

    let dueCardIds = []
    if (system) {
      const dueCards = await leitnerCardService.getDueCards(run.idSystem)
      dueCardIds = dueCards.map((card) => card.idCard)
    }

    let failedCardIds = []
    if (run.id) {
      const metrics = await leitnerAttemptService.getRunMetrics(run.id, run.userId)
      failedCardIds = metrics.failedCardIds
    }
    const dueSet = new Set(dueCardIds)

    return {
      remainingSeconds: this._remainingSeconds(run, now),
      resources: { hasMindMap, hasLeitner: Boolean(system), hasExercise },
      chapterIsNew: run.chapterIsNew === true,
      dueCards: dueCardIds,
      hasFailedCards: failedCardIds.length > 0,
      failedCardIds,
      failedCardsDueNow: failedCardIds.some((id) => dueSet.has(id)),
      applicationRate: hasExercise ? await this._applicationRate(run) : null,
      exercise: hasExercise ? {} : null
      // TODO: errorHistoryAvailable, hasKnownWeakness, examIsUrgent et practiceOnlyModeAvailable restent à false :
      // ni l'historique d'erreurs (C-07.13), ni un examen explicitement lié, ni le mode entraînement (C-07.14) n'existent.
    }
  }

  async _applicationRate(run) {
    const results = await TestResult.findAll({
      where: { testId: run.idTest, userId: run.userId },
      order: [['resultId', 'DESC']],
      limit: 3
    })
    return policy.computeApplicationRate(results.reverse().map((r) => ({ score: r.score, total: r.total })))
  }

  // Traduit les étapes déjà jouées en drapeaux de quotas et de refus pour le moteur.
  async _buildHistory(run, steps) {
    const ordered = [...steps].sort((a, b) => a.sequence - b.sequence)
    const ofType = (types, statuses) =>
      ordered.filter((s) => types.includes(s.activityType) && (!statuses || statuses.includes(s.status)))
    const attemptsData = run.id
      ? await leitnerAttemptService.getRunAttempts(run.id, run.userId)
      : { firstAttempts: [], attemptedCardIds: [] }

    const started = [STEP_STATUS.IN_PROGRESS, STEP_STATUS.COMPLETED, STEP_STATUS.SKIPPED, STEP_STATUS.INTERRUPTED]
    const last = ordered[ordered.length - 1]
    const lastLeitner = ofType([ACTIVITY.LEITNER], [STEP_STATUS.COMPLETED]).pop()

    return {
      paused: run.status === RUN_STATUS.PAUSED,
      abandoned: run.status === RUN_STATUS.ABANDONED,
      hasStartedActivity: ordered.some((s) => s.activityType !== ACTIVITY.SUMMARY && started.includes(s.status)),
      // Un résultat n'est « nouveau » que tant qu'aucune étape n'a été proposée après lui.
      hasNewPracticeResult: Boolean(last && last.status === STEP_STATUS.COMPLETED && PRACTICE_ACTIVITIES.includes(last.activityType)),
      remediationCount: ofType([ACTIVITY.REMEDIATION], [STEP_STATUS.IN_PROGRESS, STEP_STATUS.COMPLETED, STEP_STATUS.SKIPPED]).length,
      declinedRemediation: ofType([ACTIVITY.REMEDIATION], [STEP_STATUS.SKIPPED]).length > 0,
      remediationDone: ofType([ACTIVITY.REMEDIATION], [STEP_STATUS.COMPLETED]).length > 0,
      targetedRecallResolved:
        ofType([ACTIVITY.TARGETED_RECALL], [STEP_STATUS.COMPLETED, STEP_STATUS.SKIPPED, STEP_STATUS.FAILED, STEP_STATUS.INTERRUPTED]).length > 0,
      declinedLeitner: ofType([ACTIVITY.LEITNER], [STEP_STATUS.SKIPPED]).length > 0,
      declinedExercise: ofType([ACTIVITY.EXERCISE], [STEP_STATUS.SKIPPED]).length > 0,
      declinedMindMap: ofType([ACTIVITY.MINDMAP], [STEP_STATUS.SKIPPED]).length > 0,
      // Un bloc Leitner terminé sans carte traitée ne doit pas être relancé avec les mêmes cartes.
      leitnerBlockWithoutProgress: Boolean(lastLeitner && lastLeitner.metrics && lastLeitner.metrics.reviewedCards === 0),
      exerciseCount: ofType([ACTIVITY.EXERCISE], started).length,
      exerciseConceptGap: false,
      mapVisited: ofType(CONSULTATION_ACTIVITIES, [STEP_STATUS.COMPLETED]).length > 0,
      firstAttempts: attemptsData.firstAttempts,
      attemptedCardIds: attemptsData.attemptedCardIds,
      reliableFailureCounts: {}
    }
  }

  async _createStep(runId, sequence, decision, run, transaction) {
    return await AdaptiveRevisionStep.create(
      {
        runId,
        sequence,
        activityType: decision.type === ACTIVITY.STOP ? ACTIVITY.SUMMARY : decision.type,
        resourceId: this._resourceFor(decision.type, run),
        reasonCode: decision.reasonCode,
        status: STEP_STATUS.OFFERED,
        estimatedSeconds: decision.estimatedSeconds,
        parameters: decision.parameters
      },
      { transaction }
    )
  }

  // Ressource utilisée selon le type d'activité ; null pour le bilan.
  _resourceFor(type, run) {
    if (type === ACTIVITY.MINDMAP || type === ACTIVITY.REMEDIATION) return run.idMindMap || null
    if (type === ACTIVITY.LEITNER || type === ACTIVITY.TARGETED_RECALL) return run.idSystem || null
    if (type === ACTIVITY.EXERCISE) return run.idTest || null
    return null
  }

  // Données de fin d'étape calculées côté serveur : jamais un score envoyé par le navigateur (spec §10.2).
  async _completionData(run, step, resultReference) {
    if (step.activityType === ACTIVITY.LEITNER || step.activityType === ACTIVITY.TARGETED_RECALL) {
      const { firstAttempts } = await leitnerAttemptService.getRunAttempts(run.id, run.userId)
      const stepCards = new Set((step.parameters && step.parameters.cardIds) || [])
      const concerned = firstAttempts.filter((a) => stepCards.size === 0 || stepCards.has(a.cardId))
      const recall = policy.computeRecallRate(concerned)
      return {
        metrics: {
          reviewedCards: new Set(concerned.map((a) => a.cardId)).size,
          reliableFirstAttempts: recall.sample,
          correctFirstAttempts: recall.correct,
          recallRate: recall.rate,
          excludedUnreliableAttempts: recall.excluded,
          failedCardIds: recall.failedCardIds
        }
      }
    }
    if (step.activityType === ACTIVITY.EXERCISE) {
      const result = Number.isInteger(resultReference) ? await TestResult.findByPk(resultReference) : null
      const valid =
        result &&
        result.userId === run.userId &&
        result.testId === run.idTest &&
        (!step.startedAt || new Date(result.completedAt) >= new Date(step.startedAt))
      if (!valid) throw httpError(400, 'Résultat d\'exercice introuvable ou non associé à cette étape.')
      return {
        resultReference: result.resultId,
        metrics: { score: result.score, total: result.total, rate: result.total > 0 ? (100 * result.score) / result.total : null }
      }
    }
    return {}
  }

  // ─── Accès et ressources ───────────────────────────────────────────────────

  // Lecture d'un système : propriétaire ou utilisateur avec lequel il est partagé (resolveUserRights ne distingue pas
  // « partagé en lecture seule » de « aucun accès »).
  async _canReadSystem(userId, idSystem) {
    if (await LeitnerSystem.findOne({ where: { idSystem, idUser: userId } })) return true
    return Boolean(await LeitnerSystemsUsers.findOne({ where: { idUser: userId, idSystem } }))
  }

  // Carte mentale : propriétaire uniquement en V1 (le partage par lien n'ouvre pas le parcours).
  async _canReadMindMap(userId, idMindMap) {
    const map = await Diagramme.findByPk(idMindMap)
    return Boolean(map) && map.userId === userId
  }

  // Indicateurs du système (spec §4.1) : M, répartition, couverture ; M vaut null si aucune carte.
  async _computeSystemMetrics(idSystem) {
    const cards = await LeitnerCard.findAll({
      attributes: ['idCard', 'review_count'],
      include: [{ model: LeitnerBox, as: 'leitnerBox', attributes: ['level'], where: { idSystem }, required: true }]
    })
    const boxCounts = {}
    let reviewed = 0
    for (const card of cards) {
      const level = card.leitnerBox.level
      boxCounts[level] = (boxCounts[level] || 0) + 1
      if (card.review_count > 0) reviewed += 1
    }
    const mastery = policy.computeMastery({ totalCards: cards.length, boxCounts })
    return {
      totalCards: cards.length,
      boxCounts,
      mastery,
      masteryLevel: policy.classifyMastery(mastery),
      coverage: cards.length > 0 ? (100 * reviewed) / cards.length : null
    }
  }

  // Prochaine échéance de rappel d'une carte du système, après maintenant ; null s'il n'y en a pas.
  async _nextReviewAt(idSystem, now) {
    const card = await LeitnerCard.findOne({
      attributes: ['next_review_at'],
      where: { next_review_at: { [Op.gt]: now } },
      include: [{ model: LeitnerBox, as: 'leitnerBox', attributes: [], where: { idSystem }, required: true }],
      order: [['next_review_at', 'ASC']]
    })
    return card ? card.next_review_at : null
  }

  _resolveAllocatedSeconds(session, requested) {
    if (requested !== undefined && requested !== null) {
      if (!Number.isInteger(requested) || requested < MIN_ALLOCATED_SECONDS || requested > MAX_ALLOCATED_SECONDS) {
        throw httpError(400, `La durée doit être comprise entre ${MIN_ALLOCATED_SECONDS} et ${MAX_ALLOCATED_SECONDS} secondes.`)
      }
      return requested
    }
    const slot = toSeconds(session.endTime) - toSeconds(session.startTime)
    if (slot < MIN_ALLOCATED_SECONDS) throw httpError(400, 'Durée de la séance indisponible : précisez la durée à consacrer.')
    return Math.min(slot, MAX_ALLOCATED_SECONDS)
  }

  // ─── Lecture ───────────────────────────────────────────────────────────────

  async _findOpenRun(userId, revisionSessionId) {
    return await AdaptiveRevisionRun.findOne({
      where: { userId, revisionSessionId, status: [RUN_STATUS.ACTIVE, RUN_STATUS.PAUSED] }
    })
  }

  // 404 aussi quand le parcours existe mais appartient à un autre utilisateur : on ne révèle pas son existence.
  async _loadRun(runId, userId) {
    const run = await AdaptiveRevisionRun.findOne({ where: { id: runId, userId } })
    if (!run) throw httpError(404, 'Parcours de révision introuvable.')
    return await this._pauseIfIdle(run)
  }

  // Met en pause un parcours actif sans signe de vie depuis plus de IDLE_PAUSE_SECONDS. Le temps actif est compté
  // jusqu'au dernier signe de vie (pas jusqu'à maintenant) : l'absence ne consomme pas le créneau de l'étudiant. La
  // reprise passe par le chemin normal (« Reprendre »), qui reprend l'activité proposée là où elle en était.
  async _pauseIfIdle(run) {
    if (run.status !== RUN_STATUS.ACTIVE || !run.activeSince) return run
    const lastSeen = new Date(run.lastActivityAt || run.activeSince)
    if ((new Date(this._now()) - lastSeen) / 1000 <= IDLE_PAUSE_SECONDS) return run

    const elapsed = Math.max(0, Math.floor((lastSeen - new Date(run.activeSince)) / 1000))
    const current = run.currentStepId ? await AdaptiveRevisionStep.findByPk(run.currentStepId) : null
    try {
      await instance.transaction(async (transaction) => {
        if (current && current.status === STEP_STATUS.IN_PROGRESS) {
          await current.update({ status: STEP_STATUS.INTERRUPTED, endedAt: lastSeen }, { transaction })
        }
        await this._bumpRun(
          run,
          {
            status: RUN_STATUS.PAUSED,
            activeElapsedSeconds: run.activeElapsedSeconds + elapsed,
            activeSince: null,
            lastActivityAt: lastSeen
          },
          transaction
        )
      })
    } catch (error) {
      // Une requête concurrente a déjà mis le parcours à jour (peut-être la même pause) : on relit son état.
      if (error.statusCode !== 409) throw error
    }
    return (await AdaptiveRevisionRun.findByPk(run.id)) || run
  }

  async _loadSteps(runId) {
    return await AdaptiveRevisionStep.findAll({ where: { runId }, order: [['sequence', 'ASC']] })
  }

  _activeDelta(run, now) {
    if (run.status !== RUN_STATUS.ACTIVE || !run.activeSince) return 0
    return Math.max(0, Math.floor((new Date(now) - new Date(run.activeSince)) / 1000))
  }

  _remainingSeconds(run, now) {
    const elapsed = (run.activeElapsedSeconds || 0) + this._activeDelta(run, now)
    return Math.max(0, run.allocatedSeconds - elapsed)
  }

  async _toView(run) {
    const current = run.currentStepId ? await AdaptiveRevisionStep.findByPk(run.currentStepId) : null
    // Aucune activité n'est proposée hors d'un parcours actif (en pause, terminé ou abandonné).
    const open =
      run.status === RUN_STATUS.ACTIVE && current && [STEP_STATUS.OFFERED, STEP_STATUS.IN_PROGRESS].includes(current.status)
    // Un parcours terminé ou abandonné expose son issue ; un parcours ouvert n'a pas encore d'issue.
    const closure =
      run.status === RUN_STATUS.COMPLETED || run.status === RUN_STATUS.ABANDONED
        ? await this._closure(run, await this._loadSteps(run.id))
        : {}
    return {
      runId: run.id,
      version: run.version,
      status: run.status,
      allocatedSeconds: run.allocatedSeconds,
      remainingSeconds: this._remainingSeconds(run, this._now()),
      endReason: run.endReason || null,
      ...closure,
      nextActivity: open
        ? {
            stepId: current.id,
            type: current.activityType,
            resourceId: current.resourceId,
            estimatedSeconds: current.estimatedSeconds,
            reasonCode: current.reasonCode,
            parameters: current.parameters || {},
            status: current.status
          }
        : null
    }
  }
}

module.exports = new AdaptiveRevisionService()
module.exports.AdaptiveRevisionService = AdaptiveRevisionService
