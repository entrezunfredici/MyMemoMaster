const crypto = require('crypto')
const { Op } = require('sequelize')
const {
  instance,
  Whiteboard,
  WhiteboardZone,
  WhiteboardObject,
  WhiteboardZonePermission,
  Subject,
  ClassGroupUsers
} = require('../models/index')
const policy = require('./WhiteboardPolicy.service')
const realtime = require('./WhiteboardRealtime.service')
const WhiteboardError = require('../helpers/whiteboard/WhiteboardError')

const MAX_LIST = 200
const DEFAULT_ZONE_NAME = 'Zone principale'
const BACKGROUNDS = ['white', 'dark', 'grid', 'dots']

// Réglages d'affichage acceptés (liste blanche) : tout autre champ est refusé plutôt qu'ignoré en silence.
const SETTINGS_RULES = {
  background: (value) => BACKGROUNDS.includes(value),
  grid: (value) => typeof value === 'boolean',
  snapToGrid: (value) => typeof value === 'boolean'
}

/**
 * Vérifie et normalise les réglages d'un tableau.
 *
 * @param {unknown} settings
 * @returns {Record<string, unknown>}
 * @throws {WhiteboardError} 400 si un réglage est inconnu ou invalide
 */
function sanitizeSettings(settings) {
  if (settings === null || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new WhiteboardError(400, 'Les réglages doivent être un objet.', 'invalid')
  }
  const clean = {}
  for (const [key, value] of Object.entries(settings)) {
    if (!SETTINGS_RULES[key] || !SETTINGS_RULES[key](value)) {
      throw new WhiteboardError(400, `Réglage invalide : « ${key} ».`, 'invalid')
    }
    clean[key] = value
  }
  return clean
}

/**
 * Forme publique d'un tableau, avec les droits de l'utilisateur qui le demande.
 *
 * @param {Object} board - instance Sequelize
 * @param {{isOwner: boolean, canManage: boolean}} rights
 * @returns {Object}
 */
function present(board, { isOwner, canManage }) {
  return { ...board.toJSON(), isOwner, canManage }
}

class WhiteboardService {
  /**
   * Liste des tableaux.
   *
   * Sans `classGroupId` : les tableaux personnels de l'utilisateur, plus ceux où une règle de zone (directe ou
   * via un de ses groupes classe) lui donne la lecture. Avec `classGroupId` : les tableaux de ce groupe, tous pour
   * un enseignant du groupe, seulement les visibles pour un élève.
   *
   * @param {number} userId
   * @param {{search?: string, subjectId?: number, archived?: boolean, classGroupId?: number}} [filters]
   * @returns {Promise<Object[]>} tableaux, du plus récemment modifié au plus ancien (200 au plus)
   * @throws {WhiteboardError} 403 si l'utilisateur n'est pas membre du groupe demandé
   */
  async findAll(userId, { search, subjectId, archived = false, classGroupId } = {}) {
    const conditions = [archived ? { archivedAt: { [Op.ne]: null } } : { archivedAt: null }]
    let groupRole = null
    if (classGroupId) {
      groupRole = await policy.groupRole(classGroupId, userId)
      if (!groupRole) throw new WhiteboardError(403, "Vous n'êtes pas membre de ce groupe classe.", 'forbidden')
      conditions.push({ classGroupId })
      if (groupRole !== 'teacher') conditions.push({ visibleAt: { [Op.ne]: null } })
    } else {
      // CHOIX: un tableau de classe partagé par une règle reste listé ici, sauf s'il est masqué
      // RAISON: la règle vise une personne précise (élève d'un autre groupe, collègue) qui n'a pas d'autre accès
      const sharedIds = await this._sharedBoardIds(userId)
      conditions.push({
        [Op.or]: [
          { ownerId: userId, classGroupId: null },
          ...(sharedIds.length
            ? [{ id: { [Op.in]: sharedIds }, [Op.or]: [{ classGroupId: null }, { visibleAt: { [Op.ne]: null } }] }]
            : [])
        ]
      })
    }
    if (search) conditions.push({ title: { [Op.like]: `%${search}%` } })
    if (subjectId) conditions.push({ subjectId })

    const boards = await Whiteboard.findAll({
      where: { [Op.and]: conditions },
      order: [['updatedAt', 'DESC']],
      limit: MAX_LIST
    })
    return boards.map((board) => {
      const isOwner = board.ownerId === userId
      return present(board, { isOwner, canManage: isOwner || groupRole === 'teacher' })
    })
  }

