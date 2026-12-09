const express = require('express')
const router = express.Router()
const authMiddleware = require('../middlewares/Auth.middleware')
const validate = require('../middlewares/validate.middleware')
const planningValidators = require('../validators/Planning.validators')
const planning = require('../controllers/Planning.controller')

module.exports = (v1) => {
  v1.use('/planning', router)

  /**
   * @swagger
   * tags:
   *   name: Planning
   *   description: Calcul de charge de révision et priorisation des tâches
   */

  /**
   * @swagger
   * /planning/load:
   *   get:
   *     summary: Charge de révision quotidienne sur N jours
   *     tags: [Planning]
   *     parameters:
   *       - in: query
   *         name: days
   *         schema:
   *           type: integer
   *           minimum: 1
   *           maximum: 90
   *           default: 14
   *         description: Nombre de jours à calculer (défaut 14)
   *     responses:
   *       200:
   *         description: Tableau de charge journalière (cardsDue, sessions, deadlines, loadScore)
   *       400:
   *         description: Paramètre invalide
   *       401:
   *         description: Non authentifié
   *       500:
   *         description: Erreur serveur
   */
  router.get('/load', authMiddleware, planningValidators.getLoad, validate, planning.getLoad)

  /**
   * @swagger
   * /planning/priorities:
   *   get:
   *     summary: Liste priorisée des tâches de révision
   *     tags: [Planning]
   *     description: >
   *       Retourne les tâches classées en overdue, today et upcoming (7 jours).
   *       Les items leitner sont triés par urgence d'examen (échéance à 14 jours au plus,
   *       reliée à la matière du système par son exercice) et portent
   *       exam = {name, type, dueDate, daysUntil} ou null.
   *     responses:
   *       200:
   *         description: Objet {overdue, today, upcoming} avec les tâches priorisées
   *       401:
   *         description: Non authentifié
   *       500:
   *         description: Erreur serveur
   */
  router.get('/priorities', authMiddleware, planning.getPriorities)

  /**
   * @swagger
   * /planning/preferences:
   *   get:
   *     summary: Disponibilités de l'étudiant (valeurs par défaut si jamais enregistrées)
   *     tags: [Planning]
   *     responses:
   *       200:
   *         description: Objet {days, startTime, endTime, sessionMinutes, maxPerDay}
   *       401:
   *         description: Non authentifié
   *       500:
   *         description: Erreur serveur
   *   put:
   *     summary: Enregistrer les disponibilités
   *     tags: [Planning]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [days, startTime, endTime, sessionMinutes, maxPerDay]
   *             properties:
   *               days:
   *                 type: array
   *                 items: { type: integer, minimum: 1, maximum: 7 }
   *                 description: 1 = lundi, 7 = dimanche
   *               startTime: { type: string, example: "18:00" }
   *               endTime: { type: string, example: "21:00" }
   *               sessionMinutes: { type: integer, minimum: 10, maximum: 180 }
   *               maxPerDay: { type: integer, minimum: 1, maximum: 4 }
   *     responses:
   *       200:
   *         description: Disponibilités enregistrées
   *       400:
   *         description: Valeurs invalides
   *       401:
   *         description: Non authentifié
   *       500:
   *         description: Erreur serveur
   */
  router.get('/preferences', authMiddleware, planning.getPreferences)
  router.put('/preferences', authMiddleware, planningValidators.savePreferences, validate, planning.savePreferences)

  /**
   * @swagger
   * /planning/proposals:
   *   get:
   *     summary: Propositions de séances de révision sur 7 jours (rien n'est enregistré)
   *     tags: [Planning]
   *     parameters:
   *       - in: query
   *         name: date
   *         schema: { type: string, example: "2026-11-30" }
   *         description: Date locale de l'étudiant (défaut, date du serveur)
   *       - in: query
   *         name: time
   *         schema: { type: string, example: "17:45" }
   *         description: Heure locale de l'étudiant (défaut, heure du serveur)
   *       - in: query
   *         name: timeZone
   *         schema: { type: string, example: "Europe/Paris" }
   *         description: >
   *           Fuseau IANA de l'étudiant. Ignoré si un fuseau est déjà enregistré dans ses réglages de gamification
   *           (le serveur utilise alors sa propre horloge dans ce fuseau, et ignore date et time).
   *     responses:
   *       200:
   *         description: Objet {proposals, unplacedCards, deferredCards}
   *       400:
   *         description: Paramètre invalide
   *       401:
   *         description: Non authentifié
   *       500:
   *         description: Erreur serveur
   */
  router.get('/proposals', authMiddleware, planningValidators.getProposals, validate, planning.getProposals)

  /**
   * @swagger
   * /planning/confirm:
   *   post:
   *     summary: Confirme des propositions d'un aperçu (tout ou rien, idempotent)
   *     description: >
   *       Crée en une transaction toutes les séances choisies, ou aucune. L'utilisateur vient de la session. Le serveur relit les
   *       créneaux dans l'aperçu signé (`planId`), puis revalide droits, disponibilités, plafond journalier, séances et
   *       cours existants. Un même `idempotencyKey` avec le même contenu renvoie le résultat précédent (200) ; avec un autre
   *       contenu, 409.
   *     tags: [Planning]
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [planId, selectedProposalIds, idempotencyKey]
   *             properties:
   *               planId: { type: string, description: "Aperçu signé renvoyé par GET /planning/proposals" }
   *               selectedProposalIds: { type: array, items: { type: string }, example: ["p1", "p3"] }
   *               idempotencyKey: { type: string, example: "7f6c1b0e-0c53-4c3e-9d6e-2a5b1f0d9a11" }
   *     responses:
   *       201:
   *         description: Séances créées. Objet {sessions, replayed:false}
   *       200:
   *         description: Renvoi d'une confirmation déjà enregistrée. Objet {sessions, replayed:true}
   *       400:
   *         description: Requête invalide, aperçu invalide ou sélection inconnue
   *       401:
   *         description: Non authentifié
   *       409:
   *         description: Aperçu expiré, clé réutilisée pour un autre contenu, ou plan devenu inapplicable (`conflicts` détaille chaque créneau)
   *       500:
   *         description: Erreur serveur
   */
  router.post('/confirm', authMiddleware, planningValidators.confirm, validate, planning.confirm)
}
