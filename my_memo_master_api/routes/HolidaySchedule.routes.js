const express = require('express')
const holidaySchedule = require('../controllers/HolidaySchedule.controller')
const authMiddleware = require('../middlewares/Auth.middleware')
const requireRole = require('../middlewares/requireRole.middleware')
const validate = require('../middlewares/validate.middleware')
const validators = require('../validators/HolidaySchedule.validators')

const router = express.Router()

/**
 * @swagger
 * /holiday-schedules:
 *   get:
 *     summary: Lister les plannings de vacances visibles (officiels A/B/C et privés de l'établissement)
 *     tags: [HolidaySchedule]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Plannings récupérés.
 *       403:
 *         description: Accès refusé.
 *   post:
 *     summary: Créer un planning de vacances privé pour son établissement (gérant)
 *     tags: [HolidaySchedule]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, periods]
 *             properties:
 *               name:
 *                 type: string
 *               periods:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     label:
 *                       type: string
 *                     startDate:
 *                       type: string
 *                       format: date
 *                     endDate:
 *                       type: string
 *                       format: date
 *     responses:
 *       201:
 *         description: Planning créé.
 *       400:
 *         description: Données invalides.
 *       403:
 *         description: Aucun établissement associé.
 */
router.get('/', authMiddleware, requireRole(1, 4), holidaySchedule.findAll)

/**
 * @swagger
 * /holiday-schedules/mine:
 *   get:
 *     summary: Périodes de vacances à afficher dans le calendrier de l'utilisateur (établissements de ses groupes)
 *     tags: [HolidaySchedule]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: "Liste de périodes { label, startDate, endDate } (bornes incluses), triée."
 */
router.get('/mine', authMiddleware, holidaySchedule.findMine)
router.post('/', authMiddleware, requireRole(4), validators.create, validate, holidaySchedule.create)

/**
 * @swagger
 * /holiday-schedules/sync:
 *   post:
 *     summary: Synchroniser les plannings officiels depuis data.education.gouv.fr (admin plateforme)
 *     tags: [HolidaySchedule]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Plannings synchronisés.
 *       502:
 *         description: Au moins une zone n'a pas pu être synchronisée.
 */
router.post('/sync', authMiddleware, requireRole(1), holidaySchedule.sync)

/**
 * @swagger
 * /holiday-schedules/{id}:
 *   put:
 *     summary: Modifier un planning privé de son établissement
 *     tags: [HolidaySchedule]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Planning mis à jour.
 *       403:
 *         description: Planning officiel ou d'un autre établissement.
 *       404:
 *         description: Planning introuvable.
 *   delete:
 *     summary: Supprimer un planning privé de son établissement
 *     tags: [HolidaySchedule]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Planning supprimé.
 *       403:
 *         description: Planning officiel ou d'un autre établissement.
 *       404:
 *         description: Planning introuvable.
 *       409:
 *         description: Planning encore choisi par l'établissement.
 */
router.put('/:id', authMiddleware, requireRole(4), validators.update, validate, holidaySchedule.update)
router.delete('/:id', authMiddleware, requireRole(4), validators.byId, validate, holidaySchedule.destroy)

module.exports = (app) => {
  /**
   * @swagger
   * tags:
   *   name: HolidaySchedule
   *   description: Plannings de vacances (officiels par zone et privés par établissement)
   */
  app.use('/holiday-schedules', router)
}
