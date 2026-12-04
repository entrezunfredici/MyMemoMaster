const { LeitnerAttempt, AdaptiveRevisionRun, AdaptiveRevisionStep } = require('../models/index')
const { computeRecallRate } = require('../helpers/adaptiveRevisionPolicy')

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode })
}

class LeitnerAttemptService {
  /**
   * Vérifie qu'une carte peut être répondue dans un parcours adaptatif, avant de la corriger : le parcours appartient
   * à l'utilisateur et est actif, la carte est dans le système du parcours, un rappel est en cours et la carte fait
   * partie des cartes proposées par cette étape quand elle en liste (bloc Leitner ou rappel ciblé : l'étape reste
   * bornée côté serveur).
   *
   * @param {object} params - { runId, userId, idSystem, idCard }
   * @returns {Promise<AdaptiveRevisionRun>} Le parcours
   * @throws {Error} statusCode 404 (parcours introuvable ou d'un autre utilisateur), 409 (parcours inactif ou aucun
   *   rappel en cours), 400 (carte hors du système ou hors du bloc)
   */
  async assertRunAcceptsAnswer({ runId, userId, idSystem, idCard }) {
    const run = userId ? await AdaptiveRevisionRun.findOne({ where: { id: runId, userId } }) : null
    if (!run) throw httpError(404, 'Parcours de révision introuvable.')
    if (run.status !== 'active') throw httpError(409, "Le parcours n'est pas actif.")
    if (run.idSystem !== idSystem) throw httpError(400, "Cette carte n'appartient pas au système du parcours.")

    const step = await AdaptiveRevisionStep.findOne({
      where: { runId: run.id, status: 'in_progress', activityType: ['LEITNER', 'TARGETED_RECALL'] }
    })
    if (!step) throw httpError(409, "Aucun rappel n'est en cours dans ce parcours.")

    const blockCards = step.parameters && Array.isArray(step.parameters.cardIds) ? step.parameters.cardIds : []
    if (blockCards.length > 0 && !blockCards.includes(idCard)) {
      throw httpError(400, 'Cette carte ne fait pas partie du bloc en cours.')
    }
    return run
  }

  /**
   * Indique si le résultat d'une correction peut alimenter le taux de rappel R.
   * Une correction dégradée (repli sémantique de MistralGrading, drapeau `degraded`) est exclue en V1 tant que sa
   * fiabilité n'est pas qualifiée (spec §4.2). Une erreur technique lève avant d'arriver ici : aucune tentative n'est
   * alors journalisée, elle n'est donc jamais comptée comme une erreur de l'étudiant.
   *
   * @param {{ degraded?: boolean }|null} gradeResult - Résultat de LeitnerCardService.correctResponse
   * @returns {boolean} true si la correction est fiable
   */
  isReliableResult(gradeResult) {
    return Boolean(gradeResult) && gradeResult.degraded !== true
  }

  /**
   * Journalise une réponse corrigée d'une carte, dans le cadre d'un parcours adaptatif.
   *
   * @param {object} data - { userId, idCard, idSystem, runId, isCorrect, isReliable }
   * @param {{ transaction?: object }} [options] - Transaction Sequelize dans laquelle écrire (avec la mise à jour de la carte)
   * @returns {Promise<LeitnerAttempt>} La ligne créée
   * @throws {TypeError} Si un champ obligatoire est absent (le journal est réservé aux parcours adaptatifs)
   */
  async recordAttempt(data, { transaction } = {}) {
    const { userId, idCard, idSystem, runId, isCorrect, isReliable } = data || {}
    if (!userId || !idCard || !idSystem || !runId) {
      throw new TypeError('Utilisateur, carte, système et parcours sont obligatoires pour journaliser une réponse')
    }
    if (typeof isCorrect !== 'boolean' || typeof isReliable !== 'boolean') {
      throw new TypeError('Les indicateurs de réussite et de fiabilité doivent être des booléens')
    }
    const row = { userId, idCard, idSystem, runId, isCorrect, isReliable }
    return await (transaction ? LeitnerAttempt.create(row, { transaction }) : LeitnerAttempt.create(row))
  }

  /**
   * Entrées du moteur de décision pour un parcours : réponses dans l'ordre chronologique et cartes déjà traitées.
   * Filtrées par utilisateur : un parcours d'un autre utilisateur ne retourne rien (isolement).
   *
   * @param {number} runId - Parcours adaptatif
   * @param {number} userId - Propriétaire du parcours
   * @returns {Promise<{ firstAttempts: Array<{cardId: number, correct: boolean, reliable: boolean}>, attemptedCardIds: number[] }>}
   *   `firstAttempts` contient toutes les réponses (le moteur ne retient que la première de chaque carte)
   */
  async getRunAttempts(runId, userId) {
    const rows = await LeitnerAttempt.findAll({
      where: { runId, userId },
      order: [['attemptedAt', 'ASC'], ['id', 'ASC']]
    })
    const firstAttempts = rows.map((row) => ({ cardId: row.idCard, correct: row.isCorrect, reliable: row.isReliable }))
    const attemptedCardIds = [...new Set(firstAttempts.map((a) => a.cardId))]
    return { firstAttempts, attemptedCardIds }
  }

  /**
   * Agrégat pédagogique d'une étape Leitner (contrat de résultat d'étape, spec §10.2).
   *
   * @param {number} runId - Parcours adaptatif
   * @param {number} userId - Propriétaire du parcours
   * @returns {Promise<{ reviewedCards: number, reliableFirstAttempts: number, correctFirstAttempts: number,
   *   recallRate: number|null, excludedUnreliableAttempts: number, failedCardIds: number[] }>}
   */
  async getRunMetrics(runId, userId) {
    const { firstAttempts, attemptedCardIds } = await this.getRunAttempts(runId, userId)
    const recall = computeRecallRate(firstAttempts)
    return {
      reviewedCards: attemptedCardIds.length,
      reliableFirstAttempts: recall.sample,
      correctFirstAttempts: recall.correct,
      recallRate: recall.rate,
      excludedUnreliableAttempts: recall.excluded,
      failedCardIds: recall.failedCardIds
    }
  }
}

module.exports = new LeitnerAttemptService()
