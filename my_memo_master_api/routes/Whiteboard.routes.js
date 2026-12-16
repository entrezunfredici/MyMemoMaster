const express = require('express')
const whiteboard = require('../controllers/Whiteboard.controller')
const whiteboardZone = require('../controllers/WhiteboardZone.controller')
const whiteboardObject = require('../controllers/WhiteboardObject.controller')
const whiteboardPermission = require('../controllers/WhiteboardPermission.controller')
const authMiddleware = require('../middlewares/Auth.middleware')
const validate = require('../middlewares/validate.middleware')
const v = require('../validators/Whiteboard.validators')

const router = express.Router()

/**
 * @swagger
 * /whiteboards:
 *   get:
 *     summary: Lister les tableaux personnels et partagés, ou ceux d'un groupe classe
 *     description: >
 *       Sans classGroupId, les tableaux personnels de l'utilisateur et ceux partagés avec lui par une règle de zone.
 *       Avec classGroupId, les tableaux du groupe (tous pour un enseignant du groupe, les visibles pour un élève).
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: query, name: classGroupId, schema: { type: integer }, description: Tableaux de ce groupe classe }
 *       - { in: query, name: search, schema: { type: string }, description: Filtre sur le titre }
 *       - { in: query, name: subjectId, schema: { type: integer } }
 *       - { in: query, name: archived, schema: { type: boolean }, description: true pour la corbeille d'archives }
 *     responses:
 *       200: { description: Liste récupérée avec succès. }
 *       401: { description: Non authentifié. }
 *       403: { description: Non membre du groupe classe demandé. }
 *       500: { description: Erreur serveur. }
 */
router.get('/', authMiddleware, v.list, validate, whiteboard.findAll)

/**
 * @swagger
 * /whiteboards:
 *   post:
 *     summary: Créer un tableau (sa zone par défaut est créée avec lui)
 *     tags: [Whiteboard]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [title]
 *             properties:
 *               title: { type: string, maxLength: 150 }
 *               description: { type: string }
 *               subjectId: { type: integer }
 *               settings: { type: object, description: "background (white|dark|grid|dots), grid, snapToGrid" }
 *               classGroupId: { type: integer, description: "Groupe classe du tableau (enseignant du groupe) ; le tableau naît masqué aux élèves" }
 *     responses:
 *       201: { description: Tableau créé avec succès. }
 *       400: { description: Données invalides. }
 *       401: { description: Non authentifié. }
 *       403: { description: Non enseignant du groupe classe. }
 */
router.post('/', authMiddleware, v.create, validate, whiteboard.create)

/**
 * @swagger
 * /whiteboards/{id}:
 *   get:
 *     summary: Récupérer un tableau et ses zones lisibles
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       200: { description: Tableau récupéré avec succès. }
 *       404: { description: Tableau introuvable ou inaccessible. }
 */
router.get('/:id', authMiddleware, v.boardId, validate, whiteboard.findOne)

/**
 * @swagger
 * /whiteboards/{id}:
 *   patch:
 *     summary: Modifier les métadonnées d'un tableau (propriétaire ou enseignant du groupe)
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               title: { type: string }
 *               description: { type: string, nullable: true }
 *               subjectId: { type: integer, nullable: true }
 *               settings: { type: object }
 *               visible: { type: boolean, description: "Tableau de groupe classe : visible (true) ou masqué (false) pour les élèves" }
 *     responses:
 *       200: { description: Tableau mis à jour avec succès. }
 *       400: { description: Données invalides. }
 *       403: { description: Réservé au propriétaire et aux enseignants du groupe. }
 *       404: { description: Tableau introuvable. }
 */
router.patch('/:id', authMiddleware, v.boardId, v.update, validate, whiteboard.update)

/**
 * @swagger
 * /whiteboards/{id}:
 *   delete:
 *     summary: Supprimer définitivement un tableau déjà archivé (propriétaire ou enseignant du groupe)
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       200: { description: Tableau supprimé avec succès. }
 *       400: { description: Le tableau n'est pas archivé. }
 *       403: { description: Réservé au propriétaire et aux enseignants du groupe. }
 *       404: { description: Tableau introuvable. }
 */
router.delete('/:id', authMiddleware, v.boardId, validate, whiteboard.delete)

/**
 * @swagger
 * /whiteboards/{id}/archive:
 *   post:
 *     summary: Archiver un tableau (réversible, propriétaire)
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       200: { description: Tableau archivé avec succès. }
 *       403: { description: Réservé au propriétaire et aux enseignants du groupe. }
 *       404: { description: Tableau introuvable. }
 */
router.post('/:id/archive', authMiddleware, v.boardId, validate, whiteboard.archive)

