const dayjs = require('dayjs')
const {
  User,
  Subject,
  Tag,
  LeitnerSystem,
  LeitnerBox,
  LeitnerCard,
  Question,
  Diagramme,
  Test,
  TestResult,
  LeitnerReviewSession,
  RevisionSession,
  Reminder,
  StudyPreference,
  ClassGroupUsers,
  ClassGroup,
  UserBadge,
  UserActivityDay,
  UserGamificationSettings,
  Whiteboard,
  WhiteboardZone,
  WhiteboardObject
} = require('../models/index')
const { EXPORT_FORMAT, EXPORT_VERSION, loadResponsesByQuestion } = require('../helpers/userDataExportFormat')

const plain = (row) => (row?.get ? row.get({ plain: true }) : row)

class UserDataExportService {
  /**
   * Construit l'export complet des données d'un utilisateur (droit à la portabilité).
   * Les secrets (mot de passe, codes 2FA, jetons) ne sont jamais inclus.
   *
   * @param {number} userId - Identifiant de l'utilisateur connecté
   * @returns {Promise<object|null>} Document d'export, ou null si l'utilisateur n'existe pas
   */
  async exportUserData(userId) {
    const user = await User.findByPk(userId, {
      attributes: ['userId', 'name', 'email', 'roleId', 'hasValidatedEmail', 'twoFactorEnabled', 'lastLogin', 'createdAt']
    })
    if (!user) return null

    const [
      leitnerSystems,
      mindMaps,
      tests,
      testResults,
      reviewSessions,
      revisionSessions,
      reminders,
      memberships,
      badges,
      activityDays,
      gamificationSettings,
      studyPreference,
      whiteboards
    ] =
      await Promise.all([
        this._findLeitnerSystems(userId),
        this._findMindMaps(userId),
        this._findTests(userId),
        TestResult.findAll({ where: { userId }, raw: true }),
        LeitnerReviewSession.findAll({ where: { userId }, raw: true }),
        RevisionSession.findAll({ where: { userId }, raw: true }),
        Reminder.findAll({ where: { userId }, attributes: { exclude: ['jobId'] }, raw: true }),
        ClassGroupUsers.findAll({
          where: { userId },
          include: [{ model: ClassGroup, as: 'classGroup', attributes: ['name'] }]
        }),
        // CHOIX: `context` (audit interne du moteur, identifiants de matières) n'est pas exporté
        UserBadge.findAll({
          where: { userId },
          attributes: ['badgeCode', 'earnedAt', 'seenAt'],
          order: [['earnedAt', 'ASC']],
          raw: true
        }),
        UserActivityDay.findAll({ where: { userId }, attributes: ['date'], order: [['date', 'ASC']], raw: true }),
        UserGamificationSettings.findOne({ where: { userId }, attributes: { exclude: ['id', 'userId'] }, raw: true }),
        StudyPreference.findOne({ where: { userId }, attributes: { exclude: ['id', 'userId'] }, raw: true }),
        this._findWhiteboards(userId)
      ])

    return {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: dayjs().toISOString(),
      profile: plain(user),
      // Contenu réimportable (POST /users/me/import)
      leitnerSystems,
      mindMaps,
      // Données d'activité : exportées pour information, non réimportées
      activity: {
        tests,
        testResults,
        leitnerReviewSessions: reviewSessions,
        revisionSessions,
        reminders,
        // Gamification : exportée pour information, non réimportée (recalculée depuis la pratique réelle)
        badges,
        activityDays: activityDays.map((row) => row.date),
        gamificationSettings: gamificationSettings || null,
        studyPreference: studyPreference || null,
        // Tableaux blancs dont l'utilisateur est propriétaire : exportés pour information, non réimportés
        whiteboards,
        classGroups: memberships.map((m) => ({ name: m.classGroup?.name ?? null, role: m.role }))
      }
    }
  }

