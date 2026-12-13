const WhiteboardObjectService = require('../services/WhiteboardObject.service')
const respondError = require('../helpers/whiteboard/respondError')

exports.findAll = async (req, res) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : undefined
    const offset = req.query.offset ? Number(req.query.offset) : 0
    const { objects, total } = await WhiteboardObjectService.findAll(Number(req.params.id), req.user.id, {
      zoneId: req.query.zoneId,
      limit,
      offset
    })
    res.status(200).json({
      message: 'Objets récupérés avec succès.',
      data: objects,
      ...(limit ? { pagination: { limit, offset, total } } : {})
    })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la récupération des objets.')
  }
}

exports.applyOperations = async (req, res) => {
  try {
    const data = await WhiteboardObjectService.applyOperations(
      Number(req.params.id),
      req.user.id,
      req.body.operations
    )
    // 200 même si certaines opérations sont refusées : l'issue de chacune est dans `data[].status`
    res.status(200).json({ message: 'Opérations traitées.', data })
  } catch (error) {
    respondError(res, error, "Erreur lors du traitement des opérations.")
  }
}
