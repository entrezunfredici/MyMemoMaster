const { Op } = require('sequelize')
const {
  Whiteboard,
  WhiteboardZone,
  WhiteboardZonePermission,
  ClassGroupUsers
} = require('../models/index')
const WhiteboardError = require('../helpers/whiteboard/WhiteboardError')

// Actions retenues (comment, publish, export, present : plus tard). La gestion des droits n'en est pas une :
// elle est réservée à l'enseignant propriétaire (décision du 2026-12-13).
const ACTIONS = ['read', 'create', 'edit_content', 'transform', 'delete']
const SUBJECT_TYPES = ['user', 'classGroup']

/**
 * Contexte d'autorisation d'un utilisateur sur UN tableau : chargé une fois par requête, il répond ensuite
 * à `can(zoneId, action)` sans autre requête SQL.
 *
 * @typedef {Object} BoardContext
 * @property {Object} board - Le tableau (instance Sequelize)
 * @property {boolean} isOwner - L'utilisateur est le propriétaire du tableau
 * @property {Map<string, Object>} zonesById - Toutes les zones du tableau (pas seulement les lisibles)
 * @property {(zoneId: string, action: string) => boolean} can - Droit effectif sur une zone
 * @property {(zoneId: string) => string[]} actionsFor - Actions effectives sur une zone (pour l'interface)
 */

class WhiteboardPolicyService {
  /**
   * Construit le contexte d'autorisation d'un utilisateur sur un tableau.
   *
   * Règles (voir DECISIONS.md) : le propriétaire a tous les droits ; sinon les droits d'une zone sont ceux de
   * la règle la plus proche en remontant la chaîne des zones parentes (une zone sans règle hérite de son parent).
   * Sans règle applicable, tout est refusé, et `read` est requis pour toute autre action.
   *
   * @param {number} boardId
   * @param {number} userId
   * @returns {Promise<BoardContext>}
   * @throws {WhiteboardError} 404 si le tableau n'existe pas OU si l'utilisateur n'a aucun accès en lecture
   *   (même réponse dans les deux cas : l'existence d'un tableau privé n'est pas révélée)
   */
  async buildContext(boardId, userId) {
    const board = await Whiteboard.findByPk(boardId)
    if (!board) throw this.notFound()

    const zones = await WhiteboardZone.findAll({ where: { whiteboardId: board.id } })
    const zonesById = new Map(zones.map((zone) => [zone.id, zone]))
    const isOwner = board.ownerId === userId
    const rightsByZone = isOwner ? new Map() : await this._loadRights(zonesById, userId)

    const can = (zoneId, action) => {
      if (isOwner) return true
      let zone = zonesById.get(zoneId)
      while (zone) {
        const rights = rightsByZone.get(zone.id)
        if (rights) return rights.has(action) && rights.has('read')
        zone = zone.parentZoneId ? zonesById.get(zone.parentZoneId) : null
      }
      return false
    }

    const actionsFor = (zoneId) => ACTIONS.filter((action) => can(zoneId, action))

    if (!isOwner && !zones.some((zone) => can(zone.id, 'read'))) throw this.notFound()
    return { board, isOwner, zonesById, can, actionsFor }
  }

  /**
   * Charge les actions autorisées par zone pour un utilisateur (règles directes + règles de ses groupes classe).
   *
   * @param {Map<string, Object>} zonesById
   * @param {number} userId
   * @returns {Promise<Map<string, Set<string>>>} zoneId → ensemble d'actions (zones sans règle absentes)
   * @private
   */
  async _loadRights(zonesById, userId) {
    if (zonesById.size === 0) return new Map()
    const memberships = await ClassGroupUsers.findAll({ where: { userId }, attributes: ['classGroupId'] })
    const subjects = [{ subjectType: 'user', subjectId: userId }]
    if (memberships.length > 0) {
      subjects.push({ subjectType: 'classGroup', subjectId: { [Op.in]: memberships.map((m) => m.classGroupId) } })
    }
    const rows = await WhiteboardZonePermission.findAll({
      where: { zoneId: { [Op.in]: [...zonesById.keys()] }, [Op.or]: subjects }
    })
    const rights = new Map()
    for (const row of rows) {
      const set = rights.get(row.zoneId) || new Set()
      for (const action of row.actions || []) {
        if (ACTIONS.includes(action)) set.add(action)
      }
      rights.set(row.zoneId, set)
    }
    return rights
  }

  /**
   * Exige le rôle de propriétaire (gestion du tableau et de ses zones).
   *
   * @param {BoardContext} context
   * @throws {WhiteboardError} 403 si l'utilisateur n'est pas le propriétaire
   */
  assertOwner(context) {
    if (!context.isOwner) {
      throw new WhiteboardError(403, 'Accès refusé. Seul le propriétaire peut effectuer cette action.', 'forbidden')
    }
  }

  /**
   * @returns {WhiteboardError} 404 générique « tableau introuvable »
   */
  notFound() {
    return new WhiteboardError(404, 'Tableau introuvable.', 'not_found')
  }
}

module.exports = new WhiteboardPolicyService()
module.exports.ACTIONS = ACTIONS
module.exports.SUBJECT_TYPES = SUBJECT_TYPES