/**
 * @swagger
 * /whiteboards/{id}/restore:
 *   post:
 *     summary: Restaurer un tableau archivé (propriétaire ou enseignant du groupe)
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       200: { description: Tableau restauré avec succès. }
 *       403: { description: Réservé au propriétaire et aux enseignants du groupe. }
 *       404: { description: Tableau introuvable. }
 */
router.post('/:id/restore', authMiddleware, v.boardId, validate, whiteboard.restore)

/**
 * @swagger
 * /whiteboards/{id}/duplicate:
 *   post:
 *     summary: Dupliquer un tableau (zones et objets copiés, partages non copiés)
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       201: { description: Tableau dupliqué avec succès. }
 *       403: { description: Réservé au propriétaire et aux enseignants du groupe. }
 *       404: { description: Tableau introuvable. }
 */
router.post('/:id/duplicate', authMiddleware, v.boardId, validate, whiteboard.duplicate)

/**
 * @swagger
 * /whiteboards/{id}/zones:
 *   get:
 *     summary: Lister les zones lisibles d'un tableau
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     responses:
 *       200: { description: Zones récupérées avec succès. }
 *       404: { description: Tableau introuvable. }
 */
router.get('/:id/zones', authMiddleware, v.boardId, validate, whiteboardZone.findAll)

/**
 * @swagger
 * /whiteboards/{id}/zones:
 *   post:
 *     summary: Créer une zone, éventuellement imbriquée (propriétaire ou enseignant du groupe)
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, x, y, width, height]
 *             properties:
 *               name: { type: string, maxLength: 100 }
 *               x: { type: number }
 *               y: { type: number }
 *               width: { type: number, exclusiveMinimum: 0 }
 *               height: { type: number, exclusiveMinimum: 0 }
 *               parentZoneId: { type: string, format: uuid, nullable: true }
 *               zIndex: { type: integer }
 *     responses:
 *       201: { description: Zone créée avec succès. }
 *       400: { description: Données invalides (géométrie, parent, profondeur). }
 *       403: { description: Réservé au propriétaire et aux enseignants du groupe. }
 *       409: { description: Tableau archivé. }
 */
router.post('/:id/zones', authMiddleware, v.boardId, v.zoneCreate, validate, whiteboardZone.create)

/**
 * @swagger
 * /whiteboards/{id}/zones/{zoneId}:
 *   patch:
 *     summary: Modifier une zone (propriétaire ; la zone par défaut ne peut qu'être renommée)
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *       - { in: path, name: zoneId, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               name: { type: string }
 *               x: { type: number }
 *               y: { type: number }
 *               width: { type: number }
 *               height: { type: number }
 *               zIndex: { type: integer }
 *               parentZoneId: { type: string, format: uuid, nullable: true }
 *               baseVersion: { type: integer, description: Version attendue (409 si périmée) }
 *     responses:
 *       200: { description: Zone mise à jour avec succès. }
 *       400: { description: Données invalides (cycle, profondeur, zone par défaut). }
 *       403: { description: Réservé au propriétaire et aux enseignants du groupe. }
 *       404: { description: Zone introuvable. }
 *       409: { description: Version périmée ou tableau archivé. }
 */
router.patch('/:id/zones/:zoneId', authMiddleware, v.zoneParams, v.zoneUpdate, validate, whiteboardZone.update)

/**
 * @swagger
 * /whiteboards/{id}/zones/{zoneId}:
 *   delete:
 *     summary: Supprimer une zone, ses zones filles et leur contenu (propriétaire ou enseignant du groupe)
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *       - { in: path, name: zoneId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Zone supprimée avec succès. }
 *       400: { description: La zone par défaut ne peut pas être supprimée. }
 *       403: { description: Réservé au propriétaire et aux enseignants du groupe. }
 *       404: { description: Zone introuvable. }
 */
router.delete('/:id/zones/:zoneId', authMiddleware, v.zoneParams, validate, whiteboardZone.delete)

/**
 * @swagger
 * /whiteboards/{id}/zones/{zoneId}/permissions:
 *   get:
 *     summary: Lister les droits accordés sur une zone (propriétaire ou enseignant du groupe)
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *       - { in: path, name: zoneId, required: true, schema: { type: string, format: uuid } }
 *     responses:
 *       200: { description: Droits récupérés avec succès. }
 *       403: { description: Réservé au propriétaire et aux enseignants du groupe. }
 *       404: { description: Tableau ou zone introuvable. }
 */
router.get('/:id/zones/:zoneId/permissions', authMiddleware, v.zoneParams, validate, whiteboardPermission.findAll)

