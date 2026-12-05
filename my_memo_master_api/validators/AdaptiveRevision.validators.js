const { body, param } = require('express-validator')

// Mêmes bornes que AdaptiveRevision.service (durée d'un parcours : 1 minute à 4 heures).
const MIN_ALLOCATED_SECONDS = 60
const MAX_ALLOCATED_SECONDS = 4 * 3600
const STEP_EVENTS = ['start', 'complete', 'skip', 'fail', 'interrupt']
const END_REASONS = ['user_finished', 'time_limit', 'no_activity']

const runId = param('runId').isInt({ min: 1 }).withMessage('runId doit être un entier positif.').toInt()
const stepId = param('stepId').isInt({ min: 1 }).withMessage('stepId doit être un entier positif.').toInt()
const expectedVersion = body('expectedVersion')
  .optional()
  .isInt({ min: 1 })
  .withMessage('expectedVersion doit être un entier positif.')
  .toInt()

exports.start = [
  body('revisionSessionId')
    .isInt({ min: 1 })
    .withMessage('revisionSessionId doit être un entier positif.')
    .toInt(),
  body('allocatedSeconds')
    .optional()
    .isInt({ min: MIN_ALLOCATED_SECONDS, max: MAX_ALLOCATED_SECONDS })
    .withMessage(`allocatedSeconds doit être un entier entre ${MIN_ALLOCATED_SECONDS} et ${MAX_ALLOCATED_SECONDS}.`)
    .toInt(),
  body('chapterIsNew').optional().isBoolean({ strict: true }).withMessage('chapterIsNew doit être un booléen.')
]

// Révision lancée sans séance planifiée : seuls la durée et le chapitre nouveau sont connus du client.
exports.startNow = [
  body('allocatedSeconds')
    .optional()
    .isInt({ min: MIN_ALLOCATED_SECONDS, max: MAX_ALLOCATED_SECONDS })
    .withMessage(`allocatedSeconds doit être un entier entre ${MIN_ALLOCATED_SECONDS} et ${MAX_ALLOCATED_SECONDS}.`)
    .toInt(),
  body('chapterIsNew').optional().isBoolean({ strict: true }).withMessage('chapterIsNew doit être un booléen.')
]

exports.byRun = [runId]

exports.stepEvent = [
  runId,
  stepId,
  body('event')
    .isIn(STEP_EVENTS)
    .withMessage(`event doit valoir l'une de ces valeurs : ${STEP_EVENTS.join(', ')}.`),
  expectedVersion,
  body('resultReference')
    .optional()
    .isInt({ min: 1 })
    .withMessage('resultReference doit être un entier positif.')
    .toInt()
]

exports.transition = [runId, expectedVersion]

exports.finish = [
  runId,
  expectedVersion,
  body('endReason')
    .optional()
    .isIn(END_REASONS)
    .withMessage(`endReason doit valoir l'une de ces valeurs : ${END_REASONS.join(', ')}.`)
]
