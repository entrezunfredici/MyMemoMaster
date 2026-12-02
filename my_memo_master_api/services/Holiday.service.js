const { Etablissement, ClassGroup, ClassGroupUsers, HolidaySchedule } = require('../models/index')

// Types d'événements qui ne tombent pas pendant les vacances. Les révisions (RevisionSession) et les
// événements « autre » ne sont pas concernés.
const EXCLUDED_EVENT_TYPES = Object.freeze(['cours', 'examen'])

class HolidayService {
  /**
   * Planning de vacances choisi par un établissement. Admin plateforme (1) : tout établissement ;
   * admin établissement (4) : le sien.
   *
   * @param {number} etablissementId
   * @param {number} requesterId
   * @param {number} requesterRoleId
   * @returns {Promise<{scheduleId: number|null, schedule: object|null}|null|false>}
   *   null si introuvable, false si accès refusé
   */
  async getConfig(etablissementId, requesterId, requesterRoleId) {
    const etab = await Etablissement.findByPk(etablissementId)
    if (!etab) return null
    if (requesterRoleId === 4 && etab.adminId !== requesterId) return false
    return this._toConfig(etab)
  }

  /**
   * Choisit le planning de vacances d'un établissement : un planning officiel ou un planning privé de cet
   * établissement. `null` retire les vacances.
   *
   * @param {number} etablissementId
   * @param {number} requesterId
   * @param {number} requesterRoleId
   * @param {number|null} scheduleId
   * @returns {Promise<object|null|false|'invalid_schedule'>}
   */
  async saveConfig(etablissementId, requesterId, requesterRoleId, scheduleId) {
    const etab = await Etablissement.findByPk(etablissementId)
    if (!etab) return null
    if (requesterRoleId === 4 && etab.adminId !== requesterId) return false

    if (scheduleId !== null) {
      const schedule = await HolidaySchedule.findByPk(scheduleId)
      const usable = schedule && (schedule.etablissementId === null || schedule.etablissementId === etab.id)
      if (!usable) return 'invalid_schedule'
    }

    await etab.update({ holidayScheduleId: scheduleId })
    return this._toConfig(etab)
  }

  /**
   * Retire des occurrences celles qui tombent en vacances de l'établissement du groupe, pour les cours et
   * examens. Sans établissement (groupe créé hors d'un gérant d'établissement) ni planning choisi, rien n'est retiré.
   *
   * @param {number} classGroupId
   * @param {string} eventType - 'cours' | 'examen' | 'autre'
   * @param {{date: string}[]} occurrences
   * @returns {Promise<{date: string}[]>}
   */
  async filterOccurrences(classGroupId, eventType, occurrences) {
    if (!EXCLUDED_EVENT_TYPES.includes(eventType) || occurrences.length === 0) return occurrences

    const group = await ClassGroup.findByPk(classGroupId, { attributes: ['createdBy'] })
    if (!group) return occurrences
    const etab = await Etablissement.findOne({ where: { adminId: group.createdBy } })
    if (!etab?.holidayScheduleId) return occurrences

    const schedule = await HolidaySchedule.findByPk(etab.holidayScheduleId)
    const periods = schedule?.periods || []
    return occurrences.filter((o) => !periods.some((p) => o.date >= p.startDate && o.date <= p.endDate))
  }

  /**
   * Périodes de vacances à afficher dans le calendrier d'un utilisateur : celles des établissements de ses
   * groupes (membre), plus celui qu'il gère. Plusieurs établissements : réunion des périodes, sans doublon.
   *
   * @param {number} userId
   * @returns {Promise<{label: string, startDate: string, endDate: string}[]>} Triées par date de début
   */
  async findForUser(userId) {
    const memberships = await ClassGroupUsers.findAll({ where: { userId }, attributes: ['classGroupId'] })
    const groups = memberships.length
      ? await ClassGroup.findAll({ where: { id: memberships.map((m) => m.classGroupId) }, attributes: ['createdBy'] })
      : []
    const adminIds = [...new Set([userId, ...groups.map((g) => g.createdBy)])]

    const etabs = await Etablissement.findAll({ where: { adminId: adminIds }, attributes: ['holidayScheduleId'] })
    const scheduleIds = [...new Set(etabs.map((e) => e.holidayScheduleId).filter(Boolean))]
    if (scheduleIds.length === 0) return []

    const schedules = await HolidaySchedule.findAll({ where: { id: scheduleIds } })
    const seen = new Set()
    return schedules
      .flatMap((s) => s.periods || [])
      .filter((p) => {
        const key = `${p.startDate}|${p.endDate}|${p.label}`
        return seen.has(key) ? false : seen.add(key)
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
  }

  async _toConfig(etab) {
    const schedule = etab.holidayScheduleId ? await HolidaySchedule.findByPk(etab.holidayScheduleId) : null
    return { scheduleId: schedule ? schedule.id : null, schedule }
  }
}

module.exports = new HolidayService()
