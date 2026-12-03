'use strict'

// Parcours de révision adaptative (C-07.04) : exécution (AdaptiveRevisionRun) et étapes (AdaptiveRevisionStep).
// Ajoute aussi la clé étrangère LeitnerAttempt.runId → AdaptiveRevisionRun.id, laissée sans contrainte par C-07.02
// faute de table cible. Une seule exécution active ou en pause par utilisateur et créneau (index unique partiel).
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('AdaptiveRevisionRun', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'User', key: 'userId' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      revisionSessionId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'RevisionSession', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      idSystem: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'LeitnerSystem', key: 'idSystem' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      idTest: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'Test', key: 'testId' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      idMindMap: { type: Sequelize.INTEGER, allowNull: true },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'active' },
      currentStepId: { type: Sequelize.INTEGER, allowNull: true },
      chapterIsNew: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      allocatedSeconds: { type: Sequelize.INTEGER, allowNull: false },
      activeElapsedSeconds: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      activeSince: { type: Sequelize.DATE, allowNull: true },
      startedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
      endedAt: { type: Sequelize.DATE, allowNull: true },
      policyVersion: { type: Sequelize.STRING(40), allowNull: false },
      initialMetrics: { type: Sequelize.JSON, allowNull: true },
      endReason: { type: Sequelize.STRING(60), allowNull: true },
      version: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 }
    })
    await queryInterface.addIndex('AdaptiveRevisionRun', ['userId'])
    await queryInterface.addIndex('AdaptiveRevisionRun', ['revisionSessionId'])
    await queryInterface.addIndex('AdaptiveRevisionRun', ['userId', 'revisionSessionId'], {
      name: 'adaptive_run_one_open_per_session',
      unique: true,
      where: { status: ['active', 'paused'] }
    })

    await queryInterface.createTable('AdaptiveRevisionStep', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      runId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'AdaptiveRevisionRun', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      sequence: { type: Sequelize.INTEGER, allowNull: false },
      activityType: { type: Sequelize.STRING(20), allowNull: false },
      resourceId: { type: Sequelize.INTEGER, allowNull: true },
      reasonCode: { type: Sequelize.STRING(60), allowNull: false },
      status: { type: Sequelize.STRING(20), allowNull: false, defaultValue: 'offered' },
      estimatedSeconds: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      parameters: { type: Sequelize.JSON, allowNull: true },
      startedAt: { type: Sequelize.DATE, allowNull: true },
      endedAt: { type: Sequelize.DATE, allowNull: true },
      resultReference: { type: Sequelize.INTEGER, allowNull: true },
      metrics: { type: Sequelize.JSON, allowNull: true }
    })
    await queryInterface.addIndex('AdaptiveRevisionStep', ['runId', 'sequence'], { unique: true })

    // SQLite ne sait pas ajouter une contrainte à une table existante : en dev, le modèle (sync) porte déjà la clé.
    if (queryInterface.sequelize.getDialect() !== 'sqlite') {
      await queryInterface.addConstraint('LeitnerAttempt', {
        fields: ['runId'],
        type: 'foreign key',
        name: 'LeitnerAttempt_runId_fkey',
        references: { table: 'AdaptiveRevisionRun', field: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      })
    }
  },

  async down(queryInterface) {
    if (queryInterface.sequelize.getDialect() !== 'sqlite') {
      await queryInterface.removeConstraint('LeitnerAttempt', 'LeitnerAttempt_runId_fkey')
    }
    await queryInterface.dropTable('AdaptiveRevisionStep')
    await queryInterface.dropTable('AdaptiveRevisionRun')
  }
}
