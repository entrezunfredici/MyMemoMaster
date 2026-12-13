'use strict'

// Whiteboard (WB 0.1) : un tableau contient des zones (imbriquables, avec droits), qui contiennent des objets
// (traits, textes, cartes mentales…). Un trait est un objet léger ; un objet peut en contenir d'autres.
const timestamps = (Sequelize) => ({
  createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') },
  updatedAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') }
})

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('Whiteboard', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      ownerId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'User', key: 'userId' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      title: { type: Sequelize.STRING(150), allowNull: false },
      description: { type: Sequelize.TEXT, allowNull: true },
      subjectId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'Subject', key: 'subjectId' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      settings: { type: Sequelize.JSON, allowNull: false },
      archivedAt: { type: Sequelize.DATE, allowNull: true },
      ...timestamps(Sequelize)
    })
    await queryInterface.addIndex('Whiteboard', ['ownerId'])
    await queryInterface.addIndex('Whiteboard', ['subjectId'])

    await queryInterface.createTable('WhiteboardZone', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false },
      whiteboardId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'Whiteboard', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      parentZoneId: {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: 'WhiteboardZone', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      name: { type: Sequelize.STRING(100), allowNull: false },
      isDefault: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
      x: { type: Sequelize.FLOAT, allowNull: true },
      y: { type: Sequelize.FLOAT, allowNull: true },
      width: { type: Sequelize.FLOAT, allowNull: true },
      height: { type: Sequelize.FLOAT, allowNull: true },
      zIndex: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      settings: { type: Sequelize.JSON, allowNull: false },
      version: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
      createdBy: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'User', key: 'userId' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      ...timestamps(Sequelize)
    })
    await queryInterface.addIndex('WhiteboardZone', ['whiteboardId'])
    await queryInterface.addIndex('WhiteboardZone', ['parentZoneId'])

    await queryInterface.createTable('WhiteboardObject', {
      id: { type: Sequelize.UUID, primaryKey: true, allowNull: false },
      whiteboardId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'Whiteboard', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      zoneId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'WhiteboardZone', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      parentObjectId: {
        type: Sequelize.UUID,
        allowNull: true,
        references: { model: 'WhiteboardObject', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      type: { type: Sequelize.STRING(30), allowNull: false },
      schemaVersion: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
      x: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
      y: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
      width: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
      height: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
      rotation: { type: Sequelize.FLOAT, allowNull: false, defaultValue: 0 },
      zIndex: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 0 },
      version: { type: Sequelize.INTEGER, allowNull: false, defaultValue: 1 },
      style: { type: Sequelize.JSON, allowNull: false },
      payload: { type: Sequelize.JSON, allowNull: false },
      createdBy: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'User', key: 'userId' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      ...timestamps(Sequelize)
    })
    await queryInterface.addIndex('WhiteboardObject', ['whiteboardId'])
    await queryInterface.addIndex('WhiteboardObject', ['zoneId'])
    await queryInterface.addIndex('WhiteboardObject', ['parentObjectId'])

    await queryInterface.createTable('WhiteboardZonePermission', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      zoneId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'WhiteboardZone', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      subjectType: { type: Sequelize.STRING(20), allowNull: false },
      subjectId: { type: Sequelize.INTEGER, allowNull: false },
      actions: { type: Sequelize.JSON, allowNull: false },
      grantedBy: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'User', key: 'userId' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      ...timestamps(Sequelize)
    })
    await queryInterface.addIndex('WhiteboardZonePermission', ['zoneId', 'subjectType', 'subjectId'], {
      name: 'whiteboard_zone_permission_subject',
      unique: true
    })
    await queryInterface.addIndex('WhiteboardZonePermission', ['subjectType', 'subjectId'])
  },

  async down(queryInterface) {
    await queryInterface.dropTable('WhiteboardZonePermission')
    await queryInterface.dropTable('WhiteboardObject')
    await queryInterface.dropTable('WhiteboardZone')
    await queryInterface.dropTable('Whiteboard')
  }
}
