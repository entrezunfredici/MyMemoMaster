const dayjs = require('dayjs')
const { HolidaySchedule } = require('../models/index')
const logger = require('../helpers/logger')

// Jeu de données officiel du calendrier scolaire (Éducation nationale). Une ligne par académie : on interroge une
// ville représentative de chaque zone plutôt que de dédoublonner les académies.
const API_URL = 'https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records'
const REPRESENTATIVE_LOCATION = Object.freeze({ A: 'Lyon', B: 'Lille', C: 'Paris' })
const REQUEST_TIMEOUT_MS = 15000
const LOCAL_TIMEZONE = 'Europe/Paris'

// Année scolaire commençant en septembre : « 2026-2027 » du 1er septembre 2026 au 31 août 2027.
const schoolYear = (date) => {
  const start = date.month() >= 8 ? date.year() : date.year() - 1
  return `${start}-${start + 1}`
}

const toLocalDate = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: LOCAL_TIMEZONE })

class HolidaySyncService {
  /**
   * Convertit une ligne du jeu de données en période. Les dates de l'API sont des minuits locaux exprimés en UTC ;
   * `end_date` est le jour de reprise : la dernière journée sans cours est la veille (sauf pour un jour isolé,
   * comme un pont, où début et fin sont identiques).
   *
   * @param {{description: string, start_date: string, end_date: string}} row
   * @returns {{label: string, startDate: string, endDate: string}|null} null si la ligne n'est pas une période exploitable
   */
  _toPeriod(row) {
    // « Début des vacances d'été » : l'année suivante n'a pas encore de date de reprise publiée
    if (!row.start_date || !row.end_date || /^début/i.test(row.description)) return null
    const startDate = toLocalDate(row.start_date)
    const resume = toLocalDate(row.end_date)
    const endDate = resume > startDate ? dayjs(resume).subtract(1, 'day').format('YYYY-MM-DD') : resume
    return { label: row.description.replace(/^Vacances (de la |de l'|d'|des |de )?/i, '').replace(/^./, (c) => c.toUpperCase()), startDate, endDate }
  }

  /**
   * Périodes de vacances d'une zone pour l'année scolaire en cours et la suivante.
   *
   * @param {'A'|'B'|'C'} zone
   * @param {dayjs.Dayjs} [today]
   * @returns {Promise<{label: string, startDate: string, endDate: string}[]>}
   * @throws {Error} si l'API est injoignable ou répond une erreur
   */
  async fetchZone(zone, today = dayjs()) {
    const current = schoolYear(today)
    const next = schoolYear(today.add(1, 'year'))
    const where = `location="${REPRESENTATIVE_LOCATION[zone]}" and population="-" and (annee_scolaire="${current}" or annee_scolaire="${next}")`
    const url = `${API_URL}?${new URLSearchParams({ where, select: 'description,start_date,end_date', order_by: 'start_date', limit: '100' })}`

    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
    if (!response.ok) throw new Error(`data.education.gouv.fr a répondu ${response.status}`)
    const body = await response.json()
    return (body.results || []).map((row) => this._toPeriod(row)).filter(Boolean)
  }

  /**
   * Met à jour les trois plannings officiels (les crée s'ils n'existent pas). Une zone dont la récupération échoue
   * ou revient vide garde ses dernières périodes connues.
   *
   * @returns {Promise<{zone: string, status: 'updated'|'unchanged'|'failed', periods?: number, error?: string}[]>}
   */
  async syncAll() {
    const report = []
    for (const zone of Object.keys(REPRESENTATIVE_LOCATION)) {
      try {
        const periods = await this.fetchZone(zone)
        const existing = await HolidaySchedule.findOne({ where: { zone, etablissementId: null } })
        if (periods.length === 0) {
          if (!existing) await HolidaySchedule.create({ name: `Zone ${zone}`, zone, periods: [] })
          report.push({ zone, status: 'unchanged', periods: existing?.periods?.length || 0 })
          continue
        }
        if (existing) await existing.update({ periods, syncedAt: new Date(), updatedAt: new Date() })
        else await HolidaySchedule.create({ name: `Zone ${zone}`, zone, periods, syncedAt: new Date() })
        report.push({ zone, status: 'updated', periods: periods.length })
      } catch (error) {
        logger.error(`[holiday-sync] zone ${zone} : ${error?.message || error}`)
        report.push({ zone, status: 'failed', error: error?.message || String(error) })
      }
    }
    return report
  }
}

module.exports = new HolidaySyncService()
