const { Op } = require('sequelize')
const { WhiteboardObject, Diagramme } = require('../models/index')
const policy = require('./WhiteboardPolicy.service')
const realtime = require('./WhiteboardRealtime.service')
const WhiteboardError = require('../helpers/whiteboard/WhiteboardError')
const {
  GEOMETRY_KEYS,
  validatePayload,
  validateStyle,
  validateGeometry,
  assertCanNest
} = require('../helpers/whiteboard/objectTypes')

const MAX_OPERATIONS_PER_REQUEST = 200
const UPDATE_KEYS = ['payload', 'style']

// Action de zone requise par type d'opération (une édition de texte n'autorise pas à déplacer ni supprimer)
const REQUIRED_ACTION = {
  'object.create': 'create',
  'object.update': 'edit_content',
  'object.transform': 'transform',
  'object.delete': 'delete'
}

// Actions qu'un auteur peut faire sur ses propres objets dès qu'il peut créer dans leur zone
const OWN_OBJECT_ACTIONS = ['edit_content', 'transform', 'delete']

const reject = (code, message, status = 400) => new WhiteboardError(status, message, code)

/**
 * @param {Object} object - instance WhiteboardObject
 * @returns {Object} représentation JSON exposée au client
 */
const toDto = (object) => (object.toJSON ? object.toJSON() : object)

class WhiteboardObjectService {
  /**
   * Liste les objets des zones que l'utilisateur peut lire.
   *
   * @param {number} boardId
   * @param {number} userId
   * @param {{zoneId?: string, limit?: number, offset?: number}} [filters] - sans `limit`, tous les objets sont renvoyés
   * @returns {Promise<{objects: Object[], total: number}>} objets triés par zIndex, création puis id (ordre stable,
   *   donc pagination fiable) ; `total` = nombre d'objets lisibles avant pagination
   * @throws {WhiteboardError} 404 si le tableau est inaccessible
   */
  async findAll(boardId, userId, { zoneId, limit, offset = 0 } = {}) {
    const context = await policy.buildContext(boardId, userId)
    const readable = [...context.zonesById.keys()].filter((id) => context.can(id, 'read'))
    const zoneIds = zoneId ? readable.filter((id) => id === zoneId) : readable
    if (zoneIds.length === 0) return { objects: [], total: 0 }
    const { rows, count } = await WhiteboardObject.findAndCountAll({
      where: { whiteboardId: context.board.id, zoneId: { [Op.in]: zoneIds } },
      order: [['zIndex', 'ASC'], ['createdAt', 'ASC'], ['id', 'ASC']],
      ...(limit ? { limit, offset } : {})
    })
    return { objects: rows.map(toDto), total: count }
  }

  /**
   * Applique un lot d'opérations. Chaque opération est traitée séparément (sa propre issue) : un refus n'annule
   * pas les autres, et l'auteur est toujours l'utilisateur authentifié, jamais une valeur du corps de requête.
   *
   * @param {number} boardId
   * @param {number} userId
   * @param {Object[]} operations - { operationId, kind, objectId, ... } (voir `_applyOne`)
   * @returns {Promise<Object[]>} un résultat par opération, dans l'ordre :
   *   `{ operationId, status: 'applied', objectId, objectVersion, duplicate? }` ou
   *   `{ operationId, status: 'rejected', code, message, currentObject? }`
   * @throws {WhiteboardError} 404 / 409 (tableau archivé) / 400 (lot trop grand)
   */
  async applyOperations(boardId, userId, operations) {
    if (!Array.isArray(operations) || operations.length === 0) {
      throw reject('invalid', 'Au moins une opération est attendue.')
    }
    if (operations.length > MAX_OPERATIONS_PER_REQUEST) {
      throw reject('invalid', `Un lot ne peut pas dépasser ${MAX_OPERATIONS_PER_REQUEST} opérations.`)
    }
    const context = await policy.buildContext(boardId, userId)
    if (context.board.archivedAt) throw reject('archived', 'Ce tableau est archivé : restaurez-le pour le modifier.', 409)

    const results = []
    // Ce qui a réellement changé, publié aux autres participants une fois le lot traité (rien pour les refus ni les rejeux)
    const changes = { created: [], updated: [], deleted: [] }
    for (const operation of operations) {
      try {
        results.push({ operationId: operation.operationId, status: 'applied', ...(await this._applyOne(context, userId, operation, changes)) })
      } catch (error) {
        if (!(error instanceof WhiteboardError)) throw error
        const result = { operationId: operation.operationId, status: 'rejected', code: error.code, message: error.message }
        if (error.currentObject) result.currentObject = error.currentObject
        results.push(result)
      }
    }
    realtime.publishObjectChanges(context.board.id, changes)
    return results
  }

