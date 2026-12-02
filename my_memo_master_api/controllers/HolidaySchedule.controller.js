const HolidayScheduleService = require('../services/HolidaySchedule.service')
const HolidaySyncService = require('../services/HolidaySync.service')
const HolidayService = require('../services/Holiday.service')
const logger = require('../helpers/logger')

exports.findAll = async (req, res) => {
  try {
    const data = await HolidayScheduleService.findAll(req.user.id, req.user.roleId)
    res.status(200).json({ message: 'Plannings de vacances récupérés.', data })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).json({ message: 'Erreur lors de la récupération des plannings de vacances.' })
  }
}

exports.findMine = async (req, res) => {
  try {
    const data = await HolidayService.findForUser(req.user.id)
    res.status(200).json({ message: 'Vacances récupérées.', data })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).json({ message: 'Erreur lors de la récupération des vacances.' })
  }
}

exports.create = async (req, res) => {
  try {
    const data = await HolidayScheduleService.create(req.user.id, req.body)
    if (!data) return res.status(403).json({ message: 'Aucun établissement associé à ce compte.' })
    res.status(201).json({ message: 'Planning de vacances créé.', data })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).json({ message: 'Erreur lors de la création du planning de vacances.' })
  }
}

exports.update = async (req, res) => {
  try {
    const data = await HolidayScheduleService.update(req.params.id, req.user.id, req.body)
    if (data === null) return res.status(404).json({ message: 'Planning de vacances introuvable.' })
    if (data === false) return res.status(403).json({ message: 'Ce planning ne peut pas être modifié.' })
    res.status(200).json({ message: 'Planning de vacances mis à jour.', data })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).json({ message: 'Erreur lors de la mise à jour du planning de vacances.' })
  }
}

exports.destroy = async (req, res) => {
  try {
    const result = await HolidayScheduleService.delete(req.params.id, req.user.id)
    if (result === null) return res.status(404).json({ message: 'Planning de vacances introuvable.' })
    if (result === false) return res.status(403).json({ message: 'Ce planning ne peut pas être supprimé.' })
    if (result === 'in_use') {
      return res.status(409).json({ message: "Ce planning est utilisé par l'établissement : choisissez-en un autre avant de le supprimer." })
    }
    res.status(200).json({ message: 'Planning de vacances supprimé.' })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).json({ message: 'Erreur lors de la suppression du planning de vacances.' })
  }
}

exports.sync = async (_req, res) => {
  try {
    const report = await HolidaySyncService.syncAll()
    const failed = report.some((r) => r.status === 'failed')
    res.status(failed ? 502 : 200).json({
      message: failed ? 'Synchronisation incomplète : certaines zones ont échoué.' : 'Plannings officiels synchronisés.',
      data: report
    })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).json({ message: 'Erreur lors de la synchronisation des vacances.' })
  }
}
