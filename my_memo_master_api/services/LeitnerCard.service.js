const { Op } = require('sequelize')
const dayjs = require('dayjs')
const {
  LeitnerCard,
  LeitnerBox,
  Question,
  Response,
  LeitnerSystem,
  LeitnerSystemsUsers,
  instance
} = require('../models')
const mistralGradingService = require('./MistralGrading.service')
const leitnerAttemptService = require('./LeitnerAttempt.service')
const rightsCache = require('../helpers/leitnerRightsCache')

class LeitnerCardService {
  /**
   * Récupère toutes les cartes d'une boîte.
   *
   * @param {number} leitnerBoxId - ID de la boîte
   * @returns {Promise<LeitnerCard[]>}
   */
  async getCardsByBoxId(leitnerBoxId) {
    return await LeitnerCard.findAll({
      where: { idBox: leitnerBoxId },
      include: [{ model: Question, as: 'question' }]
    })
  }

  /**
   * Récupère une carte par son ID.
   *
   * @param {number} id - ID de la carte
   * @returns {Promise<LeitnerCard|null>}
   */
  async getCardById(id) {
    return await LeitnerCard.findByPk(id, {
      include: [
        { model: LeitnerBox, as: 'leitnerBox' },
        { model: Question, as: 'question' }
      ]
    })
  }

  /**
   * Retourne les cartes d'un système dont la date de révision est atteinte ou dépassée.
   *
   * @param {number} systemId - ID du système Leitner
   * @returns {Promise<LeitnerCard[]>}
   */
  async getDueCards(systemId) {
    const now = dayjs().toDate()
    return await LeitnerCard.findAll({
      include: [
        {
          model: LeitnerBox,
          as: 'leitnerBox',
          where: { idSystem: systemId },
          required: true
        },
        { model: Question, as: 'question' }
      ],
      where: {
        [Op.or]: [{ next_review_at: { [Op.lte]: now } }, { next_review_at: null }]
      }
    })
  }

  /**
   * Ajoute une carte dans la boîte de niveau 1 du système.
   *
   * @param {object} data - Données de la carte (idQuestion, idSystem...)
   * @param {{ canAdd: boolean }} userRights - Droits de l'utilisateur
   * @returns {Promise<LeitnerCard>}
   * @throws {Error} Si l'utilisateur n'a pas les droits ou si la boîte niveau 1 est introuvable
   */
  async addCard(data, userRights) {
    if (!userRights.canAdd) {
      const err = new Error('Droits insuffisants pour ajouter une carte.')
      err.statusCode = 403
      throw err
    }

    const box = await LeitnerBox.findOne({ where: { level: 1, idSystem: data.idSystem } })
    if (!box) throw new Error('Boîte de niveau 1 introuvable pour ce système.')

    return await LeitnerCard.create({
      ...data,
      fifo: true,
      idBox: box.idBox,
      next_review_at: null,
      last_review_at: null,
      review_count: 0,
      correct_count: 0,
      incorrect_count: 0
    })
  }

  /**
   * Met à jour les données d'une carte.
   *
   * @param {number} id - ID de la carte
   * @param {object} data - Nouvelles données (idQuestion, mindMapNodeId optionnel : chaîne ou null pour retirer le lien)
   * @param {{ canEdit: boolean }} userRights - Droits de l'utilisateur
   * @returns {Promise<LeitnerCard|null>}
   */
  async updateCard(id, data, userRights) {
    const card = await LeitnerCard.findByPk(id)
    if (!card || !userRights.canEdit) return null
    const { idQuestion } = data
    const changes = { idQuestion }
    // CHOIX: le lien au nœud de carte mentale n'est modifié que si la clé est fournie (null = retirer)
    // RAISON: un PUT existant sans mindMapNodeId ne doit pas effacer le lien déjà posé.
    if (Object.prototype.hasOwnProperty.call(data, 'mindMapNodeId')) changes.mindMapNodeId = data.mindMapNodeId
    await card.update(changes)
    return card
  }

