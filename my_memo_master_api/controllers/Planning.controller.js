const planningService = require('../services/Planning.service')
const studyPlannerService = require('../services/StudyPlanner.service')
const logger = require('../helpers/logger')

exports.getLoad = async (req, res) => {
  try {
    const days = req.query.days ? parseInt(req.query.days) : 14
    const data = await planningService.getLoad(req.user.id, days)
    res.status(200).send({ message: 'Charge de révision récupérée avec succès.', data })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).send({ message: 'Erreur lors du calcul de la charge de révision.' })
  }
}

exports.getPriorities = async (req, res) => {
  try {
    const data = await planningService.getPriorities(req.user.id)
    res.status(200).send({ message: 'Priorités récupérées avec succès.', data })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).send({ message: 'Erreur lors du calcul des priorités.' })
  }
}

exports.getPreferences = async (req, res) => {
  try {
    const data = await studyPlannerService.getPreferences(req.user.id)
    res.status(200).send({ message: 'Disponibilités récupérées avec succès.', data })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).send({ message: 'Erreur lors de la lecture des disponibilités.' })
  }
}

exports.savePreferences = async (req, res) => {
  try {
    const data = await studyPlannerService.savePreferences(req.user.id, req.body)
    res.status(200).send({ message: 'Disponibilités enregistrées.', data })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).send({ message: "Erreur lors de l'enregistrement des disponibilités." })
  }
}

exports.getProposals = async (req, res) => {
  try {
    const { date, time } = req.query
    const data = await studyPlannerService.getProposals(req.user.id, { date, time })
    res.status(200).send({ message: 'Propositions calculées avec succès.', data })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).send({ message: 'Erreur lors de la proposition des séances.' })
  }
}
