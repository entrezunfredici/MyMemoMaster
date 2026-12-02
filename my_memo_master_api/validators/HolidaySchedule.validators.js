const { body, param } = require('express-validator')

const idParam = param('id').isInt({ min: 1 }).withMessage('L\'identifiant du planning est invalide.')

const isoDate = (field) =>
  body(field)
    .matches(/^\d{4}-\d{2}-\d{2}$/)
    .withMessage('La date doit être au format AAAA-MM-JJ.')
    .bail()
    .custom((value) => new Date(value).toISOString().slice(0, 10) === value)
    .withMessage("La date n'existe pas.")

const scheduleBody = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Le nom du planning est requis.')
    .isLength({ max: 100 })
    .withMessage('Le nom du planning ne peut pas dépasser 100 caractères.'),
  body('periods').isArray({ max: 50 }).withMessage('Les périodes doivent être une liste de 50 éléments au maximum.'),
  body('periods.*.label')
    .trim()
    .notEmpty()
    .withMessage('Le nom de la période est requis.')
    .isLength({ max: 100 })
    .withMessage('Le nom de la période ne peut pas dépasser 100 caractères.'),
  isoDate('periods.*.startDate'),
  isoDate('periods.*.endDate'),
  body('periods')
    .custom((periods) => periods.every((p) => p.startDate <= p.endDate))
    .withMessage('La fin de chaque période doit être postérieure ou égale à son début.')
]

exports.create = scheduleBody
exports.update = [idParam, ...scheduleBody]
exports.byId = [idParam]
