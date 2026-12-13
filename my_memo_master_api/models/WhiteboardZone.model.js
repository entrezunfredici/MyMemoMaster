const { DataTypes } = require('sequelize')

module.exports = (instance) => {
  const WhiteboardZone = instance.define(
    'WhiteboardZone',
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false
      },
      whiteboardId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'Whiteboard', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      // Zone imbriquée : null = zone de premier niveau. Profondeur et cycles contrôlés par le service.
      parentZoneId: {
        type: DataTypes.UUID,
        allowNull: true,
        references: { model: 'WhiteboardZone', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      name: {
        type: DataTypes.STRING(100),
        allowNull: false
      },
      // Zone par défaut du tableau : créée avec lui, illimitée (géométrie nulle), jamais supprimable
      isDefault: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      },
      // Position et taille dans le repère du document. Nulles uniquement pour la zone par défaut (illimitée).
      x: { type: DataTypes.FLOAT, allowNull: true },
      y: { type: DataTypes.FLOAT, allowNull: true },
      width: { type: DataTypes.FLOAT, allowNull: true },
      height: { type: DataTypes.FLOAT, allowNull: true },
      zIndex: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      settings: {
        type: DataTypes.JSON,
        allowNull: false,
        defaultValue: {}
      },
      version: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1
      },
      createdBy: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'User', key: 'userId' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      }
    },
    {
      tableName: 'WhiteboardZone',
      timestamps: true,
      indexes: [{ fields: ['whiteboardId'] }, { fields: ['parentZoneId'] }]
    }
  )

  WhiteboardZone.associate = (models) => {
    WhiteboardZone.belongsTo(models.Whiteboard, { foreignKey: 'whiteboardId', as: 'whiteboard' })
    WhiteboardZone.belongsTo(WhiteboardZone, { foreignKey: 'parentZoneId', as: 'parent' })
    WhiteboardZone.hasMany(WhiteboardZone, { foreignKey: 'parentZoneId', as: 'children' })
    WhiteboardZone.hasMany(models.WhiteboardObject, { foreignKey: 'zoneId', as: 'objects' })
    WhiteboardZone.hasMany(models.WhiteboardZonePermission, { foreignKey: 'zoneId', as: 'permissions' })
  }

  return WhiteboardZone
}
