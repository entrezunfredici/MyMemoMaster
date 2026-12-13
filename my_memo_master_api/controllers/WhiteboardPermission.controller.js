const WhiteboardPermissionService = require('../services/WhiteboardPermission.service')
const respondError = require('../helpers/whiteboard/respondError')

exports.findAll = async (req, res) => {
  try {
    const data = await WhiteboardPermissionService.findAll(Number(req.params.id), req.params.zoneId, req.user.id)
    res.status(200).json({ message: 'Droits récupérés avec succès.', data })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la récupération des droits.')
  }
}

exports.grant = async (req, res) => {
  try {
    const { permission, created } = await WhiteboardPermissionService.grant(
      Number(req.params.id),
      req.params.zoneId,
      req.user.id,
      req.body
    )
    res.status(created ? 201 : 200).json({ message: 'Droits enregistrés avec succès.', data: permission })
  } catch (error) {
    respondError(res, error, 'Erreur lors de l\'enregistrement des droits.')
  }
}

exports.revoke = async (req, res) => {
  try {
    await WhiteboardPermissionService.revoke(
      Number(req.params.id),
      req.params.zoneId,
      Number(req.params.permissionId),
      req.user.id
    )
    res.status(200).json({ message: 'Droit retiré avec succès.' })
  } catch (error) {
    respondError(res, error, 'Erreur lors du retrait du droit.')
  }
}
