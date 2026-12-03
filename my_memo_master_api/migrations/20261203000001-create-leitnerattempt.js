'use strict'

// Journal des réponses aux cartes Leitner dans un parcours adaptatif (C-07.02).
// runId : pas de clé étrangère pour l'instant, AdaptiveRevisionRun n'existe pas encore (C-07.04 ajoutera la contrainte).
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('LeitnerAttempt', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'User', key: 'userId' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      idCard: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'LeitnerCard', key: 'idCard' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      idSystem: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'LeitnerSystem', key: 'idSystem' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      runId: { type: Sequelize.INTEGER, allowNull: false },
      isCorrect: { type: Sequelize.BOOLEAN, allowNull: false },
      isReliable: { type: Sequelize.BOOLEAN, allowNull: false },
      attemptedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') }
    })
    await queryInterface.addIndex('LeitnerAttempt', ['runId', 'idCard'])
    await queryInterface.addIndex('LeitnerAttempt', ['userId'])
  },

  async down(queryInterface) {
    await queryInterface.dropTable('LeitnerAttempt')
  }
}
