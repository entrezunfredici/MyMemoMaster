const { WhiteboardZone } = require('../models/index')
const policy = require('./WhiteboardPolicy.service')
const realtime = require('./WhiteboardRealtime.service')
const WhiteboardError = require('../helpers/whiteboard/WhiteboardError')
const { validateGeometry } = require('../helpers/whiteboard/objectTypes')

// Garde-fou : une zone dans une zone dans une zone… reste lisible et bornée (parcours des droits, rendu)
const MAX_ZONE_DEPTH = 5
const GEOMETRY_FIELDS = ['x', 'y', 'width', 'height']

const invalid = (message) => new WhiteboardError(400, message, 'invalid')

/**
 * @param {Map<string, Object>} zonesById
 * @param {string|null} zoneId
 * @returns {number} profondeur de la zone (0 = premier niveau)
 */
function depthOf(zonesById, zoneId) {
  let depth = 0
  for (let zone = zonesById.get(zoneId); zone?.parentZoneId; zone = zonesById.get(zone.parentZoneId)) depth += 1
  return depth
}

/**
 * @param {Map<string, Object>} zonesById
 * @param {string} zoneId
 * @returns {number} hauteur du sous-arbre sous la zone (0 = aucune zone fille)
 */
function subtreeHeight(zonesById, zoneId) {
  const children = [...zonesById.values()].filter((zone) => zone.parentZoneId === zoneId)
  return children.length ? 1 + Math.max(...children.map((child) => subtreeHeight(zonesById, child.id))) : 0
}

class WhiteboardZoneService {
  /**
   * Liste les zones du tableau que l'utilisateur peut lire.
   *
   * @param {number} boardId
   * @param {number} userId
   * @returns {Promise<Object[]>}
   * @throws {WhiteboardError} 404 si le tableau est inaccessible
   */
  async findAll(boardId, userId) {
    const context = await policy.buildContext(boardId, userId)
    return [...context.zonesById.values()]
      .filter((zone) => context.can(zone.id, 'read'))
      .sort((a, b) => a.zIndex - b.zIndex)
      .map((zone) => ({ ...zone.toJSON(), myActions: context.actionsFor(zone.id) }))
  }

  /**
   * Crée une zone (propriétaire ou enseignant du groupe). Une zone a une position, une taille et peut être imbriquée.
   *
   * @param {number} boardId
   * @param {number} userId
   * @param {{name: string, x: number, y: number, width: number, height: number, parentZoneId?: string|null, zIndex?: number}} data
   * @returns {Promise<Object>}
   * @throws {WhiteboardError} 404 / 403 / 400 (géométrie, parent d'un autre tableau, profondeur) / 409 (archivé)
   */
  async create(boardId, userId, data) {
    const context = await policy.buildContext(boardId, userId)
    policy.assertManager(context)
    this._assertWritable(context.board)
    this._assertGeometry(data, { required: true })

    const parentZoneId = data.parentZoneId ?? null
    if (parentZoneId) {
      this._assertParent(context.zonesById, parentZoneId)
      if (depthOf(context.zonesById, parentZoneId) + 1 > MAX_ZONE_DEPTH) {
        throw invalid(`Les zones ne peuvent pas être imbriquées sur plus de ${MAX_ZONE_DEPTH} niveaux.`)
      }
    }

    const zone = await WhiteboardZone.create({
      whiteboardId: context.board.id,
      parentZoneId,
      name: data.name,
      x: data.x,
      y: data.y,
      width: data.width,
      height: data.height,
      zIndex: data.zIndex ?? 0,
      createdBy: userId
    })
    realtime.refreshBoard(context.board.id, 'zones')
    return zone
  }

  /**
   * Modifie une zone (propriétaire ou enseignant du groupe). La zone par défaut ne peut qu'être renommée.
   *
   * @param {number} boardId
   * @param {string} zoneId
   * @param {number} userId
   * @param {Object} data - name, x, y, width, height, zIndex, parentZoneId, baseVersion (facultatif)
   * @returns {Promise<Object>}
   * @throws {WhiteboardError} 404 / 403 / 400 / 409 (version périmée, ou tableau archivé)
   */
  async update(boardId, zoneId, userId, data) {
    const context = await policy.buildContext(boardId, userId)
    policy.assertManager(context)
    this._assertWritable(context.board)
    const zone = this._requireZone(context, zoneId)

    if (data.baseVersion !== undefined && data.baseVersion !== zone.version) {
      throw new WhiteboardError(409, 'La zone a été modifiée entre-temps.', 'version_conflict')
    }

    const changes = {}
    if (data.name !== undefined) changes.name = data.name
    const touchesLayout =
      GEOMETRY_FIELDS.some((field) => data[field] !== undefined) || data.parentZoneId !== undefined
    if (zone.isDefault && touchesLayout) {
      throw invalid('La zone par défaut est illimitée : sa position, sa taille et son parent ne se modifient pas.')
    }
    if (!zone.isDefault) {
      this._assertGeometry(data, { required: false })
      for (const field of [...GEOMETRY_FIELDS, 'zIndex']) {
        if (data[field] !== undefined) changes[field] = data[field]
      }
      if (data.parentZoneId !== undefined) {
        this._assertReparent(context.zonesById, zone, data.parentZoneId)
        changes.parentZoneId = data.parentZoneId
      }
    }
    if (Object.keys(changes).length === 0) return zone

    await zone.update({ ...changes, version: zone.version + 1 })
    realtime.refreshBoard(context.board.id, 'zones')
    return zone
  }