  /**
   * @param {import('./WhiteboardPolicy.service').BoardContext} context
   * @param {number} userId
   * @param {Object} operation
   * @param {{created: Object[], updated: Object[], deleted: Object[]}} changes - complété avec ce qui est appliqué
   * @returns {Promise<{objectId: string, objectVersion?: number, duplicate?: boolean}>}
   * @throws {WhiteboardError} refus de l'opération (code machine dans `error.code`)
   * @private
   */
  async _applyOne(context, userId, operation, changes) {
    const action = REQUIRED_ACTION[operation.kind]
    if (!action) throw reject('invalid', 'Type d\'opération inconnu.')
    if (operation.kind === 'object.create') return this._create(context, userId, operation, changes)

    const object = await WhiteboardObject.findOne({
      where: { id: operation.objectId, whiteboardId: context.board.id }
    })
    if (!object) {
      // Une suppression rejouée (réponse perdue) ne doit pas échouer : l'objet n'existe déjà plus.
      if (operation.kind === 'object.delete') return { objectId: operation.objectId, duplicate: true }
      throw reject('not_found', 'Objet introuvable.', 404)
    }
    if (!this._canActOn(context, userId, object, action)) {
      throw reject('forbidden', 'Action non autorisée dans cette zone.', 403)
    }

    if (operation.kind === 'object.delete') {
      this._assertBaseVersion(object, operation.baseVersion, { optional: true })
      await object.destroy()
      changes.deleted.push({ objectId: object.id, zoneId: object.zoneId })
      return { objectId: object.id }
    }

    const patch = operation.changes
    if (patch === null || typeof patch !== 'object' || Array.isArray(patch) || Object.keys(patch).length === 0) {
      throw reject('invalid', 'Les modifications sont absentes.')
    }
    const allowed = operation.kind === 'object.update' ? UPDATE_KEYS : GEOMETRY_KEYS
    const unknown = Object.keys(patch).filter((key) => !allowed.includes(key))
    if (unknown.length) {
      throw reject('invalid', `Champ non modifiable par cette opération : ${unknown.join(', ')}.`)
    }
    this._assertBaseVersion(object, operation.baseVersion, { optional: false })

    if (operation.kind === 'object.update') {
      if (patch.payload !== undefined) validatePayload(object.type, patch.payload)
      if (patch.style !== undefined) validateStyle(patch.style)
    } else {
      validateGeometry(patch)
    }
    if (patch.payload !== undefined && object.type === 'mindmap') {
      await this._assertMindmapAccess(patch.payload.idMindMap, userId)
    }

    // CHOIX: UPDATE conditionnel sur `version` plutôt que lecture puis écriture
    // RAISON: deux modifications simultanées lisent la même version ; seule la première satisfait la clause WHERE,
    // l'autre reçoit un conflit explicite au lieu d'écraser silencieusement (CDC §8.2).
    const [updated] = await WhiteboardObject.update(
      { ...patch, version: object.version + 1 },
      { where: { id: object.id, version: object.version } }
    )
    if (updated === 0) await this._throwVersionConflict(object.id)
    const version = object.version + 1
    changes.updated.push({ ...toDto(object), ...patch, version })
    return { objectId: object.id, objectVersion: version }
  }

  /**
   * Droit d'agir sur un objet existant : l'action donnée par la zone, ou, pour son auteur, la possibilité de
   * reprendre ce qu'il a lui-même tracé tant qu'il peut créer dans la zone.
   *
   * @param {import('./WhiteboardPolicy.service').BoardContext} context
   * @param {number} userId
   * @param {Object} object - instance WhiteboardObject
   * @param {string} action
   * @returns {boolean}
   * @private
   */
  _canActOn(context, userId, object, action) {
    if (context.can(object.zoneId, action)) return true
    // CHOIX: l'auteur modifie, déplace et efface ses propres objets avec le seul droit de créer
    // RAISON: un élève à qui l'on permet d'écrire doit pouvoir effacer ses erreurs, sans recevoir pour autant le
    // droit de toucher au travail des autres (niveau « Tout modifier »)
    return OWN_OBJECT_ACTIONS.includes(action) && object.createdBy === userId && context.can(object.zoneId, 'create')
  }

