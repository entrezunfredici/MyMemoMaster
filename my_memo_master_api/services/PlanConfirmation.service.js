const crypto = require('crypto')
const dayjs = require('dayjs')
const { Op } = require('sequelize')
const { RevisionSession, LeitnerSystem, PlanConfirmation } = require('../models/index')
const RevisionSessionService = require('./RevisionSession.service')
const StudyPlannerService = require('./StudyPlanner.service')
const planToken = require('../helpers/planPreviewToken')
const { getUserZone } = require('../helpers/userZone')
const { inZone } = require('../helpers/badges/zone')

// Durée de conservation des traces d'idempotence : au-delà, un renvoi de la même clé est traité comme une nouvelle requête.
const RETENTION_DAYS = 7

const MESSAGES = Object.freeze({
  SYSTEM_UNAVAILABLE: "Ce système de cartes n'est plus disponible.",
  PAST_SLOT: 'Ce créneau est déjà passé.',
  OUTSIDE_AVAILABILITY: "Ce créneau n'est plus dans vos disponibilités.",
  DAILY_LIMIT: 'Le nombre maximal de séances par jour est atteint.',
  COURSE_OVERLAP: 'Ce créneau chevauche un cours de votre calendrier.',
  SELECTION_OVERLAP: 'Ce créneau chevauche un autre créneau sélectionné.'
})

function httpError(statusCode, message, extra) {
  return Object.assign(new Error(message), { statusCode }, extra || {})
}

const toMinutes = (time) => Number(String(time).slice(0, 2)) * 60 + Number(String(time).slice(3, 5))
const hhmm = (time) => String(time).slice(0, 5)
const overlaps = (a, b) => toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(a.endTime) > toMinutes(b.startTime)

// Confirmation atomique d'un plan de révision (SP-05b, décision D16 option C, 2026-12-09).
//
// Le client envoie l'aperçu signé (`planId`), les identifiants de propositions cochées et une clé d'idempotence. Le serveur
// ne lit jamais les créneaux dans le corps de la requête : il les relit dans le jeton, puis, sous le verrou de l'utilisateur,
// revalide tout (droits, disponibilités, plafond du jour, séances et cours existants) avant de créer toutes les séances ou aucune.
class PlanConfirmationService {
  /**
   * Confirme les propositions choisies d'un aperçu.
   *
   * @param {number} userId - utilisateur authentifié (jamais lu dans le corps)
   * @param {{planId: string, selectedProposalIds: string[], idempotencyKey: string}} body - déjà validé
   * @returns {Promise<{sessions: object[], replayed: boolean}>}
   * @throws {Error} 400 aperçu ou sélection invalide ; 409 aperçu expiré, clé déjà utilisée pour un autre contenu,
   *   ou plan devenu inapplicable (`error.conflicts` : [{proposalId, reason, message}])
   */
  async confirm(userId, { planId, selectedProposalIds, idempotencyKey }) {
    const fingerprint = this._fingerprint(planId, selectedProposalIds)

    // Un renvoi retrouve son résultat même si l'aperçu a expiré entre-temps.
    const replay = await this._findReplay(userId, idempotencyKey, fingerprint)
    if (replay) return replay

    const { proposals, zone: previewZone } = planToken.verify(userId, planId)
    const chosen = this._select(proposals, selectedProposalIds)

    try {
      return await RevisionSessionService.withUserLock(userId, async (transaction) => {
        // Deux requêtes concurrentes de même clé : la seconde, passée le verrou, retrouve le résultat de la première.
        const again = await this._findReplay(userId, idempotencyKey, fingerprint, transaction)
        if (again) return again

        const conflicts = await this._revalidate(userId, chosen, transaction, previewZone)
        if (conflicts.length > 0) {
          throw httpError(409, "Le plan n'est plus applicable : recalculez-le ou retirez les créneaux concernés.", { conflicts })
        }

        const sessions = []
        for (const { name, date, startTime, endTime, idSystem } of chosen) {
          sessions.push(await RevisionSession.create({ name, date, startTime, endTime, idSystem, userId }, { transaction }))
        }
        await PlanConfirmation.create({ userId, idempotencyKey, fingerprint, sessionIds: sessions.map((s) => s.id) }, { transaction })
        await PlanConfirmation.destroy({
          where: { userId, createdAt: { [Op.lt]: dayjs().subtract(RETENTION_DAYS, 'day').toDate() } },
          transaction
        })
        return { sessions, replayed: false }
      })
    } catch (error) {
      // Garde-fou si deux requêtes de même clé se croisent malgré le verrou (SQLite, ou verrou absent) : la contrainte
      // d'unicité refuse la seconde, qui retrouve alors le résultat de la première.
      if (error?.name === 'SequelizeUniqueConstraintError') {
        const raced = await this._findReplay(userId, idempotencyKey, fingerprint)
        if (raced) return raced
      }
      throw error
    }
  }

  /** Empreinte de ce qui est confirmé : l'aperçu et l'ensemble (sans ordre ni doublon) des propositions choisies. */
  _fingerprint(planId, selectedProposalIds) {
    const ids = [...new Set(selectedProposalIds)].sort().join(',')
    return crypto.createHash('sha256').update(`${planId}|${ids}`).digest('hex')
  }