  /**
   * Traite la réponse à une carte et applique l'algorithme Leitner :
   * - Bonne réponse → boîte suivante (max niveau 5)
   * - Mauvaise réponse → retour boîte niveau 1
   * Met à jour next_review_at, les compteurs et last_review_at.
   * La correction est sémantique : on compare la réponse libre de l'étudiant
   * aux bonnes réponses enregistrées pour la question.
   *
   * @param {number} cardId - ID de la carte
   * @param {string} studentAnswer - Réponse saisie par l'étudiant
   * @param {number|null} [userId] - Utilisateur (plafond quotidien de corrections par Mistral)
   * @param {number|null} [runId] - Parcours de révision adaptative : si fourni, la réponse est journalisée pour le
   *   taux de rappel (C-07.02). Sans lui, comportement inchangé.
   * @throws {Error} Avec `runId` : statusCode 404, 409 ou 400 si le parcours n'accepte pas cette réponse (avant toute correction)
   * @returns {Promise<{ success: boolean, correction: string, score: number, explanation: string, decision_zone: string, degraded?: boolean, degraded_message?: string }|null>}
   */
  async correctResponse(cardId, studentAnswer, userId = null, runId = null) {
    const card = await LeitnerCard.findByPk(cardId, {
      include: [
        { model: LeitnerBox, as: 'leitnerBox' },
        { model: Question, as: 'question' }
      ]
    })

    if (!card) return null

    // Parcours adaptatif : refus avant toute correction (aucun quota Mistral consommé, aucune carte modifiée).
    if (runId) {
      await leitnerAttemptService.assertRunAcceptsAnswer({
        runId,
        userId,
        idSystem: card.leitnerBox.idSystem,
        idCard: card.idCard
      })
    }

    const question = card.question
    let isCorrect, gradeResult

    if (question?.type === 'mcq') {
      // Correction exacte : studentAnswer est l'index (string) de l'option choisie
      const options = question.content?.options ?? []
      const chosenIdx = parseInt(studentAnswer, 10)
      isCorrect = !isNaN(chosenIdx) && options[chosenIdx]?.correct === true
      const correctOpt = options.find((o) => o.correct)
      gradeResult = {
        is_correct: isCorrect,
        score: isCorrect ? 1 : 0,
        explanation: null,
        decision_zone: null,
        correction: correctOpt?.text ?? ''
      }
    } else {
      // Correction sémantique IA pour les questions ouvertes
      const correctResponses = await Response.findAll({
        where: { idQuestion: card.idQuestion, correction: true }
      })

      if (correctResponses.length === 0) return null

      const correctAnswers = correctResponses.map((r) => r.content)
      if (String(studentAnswer ?? '').trim() === '') {
        // CHOIX: validation sans réponse (« je ne sais pas ») : ratée d'office, sans appel à l'IA ni quota consommé.
        // RAISON: l'étudiant qui ne sait pas doit pouvoir valider la carte pour avancer ; c'est un échec fiable,
        // pas une panne (le validateur ne l'autorise que dans un parcours adaptatif).
        gradeResult = { is_correct: false, score: 0, explanation: null, decision_zone: null }
      } else {
        gradeResult = await mistralGradingService.grade(correctAnswers, studentAnswer, question?.statement, { userId })
      }
      gradeResult.correction = correctAnswers.join(' / ')
      isCorrect = gradeResult.is_correct
    }

    const currentLevel = card.leitnerBox.level
    const systemId = card.leitnerBox.idSystem

    // CHOIX: retour au niveau 1 sur mauvaise réponse (règle Leitner classique)
    // plutôt que niveau - 1, pour renforcer la mémorisation des cartes oubliées
    const newLevel = isCorrect ? Math.min(currentLevel + 1, 5) : 1

    const nextBox = await LeitnerBox.findOne({
      where: { level: newLevel, idSystem: systemId }
    })

    const now = dayjs()
    const nextReviewAt = nextBox ? now.add(nextBox.intervall, 'second').toDate() : null

    const cardUpdate = {
      idBox: nextBox ? nextBox.idBox : card.idBox,
      fifo: newLevel < 5,
      dateTimeFifo: nextReviewAt,
      next_review_at: nextReviewAt,
      last_review_at: now.toDate(),
      review_count: card.review_count + 1,
      correct_count: isCorrect ? card.correct_count + 1 : card.correct_count,
      incorrect_count: isCorrect ? card.incorrect_count : card.incorrect_count + 1
    }

    if (runId) {
      // CHOIX: dans un parcours adaptatif, la mise à jour de la carte et la tentative journalisée sont écrites dans
      // UNE transaction : les deux ou aucune (DECISIONS.md 2026-12-04, qui remplace le best-effort du 2026-12-03).
      // RAISON: une panne entre les deux écritures laissait une carte avancée sans tentative et sous-estimait le taux
      // de rappel R, donc la décision du moteur. Une erreur remonte désormais : la carte n'a pas bougé, l'étudiant
      // peut renvoyer sa réponse. Le mode libre (sans runId) n'a pas de journal et reste hors transaction.
      await instance.transaction(async (transaction) => {
        await card.update(cardUpdate, { transaction })
        await leitnerAttemptService.recordAttempt(
          {
            userId,
            idCard: card.idCard,
            idSystem: systemId,
            runId,
            isCorrect: Boolean(isCorrect),
            isReliable: leitnerAttemptService.isReliableResult(gradeResult)
          },
          { transaction }
        )
      })
    } else {
      await card.update(cardUpdate)
    }

    return {
      success: isCorrect,
      correction: gradeResult.correction,
      score: gradeResult.score,
      explanation: gradeResult.explanation,
      decision_zone: gradeResult.decision_zone,
      ...(gradeResult.degraded ? { degraded: true, degraded_message: gradeResult.degraded_message } : {}),
      newLevel: nextBox ? newLevel : currentLevel
    }
  }

