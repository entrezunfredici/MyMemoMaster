const WhiteboardService = require('../services/Whiteboard.service')
const respondError = require('../helpers/whiteboard/respondError')

exports.findAll = async (req, res) => {
  try {
    const { search, subjectId, archived, classGroupId } = req.query
    const data = await WhiteboardService.findAll(req.user.id, {
      search,
      subjectId: subjectId ? Number(subjectId) : undefined,
      archived: archived === 'true',
      classGroupId: classGroupId ? Number(classGroupId) : undefined
    })
    res.status(200).json({ message: 'Tableaux récupérés avec succès.', data })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la récupération des tableaux.')
  }
}

exports.findOne = async (req, res) => {
  try {
    const data = await WhiteboardService.findOne(Number(req.params.id), req.user.id)
    res.status(200).json({ message: 'Tableau récupéré avec succès.', data })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la récupération du tableau.')
  }
}

exports.create = async (req, res) => {
  try {
    const data = await WhiteboardService.create(req.user.id, req.body)
    res.status(201).json({ message: 'Tableau créé avec succès.', data })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la création du tableau.')
  }
}

exports.update = async (req, res) => {
  try {
    const data = await WhiteboardService.update(Number(req.params.id), req.user.id, req.body)
    res.status(200).json({ message: 'Tableau mis à jour avec succès.', data })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la mise à jour du tableau.')
  }
}

exports.archive = async (req, res) => {
  try {
    const data = await WhiteboardService.archive(Number(req.params.id), req.user.id)
    res.status(200).json({ message: 'Tableau archivé avec succès.', data })
  } catch (error) {
    respondError(res, error, "Erreur lors de l'archivage du tableau.")
  }
}

exports.restore = async (req, res) => {
  try {
    const data = await WhiteboardService.restore(Number(req.params.id), req.user.id)
    res.status(200).json({ message: 'Tableau restauré avec succès.', data })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la restauration du tableau.')
  }
}

exports.delete = async (req, res) => {
  try {
    await WhiteboardService.remove(Number(req.params.id), req.user.id)
    res.status(200).json({ message: 'Tableau supprimé avec succès.' })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la suppression du tableau.')
  }
}

exports.duplicate = async (req, res) => {
  try {
    const data = await WhiteboardService.duplicate(Number(req.params.id), req.user.id)
    res.status(201).json({ message: 'Tableau dupliqué avec succès.', data })
  } catch (error) {
    respondError(res, error, 'Erreur lors de la duplication du tableau.')
  }
}
