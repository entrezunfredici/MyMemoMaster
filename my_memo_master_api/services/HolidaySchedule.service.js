const { Op } = require('sequelize')
const { HolidaySchedule, Etablissement } = require('../models/index')

const sortPeriods = (periods) =>
  periods
    .map(({ label, startDate, endDate }) => ({ label, startDate, endDate }))
    .sort((a, b) => a.startDate.localeCompare(b.startDate))

class HolidayScheduleService {
  /**
   * Plannings visibles : les trois officiels, plus les plannings privés de l'établissement du gérant
   * (admin plateforme : tous les plannings privés).
   *
   * @param {number} userId
   * @param {number} roleId
   * @returns {Promise<HolidaySchedule[]>}
   */
  async findAll(userId, roleId) {
    const where = { [Op.or]: [{ etablissementId: null }] }
    if (roleId === 1) where[Op.or].push({ etablissementId: { [Op.ne]: null } })
    else {
      const etab = await Etablissement.findOne({ where: { adminId: userId }, attributes: ['id'] })
      if (etab) where[Op.or].push({ etablissementId: etab.id })
    }
    return HolidaySchedule.findAll({ where, order: [['etablissementId', 'ASC'], ['zone', 'ASC'], ['name', 'ASC']] })
  }

  /**
   * Crée un planning privé pour l'établissement du gérant.
   *
   * @param {number} userId - Gérant d'établissement
   * @param {{name: string, periods: object[]}} data - déjà validées
   * @returns {Promise<HolidaySchedule|null>} null si l'utilisateur ne gère aucun établissement
   */
  async create(userId, { name, periods }) {
    const etab = await Etablissement.findOne({ where: { adminId: userId }, attributes: ['id'] })
    if (!etab) return null
    return HolidaySchedule.create({ name, periods: sortPeriods(periods), etablissementId: etab.id, zone: null })
  }

  /**
   * Modifie un planning privé de l'établissement du gérant.
   *
   * @returns {Promise<HolidaySchedule|null|false>} null si introuvable, false si officiel ou d'un autre établissement
   */
  async update(id, userId, { name, periods }) {
    const schedule = await this._findOwned(id, userId)
    if (!schedule || schedule === false) return schedule
    await schedule.update({ name, periods: sortPeriods(periods), updatedAt: new Date() })
    return schedule
  }

  /**
   * Supprime un planning privé de l'établissement du gérant. Refusé s'il est encore choisi.
   *
   * @returns {Promise<true|null|false|'in_use'>}
   */
  async delete(id, userId) {
    const schedule = await this._findOwned(id, userId)
    if (!schedule || schedule === false) return schedule
    const inUse = await Etablissement.count({ where: { holidayScheduleId: schedule.id } })
    if (inUse > 0) return 'in_use'
    await schedule.destroy()
    return true
  }

  async _findOwned(id, userId) {
    const schedule = await HolidaySchedule.findByPk(id)
    if (!schedule) return null
    if (schedule.etablissementId === null) return false
    const etab = await Etablissement.findOne({ where: { adminId: userId }, attributes: ['id'] })
    return etab && etab.id === schedule.etablissementId ? schedule : false
  }
}

module.exports = new HolidayScheduleService()
