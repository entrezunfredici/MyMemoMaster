const { isValidZone } = require('./badges/zone')

/**
 * Fuseau horaire IANA enregistré par l'utilisateur (réglages de gamification), ou null.
 *
 * Source unique du fuseau pour le planning (décision D14, 2026-12-09) : pas de second champ dans
 * `StudyPreference`. Un compte qui n'a jamais envoyé son fuseau, ou une lecture impossible, donne null et les
 * appelants retombent sur le fuseau du serveur (comportement historique) : le planning ne doit jamais échouer
 * faute de fuseau.
 *
 * @param {number} userId
 * @returns {Promise<string|null>}
 */
async function getUserZone(userId) {
  try {
    const { UserGamificationSettings } = require('../models')
    const row = await UserGamificationSettings.findOne({ where: { userId }, attributes: ['timezone'] })
    return isValidZone(row?.timezone) ? row.timezone : null
  } catch {
    return null
  }
}

module.exports = { getUserZone }
