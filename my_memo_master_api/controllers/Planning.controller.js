const planningService = require('../services/Planning.service')
const studyPlannerService = require('../services/StudyPlanner.service')
const planConfirmationService = require('../services/PlanConfirmation.service')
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
    const { date, time, timeZone } = req.query
    const data = await studyPlannerService.getProposals(req.user.id, { date, time, timeZone })
    res.status(200).send({ message: 'Propositions calculées avec succès.', data })
  } catch (error) {
    logger.error(error?.message || error)
    res.status(500).send({ message: 'Erreur lors de la proposition des séances.' })
  }
}

// Erreurs attendues du service (400, 409) : message en français, et diagnostic des créneaux en conflit pour un 409.
exports.confirm = async (req, res) => {
  try {
    const { planId, selectedProposalIds, idempotencyKey } = req.body
    const { sessions, replayed } = await planConfirmationService.confirm(req.user.id, { planId, selectedProposalIds, idempotencyKey })
    const count = sessions.length
    const message = replayed
      ? 'Ces séances étaient déjà enregistrées.'
      : count > 1
        ? `${count} séances de révision enregistrées.`
        : 'Séance de révision enregistrée.'
    res.status(replayed ? 200 : 201).send({ message, data: { sessions, replayed } })
  } catch (error) {
    if ([400, 409].includes(error?.statusCode)) {
      return res.status(error.statusCode).send({ message: error.message, ...(error.conflicts ? { conflicts: error.conflicts } : {}) })
    }
    logger.error(error?.message || error)
    res.status(500).send({ message: 'Erreur lors de la confirmation du plan de révision.' })
  }
}

