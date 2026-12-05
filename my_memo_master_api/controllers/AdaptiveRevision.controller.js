const adaptiveRevisionService = require('../services/AdaptiveRevision.service')
const logger = require('../helpers/logger')

// Les erreurs attendues du service (400, 404, 409) portent un statusCode et un message en français ; tout le reste
// est une erreur système : journalisée, et la réponse reste générique. Un conflit de version (409) renvoie l'état
// actuel du parcours pour que le front se resynchronise.
const sendError = (res, error, fallbackMessage) => {
  if ([400, 404, 409].includes(error?.statusCode)) {
    const body = { message: error.message }
    if (error.currentState) body.currentState = error.currentState
    return res.status(error.statusCode).json(body)
  }
  logger.error(error?.message || error)
  return res.status(500).json({ message: fallbackMessage })
}

exports.start = async (req, res) => {
  try {
    const { revisionSessionId, allocatedSeconds, chapterIsNew } = req.body
    const view = await adaptiveRevisionService.startRun(req.user.id, { revisionSessionId, allocatedSeconds, chapterIsNew })
    // 201 si un parcours vient d'être créé, 200 si le parcours ouvert de cette séance est retrouvé.
    res.status(view.resumed ? 200 : 201).json(view)
  } catch (error) {
    sendError(res, error, 'Erreur lors du démarrage du parcours de révision.')
  }
}

exports.startNow = async (req, res) => {
  try {
    const { allocatedSeconds, chapterIsNew } = req.body
    const view = await adaptiveRevisionService.startNowRun(req.user.id, { allocatedSeconds, chapterIsNew })
    res.status(view.resumed ? 200 : 201).json(view)
  } catch (error) {
    sendError(res, error, 'Erreur lors du démarrage de la révision.')
  }
}

exports.listOpen = async (req, res) => {
  try {
    res.status(200).json(await adaptiveRevisionService.listOpenRuns(req.user.id))
  } catch (error) {
    sendError(res, error, 'Erreur lors de la lecture des parcours ouverts.')
  }
}

exports.get = async (req, res) => {
  try {
    res.status(200).json(await adaptiveRevisionService.getRun(req.params.runId, req.user.id))
  } catch (error) {
    sendError(res, error, 'Erreur lors de la lecture du parcours de révision.')
  }
}

exports.stepEvent = async (req, res) => {
  try {
    const { event, expectedVersion, resultReference } = req.body
    const view = await adaptiveRevisionService.applyStepEvent(req.params.runId, req.params.stepId, req.user.id, {
      event,
      expectedVersion,
      resultReference
    })
    res.status(200).json(view)
  } catch (error) {
    sendError(res, error, "Erreur lors du traitement de l'étape.")
  }
}

exports.heartbeat = async (req, res) => {
  try {
    res.status(200).json(await adaptiveRevisionService.heartbeat(req.params.runId, req.user.id))
  } catch (error) {
    sendError(res, error, 'Erreur lors du signal de présence du parcours.')
  }
}

exports.pause = async (req, res) => {
  try {
    res.status(200).json(await adaptiveRevisionService.pauseRun(req.params.runId, req.user.id, req.body.expectedVersion))
  } catch (error) {
    sendError(res, error, 'Erreur lors de la mise en pause du parcours.')
  }
}

exports.resume = async (req, res) => {
  try {
    res.status(200).json(await adaptiveRevisionService.resumeRun(req.params.runId, req.user.id, req.body.expectedVersion))
  } catch (error) {
    sendError(res, error, 'Erreur lors de la reprise du parcours.')
  }
}

exports.finish = async (req, res) => {
  try {
    const { expectedVersion, endReason } = req.body
    res.status(200).json(await adaptiveRevisionService.finishRun(req.params.runId, req.user.id, { expectedVersion, endReason }))
  } catch (error) {
    sendError(res, error, 'Erreur lors de la clôture du parcours.')
  }
}

exports.abandon = async (req, res) => {
  try {
    res.status(200).json(await adaptiveRevisionService.abandonRun(req.params.runId, req.user.id, req.body.expectedVersion))
  } catch (error) {
    sendError(res, error, "Erreur lors de l'abandon du parcours.")
  }
}

exports.summary = async (req, res) => {
  try {
    res.status(200).json(await adaptiveRevisionService.getSummary(req.params.runId, req.user.id))
  } catch (error) {
    sendError(res, error, 'Erreur lors de la lecture du bilan.')
  }
}
