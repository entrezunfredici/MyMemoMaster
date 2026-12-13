const { Sequelize } = require('sequelize')
const dbmsConfig = require('../config/dbms.config')
const dbConfig = require('../config/db.config')

// Instantiate Sequelize using the right configuration for the current environment
const instance = new Sequelize(process.env.PG_HOST ? dbmsConfig : dbConfig)

// Register models
const models = {}
models.Role = require('./Role.model')(instance)
models.Subject = require('./Subject.model')(instance)
models.LeitnerSystem = require('./LeitnerSystem.model')(instance)
models.LeitnerSystemsUsers = require('./LeitnerSystemsUsers.model')(instance)
models.LeitnerCard = require('./LeitnerCard.model')(instance)
models.LeitnerBox = require('./LeitnerBox.model')(instance)
models.Unit = require('./Unit.model')(instance)
models.User = require('./User.model')(instance)
models.Response = require('./Response.model')(instance)
models.Fields = require('./Fields.model')(instance)
models.FieldsType = require('./FieldsType.model')(instance)
models.Diagramme = require('./Diagramme.model')(instance)
models.Test = require('./Test.model')(instance)
models.Question = require('./Question.model')(instance)
models.Tutorials = require('./Tutorials.model')(instance)
models.UserOnboardingState = require('./OnboardingState.model')(instance)
models.ClassGroup = require('./ClassGroup.model')(instance)
models.ClassGroupUsers = require('./ClassGroupUsers.model')(instance)
models.CalendarEvent = require('./CalendarEvent.model')(instance)
models.EventOccurrence = require('./EventOccurrence.model')(instance)
models.Deadline = require('./Deadline.model')(instance)
models.RevisionSession = require('./RevisionSession.model')(instance)
models.Reminder = require('./Reminder.model')(instance)
models.TestResult = require('./TestResult.model')(instance)
models.Invitation = require('./Invitation.model')(instance)
models.UserKpiAlertSettings = require('./UserKpiAlertSettings.model')(instance)
models.Tag = require('./Tag.model')(instance)
models.ClassGroupSection = require('./ClassGroupSection.model')(instance)
models.ClassGroupResource = require('./ClassGroupResource.model')(instance)
models.ClassGroupSubmission = require('./ClassGroupSubmission.model')(instance)
models.KpiConsent = require('./KpiConsent.model')(instance)
models.TestClassGroup = require('./TestClassGroup.model')(instance)
models.TestQuestion = require('./TestQuestion.model')(instance)
models.TestTag = require('./TestTag.model')(instance)
models.QuestionSubject = require('./QuestionSubject.model')(instance)
models.CardSystem = require('./CardSystem.model')(instance)
models.MindMapTag = require('./MindMapTag.model')(instance)
models.LeitnerSystemTag = require('./LeitnerSystemTag.model')(instance)
models.Etablissement = require('./Etablissement.model')(instance)
models.LeitnerReviewSession = require('./LeitnerReviewSession.model')(instance)
models.MindMapViewSession = require('./MindMapViewSession.model')(instance)
models.AuditLog = require('./AuditLog.model')(instance)
models.BackupRun = require('./BackupRun.model')(instance)
models.ContentReport = require('./ContentReport.model')(instance)
models.UserActivityDay = require('./UserActivityDay.model')(instance)
models.UserBadge = require('./UserBadge.model')(instance)
models.BadgeSubject = require('./BadgeSubject.model')(instance)
models.UserGamificationSettings = require('./UserGamificationSettings.model')(instance)
models.AiGenerationBatch = require('./AiGenerationBatch.model')(instance)
models.AiGeneratedCard = require('./AiGeneratedCard.model')(instance)
models.AiUsageLog = require('./AiUsageLog.model')(instance)
models.UserOAuthAccount = require('./UserOAuthAccount.model')(instance)
models.StudyPreference = require('./StudyPreference.model')(instance)
models.HolidaySchedule = require('./HolidaySchedule.model')(instance)
models.AdaptiveRevisionRun = require('./AdaptiveRevisionRun.model')(instance)
models.AdaptiveRevisionStep = require('./AdaptiveRevisionStep.model')(instance)
models.LeitnerAttempt = require('./LeitnerAttempt.model')(instance)
models.PlanConfirmation = require('./PlanConfirmation.model')(instance)
models.Whiteboard = require('./Whiteboard.model')(instance)
models.WhiteboardZone = require('./WhiteboardZone.model')(instance)
models.WhiteboardObject = require('./WhiteboardObject.model')(instance)
models.WhiteboardZonePermission = require('./WhiteboardZonePermission.model')(instance)

Object.keys(models).forEach((modelName) => {
  if (models[modelName].associate) {
    models[modelName].associate(models)
  }
})

const getPhysicalTableName = (model) => {
  const tableName = model.getTableName()

  if (typeof tableName === 'string') {
    return tableName
  }

  if (tableName && typeof tableName.tableName === 'string') {
    return tableName.tableName
  }

  return String(tableName)
}

const normalizeTableName = (table) => {
  if (typeof table === 'string') {
    return table
  }

  if (table && typeof table.tableName === 'string') {
    return table.tableName
  }

  return String(table)
}

const cleanupSQLiteBackupTables = async () => {
  if (instance.getDialect() !== 'sqlite') {
    return
  }

  const queryInterface = instance.getQueryInterface()
  const existingTables = await queryInterface.showAllTables()
  const normalizedTables = new Set(existingTables.map(normalizeTableName))

  for (const model of Object.values(models)) {
    const backupTableName = `${getPhysicalTableName(model)}_backup`

    if (normalizedTables.has(backupTableName)) {
      await queryInterface.dropTable(backupTableName)
    }
  }
}

const isDatabaseEmpty = async () => {
  const queryInterface = instance.getQueryInterface()
  const tables = await queryInterface.showAllTables()
  return tables.length === 0
}

const syncModels = async (options = {}) => {
  await cleanupSQLiteBackupTables()

  const syncOptions = { ...options }
  const shouldAlter =
    options.force !== true &&
    Object.prototype.hasOwnProperty.call(options, 'alter') === false

  if (shouldAlter) {
    syncOptions.alter = { drop: false }
  }

  await instance.sync(syncOptions)
}

module.exports = {
  instance,
  syncModels,
  isDatabaseEmpty,
  ...models
}
