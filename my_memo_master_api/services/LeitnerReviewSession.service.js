const { Op } = require('sequelize')
const { LeitnerReviewSession, LeitnerSystem } = require('../models/index')
const revisionSessionService = require('./RevisionSession.service')
const { emit: emitBadgeEvent } = require('../helpers/badges/badgeEvents')

class LeitnerReviewSessionService {
  /**
   * Journalise une session de révision Leitner réellement effectuée — complète
   * (dernière carte due atteinte) ou partielle (sortie anticipée). Une session
   * complète valide en plus automatiquement la séance planifiée du jour
   * correspondante, si elle existe (voir
   * RevisionSession.service.js#validateMatchingSessions) — pas une session
   * partielle, sur demande explicite de l'utilisateur (2026-09-04).
   *
   * @param {object} data - { userId, idSystem, cardsReviewed, durationSeconds, completed? }
   * @returns {Promise<LeitnerReviewSession>}
   */
  async create(data) {
    const { userId, idSystem, cardsReviewed, durationSeconds, completed = true } = data
    // Instantané du système (nom, matière) : l'historique reste lisible si le système est supprimé plus tard.
    const system = await LeitnerSystem.findByPk(idSystem, { attributes: ['name', 'subjectId'] })
    const session = await LeitnerReviewSession.create({
      userId,
      idSystem,
      cardsReviewed,
      durationSeconds,
      completed,
      systemName: system?.name ?? null,
      subjectId: system?.subjectId ?? null
    })
    if (completed) {
      await revisionSessionService.validateMatchingSessions({ userId, idSystem })
    }
    // Pratique réelle (cardsReviewed >= 1 garanti par le validateur) : jour d'activité + badges.
    await emitBadgeEvent('leitner.session.completed', { userId })
    return session
  }

  /**
   * Sessions de l'utilisateur, éventuellement filtrées par matière (via le
   * système Leitner rattaché) — même filtre que celui utilisé pour les KPI
   * personnels restreints aux matières consenties. Les séances dont le système a
   * été supprimé sont conservées : leur matière est celle de l'instantané.
   *
   * @param {number} userId
   * @param {number[]} [subjectIds] - si fourni, restreint aux systèmes de ces matières
   * @returns {LeitnerReviewSession[]}
   */
  async findByUser(userId, subjectIds) {
    const include = [{ model: LeitnerSystem, as: 'system', attributes: [], required: false }]
    const where = { userId }
    if (subjectIds) {
      where[Op.or] = [{ '$system.subjectId$': { [Op.in]: subjectIds } }, { idSystem: null, subjectId: { [Op.in]: subjectIds } }]
    }
    return await LeitnerReviewSession.findAll({ where, include })
  }
}

module.exports = new LeitnerReviewSessionService()