  /**
   * @param {import('./WhiteboardPolicy.service').BoardContext} context
   * @param {number} userId
   * @param {Object} operation
   * @returns {Promise<{objectId: string, objectVersion: number, duplicate?: boolean}>}
   * @private
   */
  async _create(context, userId, operation, changes) {
    const { objectId, zoneId, type, parentObjectId = null } = operation
    const geometry = operation.geometry ?? {}
    const style = operation.style ?? {}
    const payload = operation.payload ?? {}

    validatePayload(type, payload)
    validateStyle(style)
    validateGeometry(geometry)

    if (!context.zonesById.has(zoneId)) throw reject('zone_not_found', 'Zone introuvable.', 404)
    if (!context.can(zoneId, 'create')) throw reject('forbidden', 'Création non autorisée dans cette zone.', 403)

    // Rejeu d'une création déjà appliquée (réponse perdue) : succès idempotent, pas de doublon.
    const existing = await WhiteboardObject.findByPk(objectId)
    if (existing) {
      if (existing.whiteboardId === context.board.id && existing.createdBy === userId) {
        return { objectId, objectVersion: existing.version, duplicate: true }
      }
      throw reject('conflict', 'Cet identifiant d\'objet est déjà utilisé.', 409)
    }

    if (parentObjectId) {
      const parent = await WhiteboardObject.findOne({ where: { id: parentObjectId, whiteboardId: context.board.id } })
      if (!parent) throw reject('parent_not_found', 'Objet parent introuvable.', 404)
      // Le trait appartient à la zone de l'objet qui le contient : pas de contournement des droits par la zone.
      if (parent.zoneId !== zoneId) throw reject('invalid', 'L\'objet et son parent doivent être dans la même zone.')
      assertCanNest(type, parent.type)
    }
    if (type === 'mindmap') await this._assertMindmapAccess(payload.idMindMap, userId)

    try {
      const created = await WhiteboardObject.create({
        id: objectId,
        whiteboardId: context.board.id,
        zoneId,
        parentObjectId,
        type,
        style,
        payload,
        createdBy: userId,
        ...geometry
      })
      changes.created.push(toDto(created))
      return { objectId: created.id, objectVersion: created.version }
    } catch (error) {
      // Deux rejeux simultanés de la même création : le second perd la course sur la clé primaire.
      if (error.name !== 'SequelizeUniqueConstraintError') throw error
      const winner = await WhiteboardObject.findByPk(objectId)
      if (winner?.whiteboardId === context.board.id && winner.createdBy === userId) {
        return { objectId, objectVersion: winner.version, duplicate: true }
      }
      throw reject('conflict', 'Cet identifiant d\'objet est déjà utilisé.', 409)
    }
  }

  /**
   * @param {Object} object
   * @param {number|undefined} baseVersion
   * @param {{optional: boolean}} options
   * @throws {WhiteboardError} 409 `version_conflict` (avec l'objet courant) ou 400 si la version est exigée
   * @private
   */
  _assertBaseVersion(object, baseVersion, { optional }) {
    if (baseVersion === undefined || baseVersion === null) {
      if (optional) return
      throw reject('invalid', 'La version de base (baseVersion) est requise.')
    }
    if (baseVersion !== object.version) {
      const error = reject('version_conflict', 'L\'objet a été modifié entre-temps.', 409)
      error.currentObject = toDto(object)
      throw error
    }
  }

  /**
   * @param {string} objectId
   * @throws {WhiteboardError} 409 `version_conflict` avec l'état courant de l'objet
   * @private
   */
  async _throwVersionConflict(objectId) {
    const current = await WhiteboardObject.findByPk(objectId)
    const error = reject('version_conflict', 'L\'objet a été modifié entre-temps.', 409)
    if (current) error.currentObject = toDto(current)
    throw error
  }

  /**
   * Une carte mentale liée ne doit pas servir à contourner ses droits (CDC T16) : seul son propriétaire l'insère.
   *
   * @param {number} idMindMap
   * @param {number} userId
   * @throws {WhiteboardError} 403 si la carte n'existe pas ou n'appartient pas à l'utilisateur
   * @private
   */
  async _assertMindmapAccess(idMindMap, userId) {
    const map = await Diagramme.findByPk(idMindMap, { attributes: ['idMindMap', 'userId'] })
    // Même réponse pour « inexistante » et « à un autre » : on ne révèle pas l'existence d'une carte privée.
    if (!map || map.userId !== userId) throw reject('forbidden', 'Carte mentale inaccessible.', 403)
  }
}

module.exports = new WhiteboardObjectService()
module.exports.MAX_OPERATIONS_PER_REQUEST = MAX_OPERATIONS_PER_REQUEST
