const dayjs = require('dayjs')
const { Op } = require('sequelize')
const { instance, RevisionSession, LeitnerSystem, Test, AdaptiveRevisionRun } = require('../models/index')

// Erreur attendue (409) : portée par le statusCode, traduite en réponse HTTP par le controller.
function httpError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode })
}

// Espace de noms du verrou consultatif PostgreSQL pris par utilisateur sur les écritures de créneaux.
const LOCK_NAMESPACE = 7101

// File d'attente en mémoire, par utilisateur : les écritures de créneaux d'un même processus passent l'une après l'autre.
// Indispensable sous SQLite en mémoire (une seule connexion partagée : deux transactions s'y entrelaceraient) et
// peu coûteux ailleurs ; entre plusieurs processus, c'est le verrou PostgreSQL qui prend le relais.
const userQueues = new Map()

const toMinutes = (time) => Number(String(time).slice(0, 2)) * 60 + Number(String(time).slice(3, 5))

const include = [
  { model: LeitnerSystem, as: 'leitnerSystem', attributes: ['idSystem', 'name'] },
  { model: Test, as: 'test', attributes: ['testId', 'name'] }
]

class RevisionSessionService {
  /**
   * Liste toutes les séances de révision de l'utilisateur, triées par date et heure.
   *
   * @param {number} userId
   * @returns {Promise<RevisionSession[]>}
   */
  async findAll(userId) {
    return RevisionSession.findAll({
      where: { userId },
      include,
      order: [
        ['date', 'ASC'],
        ['startTime', 'ASC']
      ]
    })
  }

  /**
   * Retourne les séances du jour courant.
   *
   * @param {number} userId
   * @returns {Promise<RevisionSession[]>}
   */
  async findToday(userId) {
    const today = dayjs().format('YYYY-MM-DD')
    return RevisionSession.findAll({
      where: { userId, date: today },
      include,
      order: [['startTime', 'ASC']]
    })
  }

  /**
   * Récupère une séance par ID en vérifiant le propriétaire.
   *
   * @param {number} id
   * @param {number} userId
   * @returns {Promise<RevisionSession|null>}
   */
  async findOne(id, userId) {
    return RevisionSession.findOne({ where: { id, userId }, include })
  }

  /**
   * Crée une nouvelle séance de révision pour l'utilisateur.
   *
   * @param {number} userId
   * @param {object} data - { name, description, date, startTime, endTime, idSystem?, idTest? }
   * @returns {Promise<RevisionSession>}
   */
  async create(userId, data) {
    return this.withUserLock(userId, async (transaction) => {
      await this._assertNoOverlap(userId, data, null, transaction)
      return RevisionSession.create({ ...data, userId }, { transaction })
    })
  }

  /**
   * Exécute `work` dans une transaction qui sérialise les écritures de créneaux d'un même utilisateur, de sorte que
   * le contrôle de chevauchement et l'insertion ne puissent pas s'entrelacer (I07, I14) : une file en mémoire dans le
   * processus, et, sous PostgreSQL, un verrou consultatif de transaction (`pg_advisory_xact_lock`) entre processus
   * (plusieurs réplicas de l'API). Le verrou PostgreSQL n'a pas été exécuté sur une vraie base dans ce lot.
   *
   * Limite connue : ce verrou protège contre les écritures de séances de l'utilisateur, pas contre l'ajout d'un
   * cours dans un calendrier de groupe pendant la transaction ; l'occupation y est relue juste avant l'insertion.
   *
   * @template T
   * @param {number} userId
   * @param {(transaction: object) => Promise<T>} work
   * @returns {Promise<T>}
   */
  async withUserLock(userId, work) {
    const previous = userQueues.get(userId) || Promise.resolve()
    const run = previous.then(() =>
      instance.transaction(async (transaction) => {
        if (instance.getDialect() === 'postgres') {
          await instance.query('SELECT pg_advisory_xact_lock(:namespace, :userId)', {
            replacements: { namespace: LOCK_NAMESPACE, userId },
            transaction
          })
        }
        return work(transaction)
      })
    )
    // La file continue même si cette écriture échoue ; elle est vidée quand plus rien n'attend.
    const tail = run.catch(() => {})
    userQueues.set(userId, tail)
    tail.then(() => {
      if (userQueues.get(userId) === tail) userQueues.delete(userId)
    })
    return run
  }

