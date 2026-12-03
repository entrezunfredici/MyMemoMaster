const express = require('express')
const router = express.Router()
const leitnerCardController = require('../controllers/LeitnerCard.controller')
const authMiddleware = require('../middlewares/Auth.middleware')
const validate = require('../middlewares/validate.middleware')
const leitnerCardValidators = require('../validators/LeitnerCard.validators')

/**
 * @swagger
 * /leitnercards/due/{systemId}:
 *   get:
 *     summary: Obtenir les cartes à réviser pour un système Leitner
 *     tags: [LeitnerCards]
 *     parameters:
 *       - in: path
 *         name: systemId
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID du système Leitner
 *     responses:
 *       200:
 *         description: Liste des cartes dont la date de révision est atteinte ou dépassée.
 *       500:
 *         description: Erreur serveur.
 */
router.get('/due/:systemId', authMiddleware, leitnerCardController.getDueCards)

router.get('/system/:systemId', authMiddleware, leitnerCardController.getCardsBySystemId)

/**
 * @swagger
 * /leitnercards/leitnerboxes/{leitnerboxid}:
 *   get:
 *     summary: Obtenir toutes les cartes liées à une boîte de Leitner
 *     tags: [LeitnerCards]
 *     parameters:
 *       - in: path
 *         name: leitnerboxid
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID de la boîte de Leitner
 *     responses:
 *       200:
 *         description: Liste des cartes de la boîte.
 *       404:
 *         description: Boîte introuvable.
 *       500:
 *         description: Erreur serveur.
 */
router.get('/leitnerboxes/:leitnerboxid', authMiddleware, leitnerCardController.getCardsByBoxId)

/**
 * @swagger
 * /leitnercards/{id}:
 *   get:
 *     summary: Obtenir une carte de Leitner par ID
 *     tags: [LeitnerCards]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID de la carte
 *     responses:
 *       200:
 *         description: Carte récupérée avec succès.
 *       404:
 *         description: Carte introuvable.
 *       500:
 *         description: Erreur serveur.
 */
router.get('/:id', authMiddleware, leitnerCardController.getCardById)

/**
 * @swagger
 * /leitnercards:
 *   post:
 *     summary: Ajouter une carte de Leitner
 *     tags: [LeitnerCards]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               idQuestion:
 *                 type: integer
 *                 example: 1
 *     responses:
 *       201:
 *         description: Flash card créée avec succès.
 *       500:
 *         description: Erreur serveur.
 */
router.post(
  '/',
  authMiddleware,
  leitnerCardValidators.addCard,
  validate,
  leitnerCardController.addCard
)

/**
 * @swagger
 * /leitnercards/{id}:
 *   put:
 *     summary: Modifier une carte de Leitner
 *     tags: [LeitnerCards]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID de la carte
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               idQuestion:
 *                 type: integer
 *                 example: 2
 *               idBox:
 *                 type: integer
 *                 example: 3
 *               mindMapNodeId:
 *                 type: string
 *                 nullable: true
 *                 description: Nœud de carte mentale lié (null pour retirer le lien, absent pour ne pas le modifier)
 *     responses:
 *       200:
 *         description: Carte mise à jour avec succès.
 *       404:
 *         description: Carte introuvable.
 *       500:
 *         description: Erreur serveur.
 */
router.put(
  '/:id',
  authMiddleware,
  leitnerCardValidators.updateCard,
  validate,
  leitnerCardController.updateCard
)

/**
 * @swagger
 * /leitnercards/response:
 *   post:
 *     summary: Corriger une réponse par comparaison sémantique IA
 *     tags: [LeitnerCards]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [cardId, studentAnswer]
 *             properties:
 *               cardId:
 *                 type: integer
 *                 example: 1
 *               studentAnswer:
 *                 type: string
 *                 example: "La photosynthèse est le processus par lequel les plantes produisent de l'énergie."
 *               runId:
 *                 type: integer
 *                 description: >
 *                   Facultatif. Parcours de révision adaptative auquel rattacher la réponse (journal de tentatives
 *                   qui alimente le taux de rappel). Le parcours doit appartenir à l'utilisateur, être actif et avoir
 *                   un rappel en cours ; la réponse est refusée avant toute correction sinon. Sans runId, aucun changement.
 *     responses:
 *       200:
 *         description: Résultat de la correction avec mise à jour Leitner.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 correction:
 *                   type: string
 *                 score:
 *                   type: number
 *                 explanation:
 *                   type: string
 *                 decision_zone:
 *                   type: string
 *                   enum: [high, low, inversion]
 *       400:
 *         description: Données invalides, ou (avec runId) carte hors du système ou du bloc du parcours.
 *       404:
 *         description: Carte introuvable ou aucune réponse correcte définie, ou (avec runId) parcours introuvable.
 *       409:
 *         description: Avec runId, parcours inactif ou aucun rappel en cours.
 *       500:
 *         description: Erreur serveur.
 */
router.post(
  '/response',
  authMiddleware,
  leitnerCardValidators.correctResponse,
  validate,
  leitnerCardController.correctResponse
)

/**
 * @swagger
 * /leitnercards/{id}:
 *   delete:
 *     summary: Supprimer une carte de Leitner
 *     tags: [LeitnerCards]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *         description: ID de la carte
 *     responses:
 *       200:
 *         description: Carte supprimée avec succès.
 *       404:
 *         description: Carte introuvable.
 *       500:
 *         description: Erreur serveur.
 */
router.delete('/:id', authMiddleware, leitnerCardController.deleteCard)

module.exports = (app) => {
  /**
   * @swagger
   * tags:
   *   name: LeitnerCards
   *   description: Gestion des cartes de Leitner
   */
  app.use('/leitnercards', router)
}