  /**
   * Supprime une zone, ses zones filles et tout leur contenu (cascade en base). Propriétaire uniquement.
   *
   * @param {number} boardId
   * @param {string} zoneId
   * @param {number} userId
   * @throws {WhiteboardError} 400 si c'est la zone par défaut ; 404 / 403 / 409 (archivé)
   */
  async remove(boardId, zoneId, userId) {
    const context = await policy.buildContext(boardId, userId)
    policy.assertManager(context)
    this._assertWritable(context.board)
    const zone = this._requireZone(context, zoneId)
    if (zone.isDefault) throw invalid('La zone par défaut ne peut pas être supprimée.')
    await zone.destroy()
    realtime.refreshBoard(context.board.id, 'zones')
  }

  /**
   * @param {import('./WhiteboardPolicy.service').BoardContext} context
   * @param {string} zoneId
   * @returns {Object} la zone
   * @throws {WhiteboardError} 404 si la zone n'est pas dans ce tableau
   * @private
   */
  _requireZone(context, zoneId) {
    const zone = context.zonesById.get(zoneId)
    if (!zone) throw new WhiteboardError(404, 'Zone introuvable.', 'not_found')
    return zone
  }

  /**
   * @param {Object} board
   * @throws {WhiteboardError} 409 si le tableau est archivé
   * @private
   */
  _assertWritable(board) {
    if (board.archivedAt) {
      throw new WhiteboardError(409, 'Ce tableau est archivé : restaurez-le pour le modifier.', 'archived')
    }
  }

  /**
   * Position et taille : toutes obligatoires à la création, largeur et hauteur strictement positives.
   *
   * @param {Object} data
   * @param {{required: boolean}} options
   * @throws {WhiteboardError} 400
   * @private
   */
  _assertGeometry(data, { required }) {
    if (required) {
      const missing = GEOMETRY_FIELDS.filter((field) => data[field] === undefined)
      if (missing.length) throw invalid(`Position et taille requises (manquant : ${missing.join(', ')}).`)
    }
    const geometry = {}
    for (const field of [...GEOMETRY_FIELDS, 'zIndex']) {
      if (data[field] !== undefined) geometry[field] = data[field]
    }
    validateGeometry(geometry)
    for (const field of ['width', 'height']) {
      if (data[field] !== undefined && data[field] <= 0) throw invalid(`« ${field} » doit être strictement positif.`)
    }
  }

  /**
   * @param {Map<string, Object>} zonesById
   * @param {string} parentZoneId
   * @throws {WhiteboardError} 400 si le parent n'est pas une zone de ce tableau
   * @private
   */
  _assertParent(zonesById, parentZoneId) {
    if (!zonesById.has(parentZoneId)) throw invalid('La zone parente doit appartenir au même tableau.')
  }

  /**
   * Contrôle un changement de parent : pas de cycle, profondeur totale bornée.
   *
   * @param {Map<string, Object>} zonesById
   * @param {Object} zone - la zone déplacée
   * @param {string|null} newParentId
   * @throws {WhiteboardError} 400
   * @private
   */
  _assertReparent(zonesById, zone, newParentId) {
    if (newParentId === null) return
    this._assertParent(zonesById, newParentId)
    for (let ancestor = zonesById.get(newParentId); ancestor; ancestor = zonesById.get(ancestor.parentZoneId)) {
      if (ancestor.id === zone.id) throw invalid('Une zone ne peut pas être placée dans elle-même ou dans une de ses zones filles.')
    }
    const totalDepth = depthOf(zonesById, newParentId) + 1 + subtreeHeight(zonesById, zone.id)
    if (totalDepth > MAX_ZONE_DEPTH) {
      throw invalid(`Les zones ne peuvent pas être imbriquées sur plus de ${MAX_ZONE_DEPTH} niveaux.`)
    }
  }
}

module.exports = new WhiteboardZoneService()
module.exports.MAX_ZONE_DEPTH = MAX_ZONE_DEPTH
