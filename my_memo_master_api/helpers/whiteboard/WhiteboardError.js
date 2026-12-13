/**
 * Erreur métier du module Whiteboard : porte le code HTTP et un code machine exploitable par le client.
 *
 * CHOIX: une erreur typée plutôt que les retours `null` / `false` utilisés ailleurs dans le projet
 * RAISON: le module a plus de deux issues d'échec (404, 403, 400, 409) et les opérations d'un lot doivent
 * remonter un code précis (`forbidden`, `version_conflict`…) sans que le contrôleur ne le devine.
 */
class WhiteboardError extends Error {
  /**
   * @param {number} status - Code HTTP (400, 403, 404, 409…)
   * @param {string} message - Message en français destiné à l'utilisateur
   * @param {string} [code] - Code machine stable (ex. `version_conflict`)
   */
  constructor(status, message, code = 'error') {
    super(message)
    this.name = 'WhiteboardError'
    this.status = status
    this.code = code
  }
}

module.exports = WhiteboardError