  /**
   * Identifiants des tableaux où l'utilisateur a au moins une règle de lecture sur une zone.
   *
   * @param {number} userId
   * @returns {Promise<number[]>}
   * @private
   */
  async _sharedBoardIds(userId) {
    const memberships = await ClassGroupUsers.findAll({ where: { userId }, attributes: ['classGroupId'] })
    const subjects = [{ subjectType: 'user', subjectId: userId }]
    if (memberships.length) {
      subjects.push({ subjectType: 'classGroup', subjectId: { [Op.in]: memberships.map((m) => m.classGroupId) } })
    }
    const rows = await WhiteboardZonePermission.findAll({ where: { [Op.or]: subjects } })
    const readable = rows.filter((row) => (row.actions || []).includes('read'))
    if (!readable.length) return []
    const zones = await WhiteboardZone.findAll({
      where: { id: { [Op.in]: readable.map((row) => row.zoneId) } },
      attributes: ['whiteboardId']
    })
    return [...new Set(zones.map((zone) => zone.whiteboardId))]
  }

  /**
   * Récupère un tableau avec ses zones lisibles par l'utilisateur.
   *
   * @param {number} id
   * @param {number} userId
   * @returns {Promise<Object>}
   * @throws {WhiteboardError} 404 si introuvable ou inaccessible
   */
  async findOne(id, userId) {
    const context = await policy.buildContext(id, userId)
    const zones = [...context.zonesById.values()]
      .filter((zone) => context.can(zone.id, 'read'))
      .sort((a, b) => a.zIndex - b.zIndex)
    return {
      ...present(context.board, context),
      zones: zones.map((zone) => ({ ...zone.toJSON(), myActions: context.actionsFor(zone.id) }))
    }
  }

  /**
   * Crée un tableau et sa zone par défaut (illimitée), dans une même transaction. Avec `classGroupId`, le tableau
   * appartient au groupe et naît masqué aux élèves.
   *
   * @param {number} userId
   * @param {{title: string, description?: string, subjectId?: number, settings?: Object, classGroupId?: number}} data
   * @returns {Promise<Object>} le tableau créé avec sa zone par défaut
   * @throws {WhiteboardError} 400 si la matière n'existe pas ou les réglages sont invalides ;
   *   403 si l'utilisateur n'est pas enseignant du groupe
   */
  async create(userId, data) {
    const settings = data.settings === undefined ? {} : sanitizeSettings(data.settings)
    await this._assertSubjectExists(data.subjectId)
    const classGroupId = data.classGroupId ?? null
    if (classGroupId && (await policy.groupRole(classGroupId, userId)) !== 'teacher') {
      throw new WhiteboardError(403, 'Seuls les enseignants du groupe peuvent y créer un tableau.', 'forbidden')
    }

    return instance.transaction(async (transaction) => {
      const board = await Whiteboard.create(
        {
          ownerId: userId,
          title: data.title,
          description: data.description ?? null,
          subjectId: data.subjectId ?? null,
          // CHOIX: un tableau de classe naît masqué (visibleAt nul) plutôt que visible
          // RAISON: l'enseignant le prépare avant le cours, puis le montre (décision du 2026-12-16)
          classGroupId,
          visibleAt: null,
          settings
        },
        { transaction }
      )
      // CHOIX: la zone par défaut est créée avec le tableau, jamais à la demande
      // RAISON: tout objet appartient à une zone (décision utilisateur) — un tableau sans zone n'a pas de sens
      const created = await WhiteboardZone.create(
        { whiteboardId: board.id, name: DEFAULT_ZONE_NAME, isDefault: true, createdBy: userId },
        { transaction }
      )
      // Relecture : après un create, Sequelize n'expose pas les colonnes nulles non renseignées (x, width…)
      const zone = await WhiteboardZone.findByPk(created.id, { transaction })
      await board.reload({ transaction })
      return { ...present(board, { isOwner: true, canManage: true }), zones: [zone] }
    })
  }

