const { DataTypes } = require('sequelize')

module.exports = (instance) => {
  const WhiteboardZonePermission = instance.define(
    'WhiteboardZonePermission',
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },
      zoneId: {
        type: DataTypes.UUID,
        allowNull: false,
        references: { model: 'WhiteboardZone', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      // Destinataire de la règle : un utilisateur ou un groupe classe (pas de clé étrangère polymorphe :
      // l'existence du sujet est vérifiée par le service au moment de l'octroi — voir DECISIONS.md)
      subjectType: {
        type: DataTypes.STRING(20),
        allowNull: false
        // Valeurs : 'user' | 'classGroup'
      },
      subjectId: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      // Liste d'actions autorisées (voir WhiteboardPolicy.service#ACTIONS). Autorisation uniquement :
      // l'absence de règle refuse. Les interdictions explicites arrivent avec le partage (WB 0.3).
      actions: {
        type: DataTypes.JSON,
        allowNull: false
      },
      grantedBy: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'User', key: 'userId' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      }
    },
    {
      tableName: 'WhiteboardZonePermission',
      timestamps: true,
      indexes: [
        { fields: ['zoneId', 'subjectType', 'subjectId'], unique: true, name: 'whiteboard_zone_permission_subject' },
        { fields: ['subjectType', 'subjectId'] }
      ]
    }
  )

  WhiteboardZonePermission.associate = (models) => {
    WhiteboardZonePermission.belongsTo(models.WhiteboardZone, { foreignKey: 'zoneId', as: 'zone' })
  }

  return WhiteboardZonePermission
}
