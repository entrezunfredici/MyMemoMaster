const { DataTypes } = require('sequelize')

module.exports = (instance) => {
  const Whiteboard = instance.define(
    'Whiteboard',
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },
      ownerId: {
        type: DataTypes.INTEGER,
        // CHOIX: SET NULL plutôt que CASCADE à la suppression du compte
        // RAISON: même pattern que MindMap.userId — un cours partagé avec des élèves est un contenu réel,
        // il ne doit pas disparaître avec le compte de l'enseignant (voir DECISIONS.md, chantier Whiteboard).
        allowNull: true,
        references: { model: 'User', key: 'userId' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      title: {
        type: DataTypes.STRING(150),
        allowNull: false
      },
      description: {
        type: DataTypes.TEXT,
        allowNull: true
      },
      subjectId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'Subject', key: 'subjectId' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      // Préférences d'affichage du tableau (fond, grille…) : voir Whiteboard.service#SETTINGS_RULES
      settings: {
        type: DataTypes.JSON,
        allowNull: false,
        defaultValue: {}
      },
      archivedAt: {
        type: DataTypes.DATE,
        allowNull: true
      }
    },
    {
      tableName: 'Whiteboard',
      timestamps: true,
      indexes: [{ fields: ['ownerId'] }, { fields: ['subjectId'] }]
    }
  )

  Whiteboard.associate = (models) => {
    Whiteboard.belongsTo(models.User, { foreignKey: 'ownerId', as: 'owner' })
    Whiteboard.belongsTo(models.Subject, { foreignKey: 'subjectId', as: 'subject' })
    Whiteboard.hasMany(models.WhiteboardZone, { foreignKey: 'whiteboardId', as: 'zones' })
    Whiteboard.hasMany(models.WhiteboardObject, { foreignKey: 'whiteboardId', as: 'objects' })
  }

  return Whiteboard
}
