'use strict'

// Plannings de vacances. Trois plannings officiels (zones A/B/C, etablissementId NULL) créés et tenus à jour par la
// synchronisation avec data.education.gouv.fr ; les plannings personnalisés sont privés à un établissement.
// L'établissement choisit un planning (holidayScheduleId, NULL = aucun) : pas de clé étrangère sur cette colonne,
// la dépendance circulaire avec HolidaySchedule.etablissementId empêcherait la création des tables ; le service
// refuse de supprimer un planning utilisé.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('HolidaySchedule', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      name: { type: Sequelize.STRING(100), allowNull: false },
      zone: { type: Sequelize.STRING(1), allowNull: true },
      etablissementId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'Etablissement', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      periods: { type: Sequelize.JSON, allowNull: false },
      syncedAt: { type: Sequelize.DATE, allowNull: true },
      createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updatedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') }
    })
    await queryInterface.addIndex('HolidaySchedule', ['etablissementId'])
    await queryInterface.addColumn('Etablissement', 'holidayScheduleId', {
      type: Sequelize.INTEGER,
      allowNull: true
    })
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('Etablissement', 'holidayScheduleId')
    await queryInterface.dropTable('HolidaySchedule')
  }
}