  async _findLeitnerSystems(userId) {
    const systems = await LeitnerSystem.findAll({
      where: { idUser: userId },
      include: [
        { model: Subject, as: 'subject', attributes: ['name'] },
        { model: Tag, as: 'tags', attributes: ['name', 'color'], through: { attributes: [] } },
        {
          model: LeitnerBox,
          as: 'leitnerBoxes',
          include: [
            {
              model: LeitnerCard,
              as: 'leitnerCards',
              include: [{ model: Question, as: 'question' }]
            }
          ]
        }
      ],
      order: [['idSystem', 'ASC']]
    })

    const plainSystems = systems.map(plain)
    const questionIds = plainSystems.flatMap((system) =>
      (system.leitnerBoxes || []).flatMap((box) => (box.leitnerCards || []).map((card) => card.question?.idQuestion))
    )
    const responsesByQuestion = await loadResponsesByQuestion(questionIds)

    return plainSystems.map((system) => {
      return {
        name: system.name,
        sujet: system.sujet,
        subject: system.subject?.name ?? null,
        tags: (system.tags || []).map((t) => ({ name: t.name, color: t.color })),
        boxes: (system.leitnerBoxes || [])
          .sort((a, b) => a.level - b.level)
          .map((box) => ({
            level: box.level,
            intervall: box.intervall,
            color: box.color,
            cards: (box.leitnerCards || []).map((card) => ({
              question: card.question
                ? {
                    statement: card.question.statement,
                    type: card.question.type,
                    content: card.question.content,
                    questionPosition: card.question.questionPosition,
                    responses: responsesByQuestion.get(card.question.idQuestion) || []
                  }
                : null,
              reviewCount: card.review_count,
              correctCount: card.correct_count,
              incorrectCount: card.incorrect_count,
              lastReviewAt: card.last_review_at,
              nextReviewAt: card.next_review_at
            }))
          }))
      }
    })
  }

  async _findMindMaps(userId) {
    const mindMaps = await Diagramme.findAll({
      where: { userId },
      include: [
        { model: Subject, as: 'subject', attributes: ['name'] },
        { model: Tag, as: 'tags', attributes: ['name', 'color'], through: { attributes: [] } }
      ],
      order: [['idMindMap', 'ASC']]
    })
    return mindMaps.map((raw) => {
      const map = plain(raw)
      return {
        name: map.mmName,
        subject: map.subject?.name ?? null,
        tags: (map.tags || []).map((t) => ({ name: t.name, color: t.color })),
        mindMapJson: map.mindMapJson
      }
    })
  }

  /**
   * Tableaux blancs dont l'utilisateur est propriétaire, avec leurs zones et leurs objets.
   * CHOIX: les droits accordés (identifiants d'autres personnes) et les auteurs des objets ne sont pas exportés.
   */
  async _findWhiteboards(userId) {
    const boards = await Whiteboard.findAll({ where: { ownerId: userId }, order: [['id', 'ASC']], raw: true })
    if (boards.length === 0) return []
    const where = { whiteboardId: boards.map((board) => board.id) }
    const [zones, objects] = await Promise.all([
      WhiteboardZone.findAll({ where, order: [['createdAt', 'ASC']], raw: true }),
      WhiteboardObject.findAll({ where, order: [['createdAt', 'ASC']], raw: true })
    ])
    const pick = (row, keys) => Object.fromEntries(keys.map((key) => [key, row[key]]))
    return boards.map((board) => ({
      ...pick(board, ['title', 'description', 'settings', 'archivedAt', 'createdAt', 'updatedAt']),
      zones: zones
        .filter((zone) => zone.whiteboardId === board.id)
        .map((zone) =>
          pick(zone, ['id', 'parentZoneId', 'name', 'isDefault', 'x', 'y', 'width', 'height', 'zIndex', 'settings'])
        ),
      objects: objects
        .filter((object) => object.whiteboardId === board.id)
        .map((object) =>
          pick(object, [
            'id', 'zoneId', 'parentObjectId', 'type', 'x', 'y', 'width', 'height', 'rotation', 'zIndex', 'style', 'payload'
          ])
        )
    }))
  }

  async _findTests(userId) {
    const tests = await Test.findAll({
      where: { userId },
      include: [
        { model: Subject, as: 'subject', attributes: ['name'] },
        { model: Question, as: 'question', through: { attributes: [] } }
      ]
    })
    const plainTests = tests.map(plain)
    const responsesByQuestion = await loadResponsesByQuestion(
      plainTests.flatMap((test) => (test.question || []).map((q) => q.idQuestion))
    )
    return plainTests.map((test) => {
      return {
        name: test.name,
        subject: test.subject?.name ?? null,
        createdAt: test.createdAt,
        questions: (test.question || []).map((q) => ({
          statement: q.statement,
          type: q.type,
          content: q.content,
          responses: responsesByQuestion.get(q.idQuestion) || []
        }))
      }
    })
  }
}

module.exports = new UserDataExportService()
