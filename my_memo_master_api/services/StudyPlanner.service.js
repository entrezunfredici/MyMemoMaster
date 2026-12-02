const dayjs = require('dayjs')
const { Op } = require('sequelize')
const {
  StudyPreference,
  RevisionSession,
  LeitnerCard,
  LeitnerReviewSession,
  ClassGroupUsers,
  CalendarEvent,
  EventOccurrence
} = require('../models')
const planningService = require('./Planning.service')
const DeadlineService = require('./Deadline.service')
const logger = require('../helpers/logger')

const DEFAULT_PREFERENCES = Object.freeze({
  days: [1, 2, 3, 4, 5, 6, 7],
  startTime: '18:00',
  endTime: '21:00',
  sessionMinutes: 30,
  maxPerDay: 1
})

const HORIZON_DAYS = 7
const DEFAULT_SECONDS_PER_CARD = 30
// Bornes du rythme observé : une session laissée ouverte ne doit pas fausser les propositions.
const MIN_SECONDS_PER_CARD = 5
const MAX_SECONDS_PER_CARD = 120
const MIN_SESSION_MINUTES = 10

const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
const toTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
const roundUp = (minutes, step) => Math.ceil(minutes / step) * step

/** Premier intervalle libre de `duration` minutes entre `from` et `to`, ou null. */
function findSlot(busy, from, to, duration) {
  let start = from
  for (const interval of [...busy].sort((a, b) => a.start - b.start)) {
    if (interval.start - start >= duration) break
    start = Math.max(start, interval.end)
  }
  return start + duration <= to ? { start, end: start + duration } : null
}

class StudyPlannerService {
  /**
   * Disponibilités de l'étudiant, ou les valeurs par défaut.
   *
   * @param {number} userId
   * @returns {Promise<{days: number[], startTime: string, endTime: string, sessionMinutes: number, maxPerDay: number}>}
   */
  async getPreferences(userId) {
    const row = await StudyPreference.findOne({ where: { userId } })
    if (!row) return { ...DEFAULT_PREFERENCES }
    const { days, startTime, endTime, sessionMinutes, maxPerDay } = row
    return { days, startTime, endTime, sessionMinutes, maxPerDay }
  }

  /**
   * Enregistre les disponibilités de l'étudiant.
   *
   * @param {number} userId
   * @param {object} data - { days, startTime, endTime, sessionMinutes, maxPerDay }, déjà validées
   * @returns {Promise<object>} Préférences enregistrées
   */
  async savePreferences(userId, { days, startTime, endTime, sessionMinutes, maxPerDay }) {
    const values = { days: [...new Set(days)].sort(), startTime, endTime, sessionMinutes, maxPerDay }
    const row = await StudyPreference.findOne({ where: { userId } })
    if (row) await row.update(values)
    else await StudyPreference.create({ ...values, userId })
    return values
  }

  /**
   * Propose des séances sur 7 jours : une séance par système ayant des cartes dues, placée dans un
   * créneau libre des disponibilités. Rien n'est enregistré.
   *
   * Priorité : examen le plus proche, puis nombre de cartes. Les séances déjà planifiées comptent dans
   * le maximum par jour et couvrent les cartes de leur système.
   *
   * @param {number} userId
   * @param {{date?: string, time?: string}} [now] - Date et heure locales de l'étudiant (YYYY-MM-DD, HH:MM)
   * @returns {Promise<{proposals: object[], unplacedCards: number}>}
   */
  async getProposals(userId, now = {}) {
    const today = dayjs(now.date || dayjs().format('YYYY-MM-DD'))
    const nowMinutes = toMinutes(now.time || dayjs().format('HH:mm'))
    const dates = Array.from({ length: HORIZON_DAYS }, (_, i) => today.add(i, 'day'))
    const range = [dates[0].format('YYYY-MM-DD'), dates[HORIZON_DAYS - 1].format('YYYY-MM-DD')]

    const [preferences, decks, sessions, courses, secondsPerCard, deadlines] = await Promise.all([
      this.getPreferences(userId),
      this._findDueCards(userId, today, dates[HORIZON_DAYS - 1]),
      RevisionSession.findAll({ where: { userId, date: { [Op.between]: range } } }),
      this._findCourses(userId, range),
      this._secondsPerCard(userId),
      this._findDeadlines(userId)
    ])

    const exams = planningService._examsBySubject(deadlines, range[0])
    const capacity = (minutes) => Math.max(1, Math.floor((minutes * 60) / secondsPerCard))
    const proposals = []

    dates.forEach((day) => {
      const date = day.format('YYYY-MM-DD')
      const daySessions = sessions.filter((s) => s.date === date)
      const busy = [...daySessions, ...courses.filter((c) => c.date === date)].map((s) => ({
        start: toMinutes(s.startTime),
        end: toMinutes(s.endTime)
      }))

      const planned = new Set()
      daySessions.forEach((s) => {
        const deck = decks.find((d) => d.idSystem === s.idSystem)
        if (!deck) return
        planned.add(deck.idSystem)
        deck.take(date, capacity(toMinutes(s.endTime) - toMinutes(s.startTime)))
      })

      if (!preferences.days.includes(day.day() || 7)) return

      let from = toMinutes(preferences.startTime)
      if (date === range[0]) from = Math.max(from, roundUp(nowMinutes, 15))

      const candidates = decks
        .filter((d) => !planned.has(d.idSystem) && d.countDue(date) > 0)
        .map((deck) => {
          const exam = exams.get(deck.subjectId)
          return { deck, exam: exam && exam.dueDate >= date ? exam : null }
        })
        .sort((a, b) => planningService._compareExams(a.exam, b.exam) || b.deck.countDue(date) - a.deck.countDue(date))

      let slots = preferences.maxPerDay - daySessions.length
      for (const { deck, exam } of candidates) {
        if (slots <= 0) break
        const cards = Math.min(deck.countDue(date), capacity(preferences.sessionMinutes))
        const needed = roundUp(Math.ceil((cards * secondsPerCard) / 60), 5)
        const duration = Math.min(preferences.sessionMinutes, Math.max(MIN_SESSION_MINUTES, needed))
        const slot = findSlot(busy, from, toMinutes(preferences.endTime), duration)
        if (!slot) continue

        deck.take(date, cards)
        busy.push(slot)
        slots -= 1
        proposals.push({
          date,
          startTime: toTime(slot.start),
          endTime: toTime(slot.end),
          idSystem: deck.idSystem,
          name: deck.name,
          cards,
          exam: exam ? { name: exam.name, dueDate: exam.dueDate } : null
        })
      }
    })

    proposals.sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
    const unplacedCards = decks.reduce((total, deck) => total + deck.countDue(range[1]), 0)
    return { proposals, unplacedCards }
  }