  /**
   * Met à jour les métadonnées d'un tableau (propriétaire ou enseignant du groupe). `visible` montre ou masque
   * un tableau de classe à ses élèves.
   *
   * @param {number} id
   * @param {number} userId
   * @param {{title?: string, description?: string|null, subjectId?: number|null, settings?: Object, visible?: boolean}} data
   * @returns {Promise<Object>}
   * @throws {WhiteboardError} 404 / 403 / 400 (dont `visible` sur un tableau personnel)
   */
  async update(id, userId, data) {
    const context = await policy.buildContext(id, userId)
    policy.assertManager(context)
    const changes = {}
    if (data.title !== undefined) changes.title = data.title
    if (data.description !== undefined) changes.description = data.description
    if (data.subjectId !== undefined) {
      await this._assertSubjectExists(data.subjectId)
      changes.subjectId = data.subjectId
    }
    if (data.settings !== undefined) {
      changes.settings = { ...context.board.settings, ...sanitizeSettings(data.settings) }
    }
    if (data.visible !== undefined) {
      if (!context.board.classGroupId) {
        throw new WhiteboardError(400, "Seul un tableau de groupe classe peut être masqué ou rendu visible.", 'invalid')
      }
      if (!data.visible) changes.visibleAt = null
      else if (!context.board.visibleAt) changes.visibleAt = new Date()
    }
    await context.board.update(changes)
    // Titre, masquage aux élèves : les participants connectés reprennent l'état du tableau
    realtime.refreshBoard(context.board.id, 'board')
    return present(context.board, context)
  }

  /**
   * Archive un tableau (réversible). Un tableau archivé n'accepte plus de modification de son contenu.
   *
   * @param {number} id
   * @param {number} userId
   * @returns {Promise<Object>}
   */
  async archive(id, userId) {
    const context = await policy.buildContext(id, userId)
    policy.assertManager(context)
    if (!context.board.archivedAt) {
      await context.board.update({ archivedAt: new Date() })
      realtime.refreshBoard(context.board.id, 'board')
    }
    return present(context.board, context)
  }

  /**
   * Restaure un tableau archivé.
   *
   * @param {number} id
   * @param {number} userId
   * @returns {Promise<Object>}
   */
  async restore(id, userId) {
    const context = await policy.buildContext(id, userId)
    policy.assertManager(context)
    if (context.board.archivedAt) {
      await context.board.update({ archivedAt: null })
      realtime.refreshBoard(context.board.id, 'board')
    }
    return present(context.board, context)
  }

  /**
   * Supprime définitivement un tableau (zones, objets et règles en cascade).
   *
   * @param {number} id
   * @param {number} userId
   * @throws {WhiteboardError} 400 si le tableau n'est pas archivé ; 403 / 404
   */
  async remove(id, userId) {
    const context = await policy.buildContext(id, userId)
    policy.assertManager(context)
    // CHOIX: suppression définitive uniquement depuis l'archive
    // RAISON: l'archivage est le filet de sécurité contre la perte d'un cours (CDC §3.1) ; supprimer exige un second geste
    if (!context.board.archivedAt) {
      throw new WhiteboardError(400, 'Archivez le tableau avant de le supprimer définitivement.', 'not_archived')
    }
    await context.board.destroy()
    realtime.closeBoard(id)
  }

