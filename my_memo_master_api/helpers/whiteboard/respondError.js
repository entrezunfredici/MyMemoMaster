const logger = require('../logger')
const WhiteboardError = require('./WhiteboardError')

/**
 * Écrit la réponse HTTP d'une erreur : erreur métier → son code, sinon log + 500.
 *
 * @param {import('express').Response} res
 * @param {Error} error
 * @param {string} fallbackMessage - Message 500 (en français)
 * @returns {import('express').Response}
 */
function respondError(res, error, fallbackMessage) {
  if (error instanceof WhiteboardError) {
    return res.status(error.status).json({ message: error.message, code: error.code })
  }
  logger.error(error?.message || error)
  return res.status(500).json({ message: fallbackMessage })
}

module.exports = respondError