  /**
   * Résultat d'une confirmation déjà enregistrée sous cette clé, ou null.
   * @throws {Error} 409 si la clé a déjà servi pour un autre contenu
   */
  async _findReplay(userId, idempotencyKey, fingerprint, transaction = undefined) {
    const row = await PlanConfirmation.findOne({ where: { userId, idempotencyKey }, transaction })
    if (!row) return null
    if (row.fingerprint !== fingerprint) {
      throw httpError(409, "Cette clé d'idempotence a déjà servi pour une autre confirmation.")
    }
    const sessions = await RevisionSession.findAll({ where: { id: row.sessionIds, userId }, order: [['date', 'ASC'], ['startTime', 'ASC']], transaction })
    return { sessions, replayed: true }
  }

  /** Propositions choisies, dans l'ordre de l'aperçu. @throws {Error} 400 si un identifiant est inconnu ou répété. */
  _select(proposals, selectedProposalIds) {
    const wanted = new Set(selectedProposalIds)
    if (wanted.size !== selectedProposalIds.length) throw httpError(400, 'La sélection contient des séances en double.')
    const known = new Set(proposals.map((p) => p.proposalId))
    if ([...wanted].some((id) => !known.has(id))) throw httpError(400, "La sélection ne correspond pas à l'aperçu : recalculez votre plan.")
    return proposals.filter((p) => wanted.has(p.proposalId))
  }

  /**
   * Revalide les créneaux choisis contre l'état actuel (RM-03 à RM-06, RM-10, RM-13). Lit à nouveau les préférences, les
   * séances et les cours ; une lecture impossible fait échouer la confirmation plutôt que d'annoncer un plan sans conflit.
   *
   * @returns {Promise<Array<{proposalId: string, reason: string, message: string}>>} un conflit au plus par proposition
   */
  async _revalidate(userId, chosen, transaction, previewZone = null) {
    const dates = chosen.map((p) => p.date).sort()
    const [preferences, zone, systems, sessions, courses] = await Promise.all([
      StudyPlannerService.getPreferences(userId),
      getUserZone(userId),
      LeitnerSystem.findAll({ where: { idSystem: chosen.map((p) => p.idSystem), idUser: userId }, attributes: ['idSystem'], transaction }),
      RevisionSession.findAll({ where: { userId, date: [...new Set(dates)] }, transaction }),
      StudyPlannerService._findCourses(userId, [dates[0], dates[dates.length - 1]])
    ])
    const ownedSystems = new Set(systems.map((s) => s.idSystem))
    // Fuseau enregistré, sinon celui de l'aperçu (signé dans le jeton) : l'heure est toujours lue par le serveur dans un
    // fuseau connu. Sans aucun fuseau, on ne compare pas (l'heure du client a servi au calcul : faux conflits possibles).
    const effectiveZone = zone || previewZone
    const now = effectiveZone ? inZone(new Date(), effectiveZone) : null

    const conflicts = []
    const accepted = []
    const perDay = new Map()
    sessions.forEach((s) => perDay.set(s.date, (perDay.get(s.date) || 0) + 1))

    for (const proposal of chosen) {
      const reason = this._conflictOf(proposal, { preferences, ownedSystems, sessions, courses, accepted, perDay, now })
      if (reason) {
        const clash = reason.clash ? ` Séance « ${reason.clash.name} » (${hhmm(reason.clash.startTime)}–${hhmm(reason.clash.endTime)}).` : ''
        conflicts.push({ proposalId: proposal.proposalId, reason: reason.code, message: `${MESSAGES[reason.code] || reason.message}${clash}`.trim() })
      } else {
        accepted.push(proposal)
        perDay.set(proposal.date, (perDay.get(proposal.date) || 0) + 1)
      }
    }
    return conflicts
  }

  /** Premier motif pour lequel la proposition ne peut plus être enregistrée, ou null. */
  _conflictOf(proposal, { preferences, ownedSystems, sessions, courses, accepted, perDay, now }) {
    if (!ownedSystems.has(proposal.idSystem)) return { code: 'SYSTEM_UNAVAILABLE' }

    if (now) {
      const startsAt = dayjs(`${proposal.date}T${hhmm(proposal.startTime)}`)
      const nowLocal = dayjs(`${now.format('YYYY-MM-DD')}T${now.format('HH:mm')}`)
      if (startsAt.isBefore(nowLocal)) return { code: 'PAST_SLOT' }
    }

    const weekday = dayjs(proposal.date).day() || 7
    const inAvailability =
      preferences.days.includes(weekday) &&
      toMinutes(proposal.startTime) >= toMinutes(preferences.startTime) &&
      toMinutes(proposal.endTime) <= toMinutes(preferences.endTime) &&
      toMinutes(proposal.endTime) - toMinutes(proposal.startTime) <= preferences.sessionMinutes
    if (!inAvailability) return { code: 'OUTSIDE_AVAILABILITY' }

    // Les chevauchements passent avant le plafond : « ce créneau est pris » renseigne mieux que « trop de séances ».
    const sameDay = (other) => other.date === proposal.date
    const session = sessions.filter(sameDay).find((other) => overlaps(proposal, other))
    if (session) return { code: 'SESSION_OVERLAP', message: 'Ce créneau chevauche une autre séance.', clash: session }
    if (courses.filter(sameDay).some((course) => overlaps(proposal, course))) return { code: 'COURSE_OVERLAP' }
    if (accepted.filter(sameDay).some((other) => overlaps(proposal, other))) return { code: 'SELECTION_OVERLAP' }

    if ((perDay.get(proposal.date) || 0) >= preferences.maxPerDay) return { code: 'DAILY_LIMIT' }
    return null
  }
}

module.exports = new PlanConfirmationService()