  /**
   * Cartes dues d'ici la fin de la fenêtre, groupées par système possédé. Une carte jamais révisée ou
   * en retard est due aujourd'hui.
   */
  async _findDueCards(userId, today, lastDay) {
    const { systems, boxes } = await planningService._resolveUserLeitner(userId)
    if (!boxes?.length) return []

    const cards = await LeitnerCard.findAll({
      where: {
        idBox: boxes.map((b) => b.idBox),
        [Op.or]: [{ next_review_at: null }, { next_review_at: { [Op.lte]: lastDay.endOf('day').toDate() } }]
      },
      attributes: ['idBox', 'next_review_at']
    })

    const todayStr = today.format('YYYY-MM-DD')
    const systemByBox = new Map(boxes.map((b) => [b.idBox, b.idSystem]))
    return systems
      .map((system) => {
        const pending = cards
          .filter((c) => systemByBox.get(c.idBox) === system.idSystem)
          .map((c) => {
            const due = c.next_review_at ? dayjs(c.next_review_at).format('YYYY-MM-DD') : todayStr
            return due < todayStr ? todayStr : due
          })
          .sort()
        return {
          idSystem: system.idSystem,
          subjectId: system.subjectId,
          name: system.name || `Système ${system.idSystem}`,
          countDue: (date) => pending.filter((due) => due <= date).length,
          // Retire les cartes les plus anciennes dues à cette date : elles sont couvertes par une séance.
          take: (date, count) => pending.splice(0, Math.min(count, pending.filter((due) => due <= date).length))
        }
      })
      .filter((deck) => deck.countDue(lastDay.format('YYYY-MM-DD')) > 0)
  }

  /** Cours des groupes de l'étudiant sur la période. */
  async _findCourses(userId, range) {
    const memberships = await ClassGroupUsers.findAll({ where: { userId } })
    if (memberships.length === 0) return []
    return EventOccurrence.findAll({
      where: { date: { [Op.between]: range } },
      include: [
        {
          model: CalendarEvent,
          as: 'calendarEvent',
          where: { classGroupId: memberships.map((m) => m.classGroupId) },
          attributes: []
        }
      ]
    })
  }

  /** Rythme moyen observé sur les sessions Leitner de l'étudiant, en secondes par carte. */
  async _secondsPerCard(userId) {
    const history = await LeitnerReviewSession.findAll({
      where: { userId },
      attributes: ['cardsReviewed', 'durationSeconds']
    })
    const usable = history.filter((s) => s.cardsReviewed > 0 && s.durationSeconds > 0)
    if (usable.length === 0) return DEFAULT_SECONDS_PER_CARD
    const seconds = usable.reduce((sum, s) => sum + s.durationSeconds, 0)
    const cards = usable.reduce((sum, s) => sum + s.cardsReviewed, 0)
    return Math.min(MAX_SECONDS_PER_CARD, Math.max(MIN_SECONDS_PER_CARD, seconds / cards))
  }

  async _findDeadlines(userId) {
    try {
      return await DeadlineService.findAll(userId)
    } catch (err) {
      // CHOIX: proposer sans priorité d'examen plutôt qu'échouer
      logger.warn(`StudyPlanner: échéances inaccessibles pour userId=${userId}: ${err?.message}`)
      return []
    }
  }
}

module.exports = new StudyPlannerService()