  /**
   * Refuse un créneau qui en chevauche un autre de l'utilisateur (RM-04). Les intervalles sont demi-ouverts :
   * deux séances contiguës (fin 18:30, début 18:30) ne se chevauchent pas. Une séance déjà faite occupe son créneau.
   * Seules les autres séances de révision de l'utilisateur sont contrôlées ici ; les cours de ses groupes ne
   * bloquent pas une séance saisie à la main (le planificateur, lui, les évite).
   *
   * @param {number} userId
   * @param {{date: string, startTime: string, endTime: string}} slot
   * @param {number} [excludeId] - séance en cours de modification, ignorée
   * @param {object} [transaction] - transaction du verrou (voir `withUserLock`)
   * @throws {Error} 409 si le créneau en chevauche un autre
   */
  async _assertNoOverlap(userId, { date, startTime, endTime }, excludeId = null, transaction = undefined) {
    const sameDay = (await RevisionSession.findAll({ where: { userId, date }, transaction })) || []
    const start = toMinutes(startTime)
    const end = toMinutes(endTime)
    const clash = sameDay.find(
      (other) => other.id !== excludeId && start < toMinutes(other.endTime) && end > toMinutes(other.startTime)
    )
    if (clash) {
      throw httpError(
        409,
        `Ce créneau chevauche la séance « ${clash.name} » (${String(clash.startTime).slice(0, 5)}–${String(clash.endTime).slice(0, 5)}).`
      )
    }
  }

  /**
   * Met à jour une séance. Seul le propriétaire peut modifier.
   *
   * @param {number} id
   * @param {number} userId
   * @param {object} data
   * @returns {Promise<RevisionSession|null>} null si introuvable ou non propriétaire
   */
  async update(id, userId, data) {
    return this.withUserLock(userId, async (transaction) => {
      const session = await RevisionSession.findOne({ where: { id, userId }, transaction })
      if (!session) return null
      // Contrôle sur le créneau résultant, uniquement si la date ou les heures changent.
      if (['date', 'startTime', 'endTime'].some((field) => data[field] !== undefined)) {
        await this._assertNoOverlap(
          userId,
          {
            date: data.date ?? session.date,
            startTime: data.startTime ?? session.startTime,
            endTime: data.endTime ?? session.endTime
          },
          session.id,
          transaction
        )
      }
      await session.update(data, { transaction })
      return session.reload({ include, transaction })
    })
  }

  /**
   * Bascule l'état terminé/non-terminé d'une séance.
   *
   * @param {number} id
   * @param {number} userId
   * @param {boolean} isDone
   * @returns {Promise<RevisionSession|null>} null si introuvable ou non propriétaire
   */
  async markDone(id, userId, isDone) {
    const session = await RevisionSession.findOne({ where: { id, userId } })
    if (!session) return null
    await session.update({ isDone })
    return session.reload({ include })
  }

  /**
   * Supprime une séance. Seul le propriétaire peut supprimer.
   *
   * @param {number} id
   * @param {number} userId
   * @returns {Promise<boolean>} false si introuvable ou non propriétaire
   */
  async delete(id, userId) {
    const session = await RevisionSession.findOne({ where: { id, userId } })
    if (!session) return false
    await session.destroy()
    return true
  }

  /**
   * Valide automatiquement (isDone = true) les séances planifiées du jour qui
   * correspondent à une pratique réelle qui vient d'avoir lieu — ferme la boucle
   * entre « prévu » (RevisionSession, coché manuellement jusqu'ici) et « fait »
   * (session Leitner menée à son terme, ou exercice soumis), sur demande
   * explicite de l'utilisateur (2026-09-04). Ne touche jamais une séance déjà
   * marquée faite, ni une séance planifiée à une autre date (une pratique
   * aujourd'hui ne rattrape pas un créneau en retard, pour rester prévisible).
   * Ne touche pas non plus un créneau dont un parcours de révision adaptative est ouvert (actif ou en pause) :
   * une activité du parcours n'en est pas la dernière étape, c'est la clôture du parcours qui valide le créneau, par
   * identifiant (AdaptiveRevision.service#finishRun, C-07.07).
   *
   * @param {object} params
   * @param {number} params.userId
   * @param {number} [params.idSystem] - système Leitner dont une session vient d'être menée à son terme
   * @param {number} [params.idTest] - test dont un résultat vient d'être soumis
   * @returns {Promise<number>} nombre de séances validées
   */
  async validateMatchingSessions({ userId, idSystem, idTest }) {
    if (!idSystem && !idTest) return 0

    const today = dayjs().format('YYYY-MM-DD')
    // CHOIX: exclure par identifiant les créneaux ayant un parcours ouvert, plutôt qu'un filtre par système ou série
    // RAISON: plusieurs créneaux peuvent partager un système ; seuls ceux couverts par un parcours attendent sa clôture,
    // les autres gardent le comportement historique (spec §10.4, mode libre préservé).
    const openRuns = await AdaptiveRevisionRun.findAll({
      attributes: ['revisionSessionId'],
      where: { userId, status: ['active', 'paused'], revisionSessionId: { [Op.ne]: null } },
      raw: true
    })
    const guardedIds = openRuns.map((run) => run.revisionSessionId)
    const [count] = await RevisionSession.update(
      { isDone: true },
      {
        where: {
          userId,
          date: today,
          isDone: false,
          ...(idSystem ? { idSystem } : {}),
          ...(idTest ? { idTest } : {}),
          ...(guardedIds.length > 0 ? { id: { [Op.notIn]: guardedIds } } : {})
        }
      }
    )
    return count
  }
}

module.exports = new RevisionSessionService()
