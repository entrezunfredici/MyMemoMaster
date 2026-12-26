const dayjs = require('dayjs')
const { Op } = require('sequelize')
const { RevisionSession, LeitnerSystem, LeitnerBox, LeitnerCard } = require('../models')
const DeadlineService = require('./Deadline.service')
const logger = require('../helpers/logger')
const { inZone, dayString } = require('../helpers/badges/zone')
const { getUserZone } = require('../helpers/userZone')

// Fenêtre dans laquelle une échéance rend les cartes de sa matière prioritaires.
const EXAM_HORIZON_DAYS = 14

// Heure d'une échéance au format HH:MM (la colonne TIME renvoie HH:MM:SS), ou null si elle n'en a pas.
const toHourMinute = (time) => (time ? String(time).slice(0, 5) : null)

/**
 * Compare deux échéances par urgence : la plus proche d'abord, un DS avant le reste à date égale.
 * Une échéance absente passe après toute échéance.
 */
function compareExams(a, b) {
  if (!a || !b) return Number(!a) - Number(!b)
  return a.daysUntil - b.daysUntil || Number(b.type === 'ds') - Number(a.type === 'ds')
}

class PlanningService {
  /** Ordre d'urgence entre deux examens, partagé avec la proposition de séances. */
  _compareExams(a, b) {
    return compareExams(a, b)
  }

  /**
   * Retient, par matière, l'échéance la plus urgente de la fenêtre d'examen.
   * La matière vient de l'exercice associé à l'échéance : sans exercice, l'échéance est ignorée.
   * Vue « du jour » (priorités) : le planificateur, lui, résout l'échéance jour par jour (voir `_examsListBySubject`).
   *
   * @param {object[]} deadlines - Échéances visibles par l'utilisateur
   * @param {string} todayStr - Date du jour (YYYY-MM-DD)
   * @returns {Map<number, {name: string, type: string, dueDate: string, daysUntil: number}>}
   */
  _examsBySubject(deadlines, todayStr) {
    const exams = new Map()
    deadlines.forEach((dl) => {
      const subjectId = dl.test?.subjectId
      if (!subjectId || dl.dueDate < todayStr) return
      const daysUntil = dayjs(dl.dueDate).diff(dayjs(todayStr), 'day')
      if (daysUntil > EXAM_HORIZON_DAYS) return
      const exam = { name: dl.name, type: dl.type, dueDate: dl.dueDate, dueTime: toHourMinute(dl.dueTime), daysUntil }
      if (compareExams(exam, exams.get(subjectId)) < 0) exams.set(subjectId, exam)
    })
    return exams
  }

