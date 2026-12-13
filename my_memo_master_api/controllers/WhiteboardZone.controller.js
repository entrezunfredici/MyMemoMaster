const WhiteboardZoneService = require('../services/WhiteboardZone.service')
const respondError = require('../helpers/whiteboard/respondError')

exports.findAll = async (req, res) => {
  try {
    const data = await WhiteboardZoneService.findAll(Number(req.params.id), req.user.id)
    res.status(200).json({ message: 'Zones récupérées avec succès.', data })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la récupération des zones.')
  }
}

exports.create = async (req, res) => {
  try {
    const data = await WhiteboardZoneService.create(Number(req.params.id), req.user.id, req.body)
    res.status(201).json({ message: 'Zone créée avec succès.', data })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la création de la zone.')
  }
}

exports.update = async (req, res) => {
  try {
    const data = await WhiteboardZoneService.update(
      Number(req.params.id),
      req.params.zoneId,
      req.user.id,
      req.body
    )
    res.status(200).json({ message: 'Zone mise à jour avec succès.', data })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la mise à jour de la zone.')
  }
}

exports.delete = async (req, res) => {
  try {
    await WhiteboardZoneService.remove(Number(req.params.id), req.params.zoneId, req.user.id)
    res.status(200).json({ message: 'Zone supprimée avec succès.' })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la suppression de la zone.')
  }
}
