const { body, param, query } = require('express-validator')

const OPERATION_KINDS = ['object.create', 'object.update', 'object.transform', 'object.delete']

// Les contrôles de forme sont ici ; les schémas de contenu par type d'objet sont dans
// helpers/whiteboard/objectTypes.js (le serveur ne fait pas confiance au client, même validé ici).
exports.boardId = [param('id').isInt({ min: 1 }).withMessage('Identifiant de tableau invalide.')]

exports.zoneParams = [
  param('id').isInt({ min: 1 }).withMessage('Identifiant de tableau invalide.'),
  param('zoneId').isUUID().withMessage('Identifiant de zone invalide.')
]

exports.list = [
  query('search').optional().isString().trim().isLength({ max: 150 }),
  query('subjectId').optional().isInt({ min: 1 }).withMessage('subjectId doit être un entier positif.'),
  query('archived').optional().isIn(['true', 'false']).withMessage('archived doit valoir true ou false.'),
  query('classGroupId').optional().isInt({ min: 1 }).withMessage('classGroupId doit être un entier positif.')
]

exports.create = [
  body('title')
    .isString()
    .withMessage('Le titre est requis.')
    .trim()
    .isLength({ min: 1, max: 150 })
    .withMessage('Le titre doit contenir entre 1 et 150 caractères.'),
  body('description').optional({ nullable: true }).isString().isLength({ max: 2000 }),
  body('subjectId').optional({ nullable: true }).isInt({ min: 1 }).withMessage('subjectId doit être un entier positif.'),
  body('settings').optional().isObject().withMessage('Les réglages doivent être un objet.'),
  body('classGroupId').optional({ nullable: true }).isInt({ min: 1 }).withMessage('classGroupId doit être un entier positif.')
]

exports.update = [
  body('title').optional().isString().trim().isLength({ min: 1, max: 150 }),
  body('description').optional({ nullable: true }).isString().isLength({ max: 2000 }),
  body('subjectId').optional({ nullable: true }).isInt({ min: 1 }).withMessage('subjectId doit être un entier positif.'),
  body('settings').optional().isObject().withMessage('Les réglages doivent être un objet.'),
  body('visible').optional().isBoolean({ strict: true }).withMessage('visible doit valoir true ou false.')
]

exports.zoneCreate = [
  body('name').isString().trim().isLength({ min: 1, max: 100 }).withMessage('Le nom doit contenir entre 1 et 100 caractères.'),
  body('x').isFloat().withMessage('x est requis.'),
  body('y').isFloat().withMessage('y est requis.'),
  body('width').isFloat({ gt: 0 }).withMessage('width doit être strictement positif.'),
  body('height').isFloat({ gt: 0 }).withMessage('height doit être strictement positif.'),
  body('parentZoneId').optional({ nullable: true }).isUUID().withMessage('parentZoneId invalide.'),
  body('zIndex').optional().isInt()
]

exports.zoneUpdate = [
  body('name').optional().isString().trim().isLength({ min: 1, max: 100 }),
  body('x').optional().isFloat(),
  body('y').optional().isFloat(),
  body('width').optional().isFloat({ gt: 0 }),
  body('height').optional().isFloat({ gt: 0 }),
  body('parentZoneId').optional({ nullable: true }).isUUID().withMessage('parentZoneId invalide.'),
  body('zIndex').optional().isInt(),
  body('baseVersion').optional().isInt({ min: 1 })
]

exports.permissionParams = [
  ...exports.zoneParams,
  param('permissionId').isInt({ min: 1 }).withMessage('Identifiant de droit invalide.')
]

exports.permissionGrant = [
  body('subjectType').isIn(['user', 'classGroup']).withMessage('subjectType doit être : user, classGroup.'),
  body('subjectId').isInt({ min: 1 }).withMessage('subjectId doit être un entier positif.'),
  body('actions').isArray({ min: 1, max: 10 }).withMessage('actions doit être une liste non vide.'),
  body('actions.*').isString().withMessage('Chaque action doit être une chaîne.')
]

exports.objectList = [
  query('zoneId').optional().isUUID().withMessage('zoneId invalide.'),
  query('limit').optional().isInt({ min: 1, max: 5000 }).withMessage('limit doit être compris entre 1 et 5000.'),
  query('offset').optional().isInt({ min: 0 }).withMessage('offset doit être un entier positif ou nul.')
]

exports.operations = [
  body('operations').isArray({ min: 1, max: 200 }).withMessage('Entre 1 et 200 opérations sont attendues.'),
  body('operations.*.operationId').isUUID().withMessage('operationId doit être un UUID.'),
  body('operations.*.kind')
    .isIn(OPERATION_KINDS)
    .withMessage(`kind doit être : ${OPERATION_KINDS.join(', ')}.`),
  body('operations.*.objectId').isUUID().withMessage('objectId doit être un UUID.'),
  body('operations.*.zoneId').optional().isUUID().withMessage('zoneId doit être un UUID.'),
  body('operations.*.parentObjectId').optional({ nullable: true }).isUUID().withMessage('parentObjectId doit être un UUID.'),
  body('operations.*.type').optional().isString().isLength({ max: 30 }),
  body('operations.*.baseVersion').optional({ nullable: true }).isInt({ min: 1 }).withMessage('baseVersion invalide.')
]