/**
 * @swagger
 * /whiteboards/{id}/zones/{zoneId}/permissions:
 *   put:
 *     summary: Accorder ou remplacer les droits d'un utilisateur ou d'une classe sur une zone (propriétaire ou enseignant du groupe)
 *     description: Une règle par (zone, sujet). Les zones filles héritent de la règle tant qu'elles n'ont pas la leur. L'action read est obligatoire.
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *       - { in: path, name: zoneId, required: true, schema: { type: string, format: uuid } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [subjectType, subjectId, actions]
 *             properties:
 *               subjectType: { type: string, enum: [user, classGroup] }
 *               subjectId: { type: integer }
 *               actions:
 *                 type: array
 *                 items: { type: string, enum: [read, create, edit_content, transform, delete] }
 *     responses:
 *       200: { description: Règle existante remplacée. }
 *       201: { description: Règle créée. }
 *       400: { description: Actions ou sujet invalides. }
 *       403: { description: Réservé au propriétaire et aux enseignants du groupe. }
 *       404: { description: Tableau, zone ou sujet introuvable. }
 *       409: { description: Tableau archivé. }
 */
router.put('/:id/zones/:zoneId/permissions', authMiddleware, v.zoneParams, v.permissionGrant, validate, whiteboardPermission.grant)

/**
 * @swagger
 * /whiteboards/{id}/zones/{zoneId}/permissions/{permissionId}:
 *   delete:
 *     summary: Retirer un droit accordé sur une zone (propriétaire ou enseignant du groupe)
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *       - { in: path, name: zoneId, required: true, schema: { type: string, format: uuid } }
 *       - { in: path, name: permissionId, required: true, schema: { type: integer } }
 *     responses:
 *       200: { description: Droit retiré avec succès. }
 *       403: { description: Réservé au propriétaire et aux enseignants du groupe. }
 *       404: { description: Droit introuvable. }
 *       409: { description: Tableau archivé. }
 */
router.delete(
  '/:id/zones/:zoneId/permissions/:permissionId',
  authMiddleware,
  v.permissionParams,
  validate,
  whiteboardPermission.revoke
)

/**
 * @swagger
 * /whiteboards/{id}/objects:
 *   get:
 *     summary: Lister les objets des zones lisibles (traits, textes, cartes mentales…)
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *       - { in: query, name: zoneId, schema: { type: string, format: uuid } }
 *       - { in: query, name: limit, description: "Pagination facultative (1 à 5000) ; sans limit, tout est renvoyé.", schema: { type: integer } }
 *       - { in: query, name: offset, schema: { type: integer } }
 *     responses:
 *       200: { description: "Objets récupérés avec succès (clé pagination avec limit, offset et total si limit est fourni)." }
 *       404: { description: Tableau introuvable. }
 */
router.get('/:id/objects', authMiddleware, v.boardId, v.objectList, validate, whiteboardObject.findAll)

/**
 * @swagger
 * /whiteboards/{id}/operations:
 *   post:
 *     summary: Appliquer un lot d'opérations sur les objets (200 au plus)
 *     description: >
 *       Chaque opération a son propre résultat (`applied` ou `rejected` avec un code machine : forbidden,
 *       version_conflict, not_found, zone_not_found, parent_not_found, conflict, invalid). Une création rejouée
 *       avec le même objectId est un succès (`duplicate: true`). L'auteur est l'utilisateur authentifié.
 *     tags: [Whiteboard]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: integer } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [operations]
 *             properties:
 *               operations:
 *                 type: array
 *                 items:
 *                   type: object
 *                   required: [operationId, kind, objectId]
 *                   properties:
 *                     operationId: { type: string, format: uuid }
 *                     kind: { type: string, enum: [object.create, object.update, object.transform, object.delete] }
 *                     objectId: { type: string, format: uuid, description: Généré par le client à la création }
 *                     zoneId: { type: string, format: uuid, description: Création uniquement }
 *                     parentObjectId: { type: string, format: uuid, nullable: true, description: Création uniquement }
 *                     type: { type: string, enum: [stroke, shape, text, sticky, mindmap], description: Création uniquement }
 *                     geometry: { type: object, description: "Création : x, y, width, height, rotation, zIndex" }
 *                     style: { type: object, description: "Création : color, fillColor, width, opacity, fontSize" }
 *                     payload: { type: object, description: Création, selon le type }
 *                     baseVersion: { type: integer, description: Obligatoire pour update et transform }
 *                     changes: { type: object, description: "update : payload, style ; transform : x, y, width, height, rotation, zIndex" }
 *     responses:
 *       200: { description: Opérations traitées (voir le statut de chacune). }
 *       400: { description: Lot invalide. }
 *       404: { description: Tableau introuvable. }
 *       409: { description: Tableau archivé. }
 */
router.post('/:id/operations', authMiddleware, v.boardId, v.operations, validate, whiteboardObject.applyOperations)

module.exports = (app) => {
  /**
   * @swagger
   * tags:
   *   name: Whiteboard
   *   description: Whiteboards pédagogiques (tableaux, zones et objets)
   */
  app.use('/whiteboards', router)
}
