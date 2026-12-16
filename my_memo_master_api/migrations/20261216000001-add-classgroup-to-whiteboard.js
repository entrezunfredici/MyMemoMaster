'use strict'

// Whiteboard : un tableau peut appartenir à un groupe classe (sinon il est personnel) et être masqué aux élèves
// tant que l'enseignant le prépare (`visibleAt` nul = masqué).
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('Whiteboard', 'classGroupId', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'ClassGroup', key: 'id' },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE'
    })
    await queryInterface.addColumn('Whiteboard', 'visibleAt', { type: Sequelize.DATE, allowNull: true })
    await queryInterface.addIndex('Whiteboard', ['classGroupId'])
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('Whiteboard', ['classGroupId'])
    await queryInterface.removeColumn('Whiteboard', 'visibleAt')
    await queryInterface.removeColumn('Whiteboard', 'classGroupId')
  }
}
