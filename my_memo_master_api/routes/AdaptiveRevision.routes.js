const authMiddleware = require('../middlewares/Auth.middleware')
const validate = require('../middlewares/validate.middleware')
const validators = require('../validators/AdaptiveRevision.validators')
const adaptiveRevision = require('../controllers/AdaptiveRevision.controller')

module.exports = (router) => {
  /**
   * @swagger
   * tags:
   *   name: AdaptiveRevisions
   *   description: >
   *     Parcours de révision adaptative : le serveur choisit la prochaine activité (carte mentale, Leitner, exercices)
   *     selon les résultats et le temps restant. Les outils restent accessibles directement (mode libre).
   *     Toutes les routes sont réservées au propriétaire du parcours (404 sinon).
   */

  /**
   * @swagger
   * /adaptive-revisions:
   *   post:
   *     summary: Démarrer un parcours pour une séance planifiée, ou retrouver celui qui est déjà ouvert
   *     tags: [AdaptiveRevisions]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [revisionSessionId]
   *             properties:
   *               revisionSessionId:
   *                 type: integer
   *               allocatedSeconds:
   *                 type: integer
   *                 description: Durée à consacrer (60 à 14400). Par défaut, la durée du créneau.
   *               chapterIsNew:
   *                 type: boolean
   *                 description: Le chapitre est découvert pour la première fois (commence par la carte mentale).
   *     responses:
   *       201:
   *         description: Parcours créé ; la prochaine activité est dans nextActivity
   *       200:
   *         description: Parcours déjà ouvert pour cette séance (resumed vaut true)
   *       400:
   *         description: Données invalides
   *       401:
   *         description: Non authentifié
   *       404:
   *         description: Séance introuvable
   *       500:
   *         description: Erreur serveur
   */
  router.post('/adaptive-revisions', authMiddleware, validators.start, validate, adaptiveRevision.start)

  /**
   * @swagger
   * /adaptive-revisions/now:
   *   post:
   *     summary: Démarrer une révision sans séance planifiée
   *     description: >
   *       Choisit le système Leitner de l'utilisateur qui a le plus de cartes dues, crée la séance du jour qui
   *       l'accueille et démarre le parcours. Répond 400 s'il n'y a aucune carte à réviser.
   *     tags: [AdaptiveRevisions]
   *     security:
   *       - bearerAuth: []
   *     requestBody:
   *       required: false
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               allocatedSeconds:
   *                 type: integer
   *                 minimum: 60
   *                 maximum: 14400
   *               chapterIsNew:
   *                 type: boolean
   *     responses:
   *       201:
   *         description: Parcours créé
   *       400:
   *         description: Aucune carte à réviser, ou données invalides
   *       401:
   *         description: Non authentifié
   *       500:
   *         description: Erreur serveur
   */
  router.post('/adaptive-revisions/now', authMiddleware, validators.startNow, validate, adaptiveRevision.startNow)

  /**
   * @swagger
   * /adaptive-revisions/open:
   *   get:
   *     summary: Lister les parcours ouverts (actifs ou en pause) de l'utilisateur
   *     description: Permet d'afficher « Reprendre ma révision » sur les séances qui ont déjà un parcours.
   *     tags: [AdaptiveRevisions]
   *     responses:
   *       200:
   *         description: Liste de { runId, revisionSessionId, status }, du plus récent au plus ancien
   *       401:
   *         description: Non authentifié
   *       500:
   *         description: Erreur serveur
   */
  // Déclarée avant /:runId : « open » ne doit pas être lu comme un identifiant de parcours.
  router.get('/adaptive-revisions/open', authMiddleware, adaptiveRevision.listOpen)

  /**
   * @swagger
   * /adaptive-revisions/{runId}:
   *   get:
   *     summary: Lire l'état d'un parcours (aucune décision recalculée)
   *     tags: [AdaptiveRevisions]
   *     parameters:
   *       - in: path
   *         name: runId
   *         required: true
   *         schema:
   *           type: integer
   *     responses:
   *       200:
   *         description: État du parcours (status, version, remainingSeconds, nextActivity)
   *       400:
   *         description: Identifiant invalide
   *       401:
   *         description: Non authentifié
   *       404:
   *         description: Parcours introuvable
   */
  router.get('/adaptive-revisions/:runId', authMiddleware, validators.byRun, validate, adaptiveRevision.get)

  /**
   * @swagger
   * /adaptive-revisions/{runId}/steps/{stepId}/events:
   *   post:
   *     summary: Signaler une action sur une étape et obtenir la suite
   *     description: >
   *       Rejouer un événement déjà appliqué retourne l'état courant sans le modifier. Terminer un exercice exige
   *       resultReference : l'identifiant d'un résultat réellement enregistré (jamais un score envoyé par le client).
   *     tags: [AdaptiveRevisions]
   *     parameters:
   *       - in: path
   *         name: runId
   *         required: true
   *         schema:
   *           type: integer
   *       - in: path
   *         name: stepId
   *         required: true
   *         schema:
   *           type: integer
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [event]
   *             properties:
   *               event:
   *                 type: string
   *                 enum: [start, complete, skip, fail, interrupt]
   *               expectedVersion:
   *                 type: integer
   *                 description: Version connue du client ; en cas d'écart, 409 avec l'état actuel.
   *               resultReference:
   *                 type: integer
   *                 description: Identifiant du TestResult, pour terminer une étape d'exercice.
   *     responses:
   *       200:
   *         description: État du parcours après l'événement
   *       400:
   *         description: Événement ou résultat invalide
   *       401:
   *         description: Non authentifié
   *       404:
   *         description: Parcours ou étape introuvable
   *       409:
   *         description: Transition impossible ou conflit de version (currentState contient l'état actuel)
   */
  router.post(
    '/adaptive-revisions/:runId/steps/:stepId/events',
    authMiddleware,
    validators.stepEvent,
    validate,
    adaptiveRevision.stepEvent
  )

  /**
   * @swagger
   * /adaptive-revisions/{runId}/heartbeat:
   *   post:
   *     summary: Signe de vie d'un écran de parcours ouvert
   *     description: |
   *       Repousse la mise en pause automatique pour inactivité (10 minutes par défaut) sans modifier la version du
   *       parcours. Renvoie la vue du parcours, mise en pause si l'inactivité était déjà dépassée.
   *     tags: [AdaptiveRevisions]
   *     parameters:
   *       - in: path
   *         name: runId
   *         required: true
   *         schema:
   *           type: integer
   *     responses:
   *       200:
   *         description: Vue du parcours
   *       404:
   *         description: Parcours introuvable ou d'un autre utilisateur
   *       500:
   *         description: Erreur serveur
   */
  router.post('/adaptive-revisions/:runId/heartbeat', authMiddleware, validators.byRun, validate, adaptiveRevision.heartbeat)

  /**
   * @swagger
   * /adaptive-revisions/{runId}/pause:
   *   post:
   *     summary: Mettre le parcours en pause (le temps actif est figé)
   *     tags: [AdaptiveRevisions]
   *     parameters:
   *       - in: path
   *         name: runId
   *         required: true
   *         schema:
   *           type: integer
   *     requestBody:
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               expectedVersion:
   *                 type: integer
   *     responses:
   *       200:
   *         description: Parcours en pause
   *       404:
   *         description: Parcours introuvable
   *       409:
   *         description: Transition impossible ou conflit de version
   */
  router.post('/adaptive-revisions/:runId/pause', authMiddleware, validators.transition, validate, adaptiveRevision.pause)

  /**
   * @swagger
   * /adaptive-revisions/{runId}/resume:
   *   post:
   *     summary: Reprendre un parcours en pause (ressources et droits revalidés)
   *     tags: [AdaptiveRevisions]
   *     parameters:
   *       - in: path
   *         name: runId
   *         required: true
   *         schema:
   *           type: integer
   *     requestBody:
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               expectedVersion:
   *                 type: integer
   *     responses:
   *       200:
   *         description: Parcours repris, avec la prochaine activité
   *       404:
   *         description: Parcours introuvable
   *       409:
   *         description: Transition impossible ou conflit de version
   */
  router.post('/adaptive-revisions/:runId/resume', authMiddleware, validators.transition, validate, adaptiveRevision.resume)

  /**
   * @swagger
   * /adaptive-revisions/{runId}/finish:
   *   post:
   *     summary: Clôturer le parcours (idempotent)
   *     tags: [AdaptiveRevisions]
   *     parameters:
   *       - in: path
   *         name: runId
   *         required: true
   *         schema:
   *           type: integer
   *     requestBody:
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               expectedVersion:
   *                 type: integer
   *               endReason:
   *                 type: string
   *                 enum: [user_finished, time_limit, no_activity]
   *     responses:
   *       200:
   *         description: Parcours clôturé
   *       400:
   *         description: Motif invalide
   *       404:
   *         description: Parcours introuvable
   *       409:
   *         description: Transition impossible ou conflit de version
   */
  router.post('/adaptive-revisions/:runId/finish', authMiddleware, validators.finish, validate, adaptiveRevision.finish)

  /**
   * @swagger
   * /adaptive-revisions/{runId}/abandon:
   *   post:
   *     summary: Abandonner le parcours sans effacer les résultats enregistrés (idempotent)
   *     tags: [AdaptiveRevisions]
   *     parameters:
   *       - in: path
   *         name: runId
   *         required: true
   *         schema:
   *           type: integer
   *     requestBody:
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             properties:
   *               expectedVersion:
   *                 type: integer
   *     responses:
   *       200:
   *         description: Parcours abandonné
   *       404:
   *         description: Parcours introuvable
   *       409:
   *         description: Transition impossible ou conflit de version
   */
  router.post('/adaptive-revisions/:runId/abandon', authMiddleware, validators.transition, validate, adaptiveRevision.abandon)

  /**
   * @swagger
   * /adaptive-revisions/{runId}/summary:
   *   get:
   *     summary: Bilan du parcours
   *     description: >
   *       Distingue l'effort accompli (durée active, cartes traitées, activités) de la réussite (rappel fiable,
   *       exercices). Le taux de rappel vaut null et sufficient false tant que l'échantillon est trop petit.
   *     tags: [AdaptiveRevisions]
   *     parameters:
   *       - in: path
   *         name: runId
   *         required: true
   *         schema:
   *           type: integer
   *     responses:
   *       200:
   *         description: Bilan (effort, success, activities, skippedActivities, mastery, remaining)
   *       401:
   *         description: Non authentifié
   *       404:
   *         description: Parcours introuvable
   */
  router.get('/adaptive-revisions/:runId/summary', authMiddleware, validators.byRun, validate, adaptiveRevision.summary)
}
