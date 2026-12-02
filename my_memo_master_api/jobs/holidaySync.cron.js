const cron = require('node-cron')
const logger = require('../helpers/logger')

let holidaySyncCron = null

async function runSync() {
  try {
    // Chargement différé pour éviter les problèmes de DB non initialisée
    const report = await require('../services/HolidaySync.service').syncAll()
    logger.info(`[holiday-sync] ${report.map((r) => `${r.zone}:${r.status}`).join(' ')}`)
  } catch (err) {
    logger.error(`[holiday-sync] Erreur : ${err?.message || err}`)
  }
}

/**
 * Synchronise les plannings officiels A/B/C avec data.education.gouv.fr : une fois au démarrage (crée les trois
 * plannings sur une base neuve), puis chaque lundi à 04h00. Idempotent : un seul cron par processus.
 * Démarré par server.js, pas par app.js : les tests n'appellent jamais l'API externe.
 */
function startHolidaySyncCron() {
  if (holidaySyncCron) return
  holidaySyncCron = cron.schedule('0 4 * * 1', runSync)
  logger.info('[holiday-sync] Démarré — synchronisation hebdomadaire (lundi 04h00)')
  runSync()
}

function stopHolidaySyncCron() {
  if (holidaySyncCron) {
    holidaySyncCron.stop()
    holidaySyncCron = null
  }
}

module.exports = { startHolidaySyncCron, stopHolidaySyncCron, runSync }