  /**
   * Duplique un tableau : zones et objets reçoivent de nouveaux identifiants. Les règles de partage ne sont pas
   * copiées (CDC §3.3), l'auteur des copies est l'utilisateur qui duplique. La copie d'un tableau de classe
   * reste dans le groupe, masquée.
   *
   * @param {number} id
   * @param {number} userId
   * @returns {Promise<Object>} le nouveau tableau
   * @throws {WhiteboardError} 404 / 403
   */
  async duplicate(id, userId) {
    const context = await policy.buildContext(id, userId)
    policy.assertManager(context)
    const source = context.board

    return instance.transaction(async (transaction) => {
      const copy = await Whiteboard.create(
        {
          ownerId: userId,
          title: `Copie de ${source.title}`.slice(0, 150),
          description: source.description,
          subjectId: source.subjectId,
          classGroupId: source.classGroupId,
          visibleAt: null,
          settings: source.settings
        },
        { transaction }
      )

      const zoneIds = new Map([...context.zonesById.keys()].map((oldId) => [oldId, crypto.randomUUID()]))
      // Les parents doivent exister avant leurs enfants (clé étrangère) : on insère niveau par niveau.
      const zones = [...context.zonesById.values()]
      const byDepth = new Map()
      for (const zone of zones) {
        let depth = 0
        for (let z = zone; z.parentZoneId; z = context.zonesById.get(z.parentZoneId)) depth += 1
        byDepth.set(depth, [...(byDepth.get(depth) || []), zone])
      }
      for (const depth of [...byDepth.keys()].sort((a, b) => a - b)) {
        await WhiteboardZone.bulkCreate(
          byDepth.get(depth).map((zone) => ({
            id: zoneIds.get(zone.id),
            whiteboardId: copy.id,
            parentZoneId: zone.parentZoneId ? zoneIds.get(zone.parentZoneId) : null,
            name: zone.name,
            isDefault: zone.isDefault,
            x: zone.x,
            y: zone.y,
            width: zone.width,
            height: zone.height,
            zIndex: zone.zIndex,
            settings: zone.settings,
            createdBy: userId
          })),
          { transaction }
        )
      }

      const objects = await WhiteboardObject.findAll({ where: { whiteboardId: source.id } })
      const objectIds = new Map(objects.map((object) => [object.id, crypto.randomUUID()]))
      const toRow = (object) => ({
        id: objectIds.get(object.id),
        whiteboardId: copy.id,
        zoneId: zoneIds.get(object.zoneId),
        parentObjectId: object.parentObjectId ? objectIds.get(object.parentObjectId) : null,
        type: object.type,
        schemaVersion: object.schemaVersion,
        x: object.x,
        y: object.y,
        width: object.width,
        height: object.height,
        rotation: object.rotation,
        zIndex: object.zIndex,
        style: object.style,
        payload: object.payload,
        createdBy: userId
      })
      // Un seul niveau d'imbrication d'objets : les conteneurs d'abord, puis leurs enfants.
      await WhiteboardObject.bulkCreate(objects.filter((o) => !o.parentObjectId).map(toRow), { transaction })
      await WhiteboardObject.bulkCreate(objects.filter((o) => o.parentObjectId).map(toRow), { transaction })

      return present(copy, { isOwner: true, canManage: true })
    })
  }

  /**
   * @param {number|null|undefined} subjectId
   * @throws {WhiteboardError} 400 si la matière est renseignée mais inexistante
   * @private
   */
  async _assertSubjectExists(subjectId) {
    if (subjectId === undefined || subjectId === null) return
    if (!(await Subject.findByPk(subjectId))) {
      throw new WhiteboardError(400, 'Matière introuvable.', 'invalid')
    }
  }
}

module.exports = new WhiteboardService()
module.exports.sanitizeSettings = sanitizeSettings
