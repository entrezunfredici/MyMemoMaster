'use strict'

// Disponibilités de l'étudiant pour la proposition de séances de révision.
// Une ligne par utilisateur, créée à la première écriture ; l'absence de ligne vaut « valeurs par défaut ».
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('StudyPreference', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        unique: true,
        references: { model: 'User', key: 'userId' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      days: { type: Sequelize.JSON, allowNull: false },
      startTime: { type: Sequelize.STRING(5), allowNull: false },
      endTime: { type: Sequelize.STRING(5), allowNull: false },
      sessionMinutes: { type: Sequelize.INTEGER, allowNull: false },
      maxPerDay: { type: Sequelize.INTEGER, allowNull: false }
    })
  },

  async down(queryInterface) {
    await queryInterface.dropTable('StudyPreference')
  }
}