  /**
   * Toutes les échéances rattachées à une matière (via leur exercice), triées par date puis heure.
   * Contrairement à `_examsBySubject`, aucune n'est écartée : à chaque jour proposé, `_examFor` retient la
   * prochaine échéance encore utile, de sorte qu'un examen passé laisse la place au suivant.
   *
   * @param {object[]} deadlines - Échéances visibles par l'utilisateur
   * @returns {Map<number, Array<{name: string, type: string, dueDate: string, dueTime: string|null}>>}
   */
  _examsListBySubject(deadlines) {
    const bySubject = new Map()
    deadlines.forEach((dl) => {
      const subjectId = dl.test?.subjectId
      if (!subjectId) return
      const list = bySubject.get(subjectId) || []
      list.push({ name: dl.name, type: dl.type, dueDate: dl.dueDate, dueTime: toHourMinute(dl.dueTime) })
      bySubject.set(subjectId, list)
    })
    bySubject.forEach((list) => list.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || (a.dueTime || '').localeCompare(b.dueTime || '')))
    return bySubject
  }

  /**
   * Prochaine échéance pour laquelle une séance proposée le `date` donné est une préparation, ou null.
   * - Elle doit tomber dans la fenêtre d'examen (14 jours) à partir de ce jour.
   * - Le jour même, seule une échéance avec une heure compte, et la séance devra se terminer avant elle ;
   *   une échéance sans heure est supposée à prendre en compte la veille au plus tard (décision D04).
   *
   * @param {Array<object>|undefined} exams - Liste triée d'une matière (voir `_examsListBySubject`)
   * @param {string} date - Jour de la séance (YYYY-MM-DD)
   * @returns {{name: string, type: string, dueDate: string, dueTime: string|null, daysUntil: number}|null}
   */
  _examFor(exams, date) {
    const exam = (exams || []).find((e) => e.dueDate > date || (e.dueDate === date && e.dueTime))
    if (!exam) return null
    const daysUntil = dayjs(exam.dueDate).diff(dayjs(date), 'day')
    return daysUntil > EXAM_HORIZON_DAYS ? null : { ...exam, daysUntil }
  }

  /**
   * Résout les IDs de boîtes appartenant à l'utilisateur.
   *
   * @param {number} userId
   * @returns {Promise<{systemIds: number[], boxIds: number[], systems: object[]}>}
   */
  async _resolveUserLeitner(userId) {
    const systems = await LeitnerSystem.findAll({
      where: { idUser: userId },
      attributes: ['idSystem', 'name', 'subjectId']
    })
    const systemIds = systems.map((s) => s.idSystem)
    if (systemIds.length === 0) return { systemIds: [], boxIds: [], systems }

    const boxes = await LeitnerBox.findAll({
      where: { idSystem: systemIds },
      attributes: ['idBox', 'idSystem', 'level', 'intervall']
    })
    const boxIds = boxes.map((b) => b.idBox)
    return { systemIds, boxIds, systems, boxes }
  }

  /**
   * Calcule la charge de révision quotidienne sur N jours à partir d'aujourd'hui.
   * Agrège sessions, échéances et cartes Leitner dues par jour.
   *
   * @param {number} userId
   * @param {number} days - Nombre de jours (1-90)
   * @returns {Promise<Array<{date: string, cardsDue: number, sessions: number, deadlines: number, loadScore: number}>>}
   */
  async getLoad(userId, days) {
    const zone = await getUserZone(userId)
    const today = inZone(new Date(), zone).startOf('day')
    const endDate = today.add(days - 1, 'day')
    const todayStr = today.format('YYYY-MM-DD')
    const endStr = endDate.format('YYYY-MM-DD')

    // Sessions de révision dans la plage
    const sessions = await RevisionSession.findAll({
      where: { userId, date: { [Op.between]: [todayStr, endStr] } },
      attributes: ['date']
    })
    const sessionsByDay = {}
    sessions.forEach((s) => {
      sessionsByDay[s.date] = (sessionsByDay[s.date] || 0) + 1
    })

    // Cartes Leitner dues dans la plage + cartes en retard (ajoutées à aujourd'hui)
    const cardsByDay = {}
    const { boxIds } = await this._resolveUserLeitner(userId)

    if (boxIds.length > 0) {
      const dueCards = await LeitnerCard.findAll({
        where: {
          idBox: boxIds,
          next_review_at: { [Op.between]: [today.toDate(), endDate.endOf('day').toDate()] }
        },
        attributes: ['next_review_at']
      })
      dueCards.forEach((c) => {
        const key = dayString(c.next_review_at, zone)
        cardsByDay[key] = (cardsByDay[key] || 0) + 1
      })

      // Cartes en retard ou jamais révisées — comptées sur aujourd'hui
      const overdueCount = await LeitnerCard.count({
        where: {
          idBox: boxIds,
          [Op.or]: [{ next_review_at: { [Op.lt]: today.toDate() } }, { next_review_at: null }]
        }
      })
      if (overdueCount > 0) cardsByDay[todayStr] = (cardsByDay[todayStr] || 0) + overdueCount
    }

    // Échéances de l'utilisateur (via groupes)
    const deadlinesByDay = {}
    try {
      const allDeadlines = await DeadlineService.findAll(userId)
      allDeadlines.forEach((dl) => {
        if (dl.dueDate >= todayStr && dl.dueDate <= endStr) {
          deadlinesByDay[dl.dueDate] = (deadlinesByDay[dl.dueDate] || 0) + 1
        }
      })
    } catch (err) {
      // CHOIX: erreur de résolution des échéances non-bloquante
      // RAISON: un étudiant sans groupe ne doit pas voir l'endpoint échouer
      logger.warn(`Planning.getLoad: impossible de charger les échéances pour userId=${userId}: ${err?.message}`)
    }

    // Construction du tableau journalier
    const result = []
    for (let i = 0; i < days; i++) {
      const date = today.add(i, 'day').format('YYYY-MM-DD')
      const cardsDue = cardsByDay[date] || 0
      const sessionCount = sessionsByDay[date] || 0
      const deadlineCount = deadlinesByDay[date] || 0
      // CHOIX: score pondéré deadlines(5) > sessions(3) > cartes(1)
      // RAISON: une échéance manquée a un impact plus fort qu'une carte non révisée
      const loadScore = cardsDue + sessionCount * 3 + deadlineCount * 5
      result.push({ date, cardsDue, sessions: sessionCount, deadlines: deadlineCount, loadScore })
    }
    return result
  }

  /**
   * Retourne une liste priorisée des tâches de révision de l'utilisateur.
   * Les items sont classés en trois catégories : overdue, today, upcoming (7 j).
   * Les cartes dont la matière a une échéance proche passent en tête des cartes dues
   * et portent cette échéance dans `exam`.
   *
   * @param {number} userId
   * @returns {Promise<{overdue: Array, today: Array, upcoming: Array}>}
   */
  async getPriorities(userId) {
    // Jours calendaires dans le fuseau de l'étudiant (A15) ; le fuseau du serveur à défaut.
    const zone = await getUserZone(userId)
    const nowDate = new Date()
    const todayStr = dayString(nowDate, zone)
    const in7DaysStr = dayjs(todayStr).add(7, 'day').format('YYYY-MM-DD')
    const tomorrowStr = dayjs(todayStr).add(1, 'day').format('YYYY-MM-DD')

    const overdue = []
    const todayItems = []
    const upcoming = []

    // ── Échéances ─────────────────────────────────────────────────────────────
    let exams = new Map()
    try {
      const allDeadlines = await DeadlineService.findAll(userId)
      exams = this._examsBySubject(allDeadlines, todayStr)
      allDeadlines.forEach((dl) => {
        const entry = { type: 'deadline', id: dl.id, name: dl.name, dueDate: dl.dueDate, dueTime: dl.dueTime || null }
        if (dl.dueDate < todayStr) {
          overdue.push({ ...entry, daysOverdue: dayjs(todayStr).diff(dayjs(dl.dueDate), 'day') })
        } else if (dl.dueDate === todayStr) {
          todayItems.push(entry)
        } else if (dl.dueDate <= in7DaysStr) {
          upcoming.push({ ...entry, daysUntil: dayjs(dl.dueDate).diff(dayjs(todayStr), 'day') })
        }
      })
    } catch (err) {
      logger.warn(`Planning.getPriorities: échéances inaccessibles pour userId=${userId}: ${err?.message}`)
    }

    // Une séance déjà faite n'est plus une tâche : elle ne figure ni aujourd'hui, ni à venir.
    // ── Sessions de révision aujourd'hui ──────────────────────────────────────
    const todaySessions = await RevisionSession.findAll({
      where: { userId, date: todayStr, isDone: false },
      order: [['startTime', 'ASC']]
    })
    todaySessions.forEach((s) => {
      todayItems.push({ type: 'revision_session', id: s.id, name: s.name, startTime: s.startTime, endTime: s.endTime })
    })

    // ── Sessions à venir (J+1 à J+7) ─────────────────────────────────────────
    const upcomingSessions = await RevisionSession.findAll({
      where: { userId, date: { [Op.between]: [tomorrowStr, in7DaysStr] }, isDone: false },
      order: [['date', 'ASC'], ['startTime', 'ASC']]
    })
    upcomingSessions.forEach((s) => {
      upcoming.push({
        type: 'revision_session',
        id: s.id,
        name: s.name,
        date: s.date,
        startTime: s.startTime,
        daysUntil: dayjs(s.date).diff(dayjs(todayStr), 'day')
      })
    })

    // ── Cartes Leitner dues ou en retard (groupées par système) ───────────────
    const { systems, boxes } = await this._resolveUserLeitner(userId)
    if (systems && systems.length > 0 && boxes && boxes.length > 0) {
      for (const system of systems) {
        const systemBoxIds = boxes.filter((b) => b.idSystem === system.idSystem).map((b) => b.idBox)
        if (systemBoxIds.length === 0) continue
        const count = await LeitnerCard.count({
          where: {
            idBox: systemBoxIds,
            [Op.or]: [{ next_review_at: { [Op.lte]: nowDate } }, { next_review_at: null }]
          }
        })
        if (count > 0) {
          todayItems.push({
            type: 'leitner',
            systemId: system.idSystem,
            name: system.name || `Système ${system.idSystem}`,
            cardsDue: count,
            exam: exams.get(system.subjectId) || null
          })
        }
      }
    }

    // Tri : deadlines en tête de "today", puis sessions, puis cartes.
    // Les cartes sont départagées par urgence d'examen, puis par nombre de cartes dues.
    const typePriority = { deadline: 0, revision_session: 1, leitner: 2 }
    todayItems.sort((a, b) => {
      const byType = (typePriority[a.type] ?? 3) - (typePriority[b.type] ?? 3)
      if (byType !== 0 || a.type !== 'leitner') return byType
      return compareExams(a.exam, b.exam) || b.cardsDue - a.cardsDue
    })
    upcoming.sort((a, b) => (a.daysUntil ?? 0) - (b.daysUntil ?? 0))

    return { overdue, today: todayItems, upcoming }
  }
}

module.exports = new PlanningService()
