const { DataTypes } = require('sequelize')

module.exports = (instance) => {
  const WhiteboardObject = instance.define(
    'WhiteboardObject',
    {
      // UUID généré par le CLIENT : permet de créer hors ligne et de rejouer une création sans doublon
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
        allowNull: false
      },
      // Redondant avec la zone, mais garde l'intégrité référentielle et simplifie les requêtes par tableau
      whiteboardId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'Whiteboard', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      // Un objet reste dans sa zone : seule une copie (nouvel objet) peut atterrir dans une autre zone
      zoneId: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'WhiteboardZone', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      // Objet contenant (ex. un trait tracé sur un texte) : supprimé avec lui. Même zone que l'enfant.
      parentObjectId: {
        type: DataTypes.UUID,
        allowNull: true,
        references: { model: 'WhiteboardObject', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      type: {
        type: DataTypes.STRING(30),
        allowNull: false
      },
      schemaVersion: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1
      },
      x: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
      y: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
      width: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
      height: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
      rotation: { type: DataTypes.FLOAT, allowNull: false, defaultValue: 0 },
      zIndex: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
      // Incrémentée à chaque modification : sert au contrôle de concurrence optimiste (baseVersion)
      version: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1
      },
      style: {
        type: DataTypes.JSON,
        allowNull: false,
        defaultValue: {}
      },
      payload: {
        type: DataTypes.JSON,
        allowNull: false,
        defaultValue: {}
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
      tableName: 'WhiteboardObject',
      timestamps: true,
      indexes: [
        { fields: ['whiteboardId'] },
        { fields: ['zoneId'] },
        { fields: ['parentObjectId'] }
      ]
    }
  )

  WhiteboardObject.associate = (models) => {
    WhiteboardObject.belongsTo(models.Whiteboard, { foreignKey: 'whiteboardId', as: 'whiteboard' })
    WhiteboardObject.belongsTo(models.WhiteboardZone, { foreignKey: 'zoneId', as: 'zone' })
    WhiteboardObject.belongsTo(WhiteboardObject, { foreignKey: 'parentObjectId', as: 'parent' })
    WhiteboardObject.hasMany(WhiteboardObject, { foreignKey: 'parentObjectId', as: 'children' })
  }

  return WhiteboardObject
}
