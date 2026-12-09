const crypto = require('crypto')
const jwt = require('jsonwebtoken')
const { isValidZone } = require('./badges/zone')

// Jeton d'aperçu de plan de révision (`planId`, SP-05b). Il est signé et porte les propositions : à la confirmation, le
// serveur relit les créneaux dans le jeton, jamais dans le corps de la requête, et le client ne peut rien y modifier.
// Le jeton est lié à l'utilisateur et expire ; il ne garantit pas que le calendrier est resté inchangé (revalidé à la confirmation).
const AUDIENCE = 'study-plan-preview'
const TTL_SECONDS = 60 * 60

function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode })
}

// Secret dérivé de celui de l'authentification, mais distinct : un jeton d'aperçu ne peut pas servir de jeton d'accès.
function secret() {
  return crypto.createHmac('sha256', process.env.AUTH_JWT_SECRET).update(AUDIENCE).digest('hex')
}

const PROPOSAL_FIELDS = ['proposalId', 'date', 'startTime', 'endTime', 'idSystem', 'name', 'cards']

/**
 * Signe un aperçu.
 *
 * @param {number} userId
 * @param {object[]} proposals - propositions avec `proposalId`
 * @param {{ttlSeconds?: number, zone?: string|null}} [options] - durée de validité (tests : valeur négative pour un jeton
 * expiré) ; fuseau IANA utilisé pour calculer l'aperçu, relu à la confirmation pour détecter un créneau passé
 * @returns {string}
 */
function sign(userId, proposals, { ttlSeconds = TTL_SECONDS, zone = null } = {}) {
  const payload = { uid: userId, proposals: proposals.map((p) => Object.fromEntries(PROPOSAL_FIELDS.map((f) => [f, p[f]]))) }
  if (isValidZone(zone)) payload.zone = zone
  return jwt.sign(payload, secret(), { expiresIn: ttlSeconds, audience: AUDIENCE })
}

/**
 * Vérifie un aperçu et retourne ses propositions.
 *
 * @param {number} userId - utilisateur authentifié : l'aperçu d'un autre utilisateur est refusé comme un aperçu invalide
 * @param {string} token
 * @returns {{proposals: object[], zone: string|null}}
 * @throws {Error} 409 si l'aperçu a expiré, 400 s'il est invalide ou appartient à un autre utilisateur
 */
function verify(userId, token) {
  let decoded
  try {
    decoded = jwt.verify(token, secret(), { audience: AUDIENCE })
  } catch (error) {
    if (error?.name === 'TokenExpiredError') throw httpError(409, 'Cet aperçu a expiré : recalculez votre plan de révision.')
    throw httpError(400, 'Aperçu invalide : recalculez votre plan de révision.')
  }
  if (decoded.uid !== userId || !Array.isArray(decoded.proposals)) {
    throw httpError(400, 'Aperçu invalide : recalculez votre plan de révision.')
  }
  return { proposals: decoded.proposals, zone: isValidZone(decoded.zone) ? decoded.zone : null }
}

module.exports = { sign, verify, TTL_SECONDS }