  /**
   * Résout les droits d'un utilisateur sur un système Leitner.
   * Propriétaire du système → droits complets. Utilisateur partagé → droits depuis LeitnerSystemsUsers.
   *
   * Mis en cache 30 s (Redis, `helpers/leitnerRightsCache.js` — recommandation R5, B4_RENDU.md §5) :
   * chaque écriture sur une carte (ajout/édition/suppression) résolvait 1-2 requêtes DB à chaque appel.
   * Invalidé explicitement à chaque changement de partage (`LeitnerSystemsUsers`/`LeitnerSystem.share`),
   * la TTL courte n'est qu'un filet de sécurité pour les cas non couverts par l'invalidation explicite.
   *
   * @param {number} userId - ID de l'utilisateur
   * @param {number} idSystem - ID du système Leitner
   * @returns {Promise<{ canAdd: boolean, canEdit: boolean, canDelete: boolean }>}
   */
  async resolveUserRights(userId, idSystem) {
    const cached = await rightsCache.getCachedRights(userId, idSystem)
    if (cached) return cached

    const rights = await this._resolveUserRightsFromDb(userId, idSystem)
    await rightsCache.setCachedRights(userId, idSystem, rights)
    return rights
  }

  /**
   * Résolution des droits directement depuis la DB, sans passer par le cache (source de vérité).
   *
   * @param {number} userId
   * @param {number} idSystem
   * @returns {Promise<{ canAdd: boolean, canEdit: boolean, canDelete: boolean }>}
   */
  async _resolveUserRightsFromDb(userId, idSystem) {
    const owned = await LeitnerSystem.findOne({ where: { idSystem, idUser: userId } })
    if (owned) return { canAdd: true, canEdit: true, canDelete: true }

    const shared = await LeitnerSystemsUsers.findOne({ where: { idUser: userId, idSystem } })
    if (!shared) return { canAdd: false, canEdit: false, canDelete: false }

    return {
      canAdd: shared.writeRight,
      canEdit: shared.writeRight,
      canDelete: shared.shareWithAllRights
    }
  }

  /**
   * Retourne l'idSystem d'une carte via sa boîte.
   *
   * @param {number} cardId - ID de la carte
   * @returns {Promise<number|null>}
   */
  async getCardSystem(cardId) {
    const card = await LeitnerCard.findByPk(cardId, {
      include: [{ model: LeitnerBox, as: 'leitnerBox' }]
    })
    return card?.leitnerBox?.idSystem ?? null
  }

  /**
   * Retourne toutes les cartes d'un système Leitner avec leur boîte courante et l'énoncé de la question.
   *
   * @param {number} systemId - ID du système Leitner
   * @returns {Promise<LeitnerCard[]>}
   */
  async getCardsBySystemId(systemId) {
    return await LeitnerCard.findAll({
      attributes: ['idCard', 'idBox', 'idQuestion', 'mindMapNodeId'],
      include: [
        {
          model: LeitnerBox,
          as: 'leitnerBox',
          where: { idSystem: systemId },
          required: true,
          attributes: ['idBox', 'level', 'color']
        },
        {
          model: Question,
          as: 'question',
          attributes: ['idQuestion', 'statement', 'type']
        }
      ]
    })
  }

  /**
   * Supprime une carte.
   *
   * @param {number} id - ID de la carte
   * @param {{ canDelete: boolean }} userRights - Droits de l'utilisateur
   * @returns {Promise<boolean>}
   */
  async deleteCard(id, userRights) {
    const card = await LeitnerCard.findByPk(id)
    if (!card || !userRights.canDelete) return false
    await card.destroy()
    return true
  }
}

module.exports = new LeitnerCardService()
