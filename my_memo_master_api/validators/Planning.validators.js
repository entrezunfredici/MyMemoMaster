const { body, query } = require('express-validator')
const { isValidZone } = require('../helpers/badges/zone')

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/
const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

// Un paramètre répété (`?time[]=…&time[]=…`) arrive sous forme de tableau : il est refusé avant d'atteindre le service,
// qui lit `time` comme une chaîne (alerte CodeQL js/type-confusion-through-parameter-tampering).
const isSingleValue = (value) => typeof value === 'string'

exports.getProposals = [
  query('date').optional().custom(isSingleValue).withMessage('La date doit être une valeur unique.').bail().matches(/^\d{4}-\d{2}-\d{2}$/).bail().isISO8601({ strict: true }).withMessage('La date doit être au format AAAA-MM-JJ.'),
  query('time').optional().custom(isSingleValue).withMessage("L'heure doit être une valeur unique.").bail().matches(TIME_REGEX).withMessage("L'heure doit être au format HH:MM."),
  query('timeZone').optional().custom(isSingleValue).withMessage('Le fuseau horaire doit être une valeur unique.').bail().custom(isValidZone).withMessage('Le fuseau horaire est invalide (exemple : Europe/Paris).')
]

exports.savePreferences = [
  body('days').isArray({ min: 1, max: 7 }).withMessage('Choisissez au moins un jour.'),
  body('days.*').isInt({ min: 1, max: 7 }).withMessage('Jour invalide.').toInt(),
  body('startTime').matches(TIME_REGEX).withMessage("L'heure de début doit être au format HH:MM."),
  body('endTime').matches(TIME_REGEX).withMessage("L'heure de fin doit être au format HH:MM."),
  body('sessionMinutes').isInt({ min: 10, max: 180 }).withMessage('La durée doit être comprise entre 10 et 180 minutes.').toInt(),
  body('maxPerDay').isInt({ min: 1, max: 4 }).withMessage('Le maximum par jour doit être compris entre 1 et 4.').toInt(),
  body('endTime').custom((endTime, { req }) => {
    const { startTime, sessionMinutes } = req.body
    if (!TIME_REGEX.test(startTime) || !TIME_REGEX.test(endTime)) return true
    if (toMinutes(endTime) - toMinutes(startTime) < Number(sessionMinutes)) {
      throw new Error('La plage horaire doit contenir au moins une séance.')
    }
    return true
  })
]

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,64}$/

exports.confirm = [
  body('planId').isString().withMessage('Aperçu invalide : recalculez votre plan de révision.').bail().isLength({ min: 10, max: 9000 }).withMessage('Aperçu invalide : recalculez votre plan de révision.'),
  body('selectedProposalIds').isArray({ min: 1, max: 50 }).withMessage('Choisissez au moins une séance.'),
  body('selectedProposalIds.*').isString().isLength({ min: 1, max: 16 }).withMessage('Identifiant de proposition invalide.'),
  body('idempotencyKey').isString().matches(IDEMPOTENCY_KEY).withMessage("La clé d'idempotence est invalide (8 à 64 caractères : lettres, chiffres, - et _).")
]

exports.getLoad = [
  query('days')
    .optional()
    .isInt({ min: 1, max: 90 })
    .withMessage('Le paramètre days doit être un entier entre 1 et 90.')
    .toInt()
]
