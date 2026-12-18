const { WhiteboardZonePermission, User, ClassGroup } = require('../models/index')
const policy = require('./WhiteboardPolicy.service')
const realtime = require('./WhiteboardRealtime.service')
const WhiteboardError = require('../helpers/whiteboard/WhiteboardError')

const { ACTIONS, SUBJECT_TYPES } = policy

const invalid = (message) => new WhiteboardError(400, message, 'invalid')

class WhiteboardPermissionService {
  /**
   * Liste les règles d'une zone (propriétaire ou enseignant du groupe).
   *
   * @param {number} boardId
   * @param {string} zoneId
   * @param {number} userId
   * @returns {Promise<Object[]>}
   * @throws {WhiteboardError} 404 (tableau ou zone) / 403
   */
  async findAll(boardId, zoneId, userId) {
    const context = await policy.buildContext(boardId, userId)
    policy.assertManager(context)
    this._requireZone(context, zoneId)
    return WhiteboardZonePermission.findAll({ where: { zoneId }, order: [['id', 'ASC']] })
  }

  /**
   * Accorde (ou remplace) les actions d'un sujet sur une zone : une seule règle par (zone, sujet).
   * Les zones filles héritent de la règle tant qu'elles n'ont pas la leur.
   *
   * @param {number} boardId
   * @param {string} zoneId
   * @param {number} userId
   * @param {{subjectType: 'user'|'classGroup', subjectId: number, actions: string[]}} data
   * @returns {Promise<{permission: Object, created: boolean}>}
   * @throws {WhiteboardError} 404 / 403 / 400 (actions, sujet) / 409 (tableau archivé)
   */
  async grant(boardId, zoneId, userId, data) {
    const context = await policy.buildContext(boardId, userId)
    policy.assertManager(context)
    this._assertWritable(context.board)
    this._requireZone(context, zoneId)

    const actions = this._normalizeActions(data.actions)
    const { subjectType, subjectId } = data
    if (!SUBJECT_TYPES.includes(subjectType)) {
      throw invalid(`subjectType doit être : ${SUBJECT_TYPES.join(', ')}.`)
    }
    await this._assertSubject(subjectType, subjectId, userId, context.board.ownerId)

    const existing = await WhiteboardZonePermission.findOne({ where: { zoneId, subjectType, subjectId } })
    if (existing) {
      await existing.update({ actions, grantedBy: userId })
      realtime.refreshBoard(context.board.id, 'permissions')
      return { permission: existing, created: false }
    }
    const permission = await WhiteboardZonePermission.create({ zoneId, subjectType, subjectId, actions, grantedBy: userId })
    realtime.refreshBoard(context.board.id, 'permissions')
    return { permission, created: true }
  }

  /**
   * Retire une règle.
   *
   * @param {number} boardId
   * @param {string} zoneId
   * @param {number} permissionId
   * @param {number} userId
   * @throws {WhiteboardError} 404 (tableau, zone ou règle) / 403 / 409 (archivé)
   */
  async revoke(boardId, zoneId, permissionId, userId) {
    const context = await policy.buildContext(boardId, userId)
    policy.assertManager(context)
    this._assertWritable(context.board)
    this._requireZone(context, zoneId)
    const permission = await WhiteboardZonePermission.findOne({ where: { id: permissionId, zoneId } })
    if (!permission) throw new WhiteboardError(404, 'Droit introuvable.', 'not_found')
    await permission.destroy()
    realtime.refreshBoard(context.board.id, 'permissions')
  }

  /**
   * `read` est exigé pour toute autre action (voir la politique) : l'imposer ici évite les règles inertes.
   *
   * @param {string[]} actions
   * @returns {string[]} actions dédoublonnées, dans l'ordre canonique
   * @throws {WhiteboardError} 400
   * @private
   */
  _normalizeActions(actions) {
    if (!Array.isArray(actions) || actions.length === 0) throw invalid('Au moins une action est requise.')
    const unknown = actions.filter((action) => !ACTIONS.includes(action))
    if (unknown.length) throw invalid(`Actions inconnues : ${unknown.join(', ')}.`)
    if (!actions.includes('read')) throw invalid('L\'action « read » est requise pour toute autre action.')
    return ACTIONS.filter((action) => actions.includes(action))
  }

  /**
   * Vérifie le sujet : un utilisateur existant (autre que le propriétaire), ou un groupe classe que l'utilisateur
   * a créé ou dont il est enseignant (on ne partage pas avec la classe d'un autre).
   *
   * @private
   */
  async _assertSubject(subjectType, subjectId, userId, boardOwnerId) {
    if (subjectType === 'user') {
      if (subjectId === boardOwnerId) throw invalid('Le propriétaire a déjà tous les droits.')
      const user = await User.findByPk(subjectId, { attributes: ['userId'] })
      if (!user) throw new WhiteboardError(404, 'Utilisateur introuvable.', 'not_found')
      return
    }
    const group = await ClassGroup.findByPk(subjectId, { attributes: ['id', 'createdBy'] })
    const allowed = group && (group.createdBy === userId || (await policy.groupRole(group.id, userId)) === 'teacher')
    if (!allowed) throw new WhiteboardError(404, 'Groupe classe introuvable.', 'not_found')
  }

  _requireZone(context, zoneId) {
    if (!context.zonesById.has(zoneId)) throw new WhiteboardError(404, 'Zone introuvable.', 'not_found')
  }

  _assertWritable(board) {
    if (board.archivedAt) {
      throw new WhiteboardError(409, 'Ce tableau est archivé : restaurez-le pour le modifier.', 'archived')
    }
  }
}

module.exports = new WhiteboardPermissionService()
