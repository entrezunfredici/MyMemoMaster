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
      // Groupe classe du tableau ; nul = tableau personnel. Les enseignants du groupe le gèrent, ses élèves le lisent.
      classGroupId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        // CHOIX: SET NULL plutôt que CASCADE à la suppression du groupe
        // RAISON: le cours ne disparaît pas avec la classe ; il redevient un tableau personnel de son propriétaire
        references: { model: 'ClassGroup', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      // Date à laquelle un tableau de classe a été rendu visible aux élèves ; nul = masqué (en préparation)
      visibleAt: {
        type: DataTypes.DATE,
        allowNull: true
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
      indexes: [{ fields: ['ownerId'] }, { fields: ['subjectId'] }, { fields: ['classGroupId'] }]
    }
  )

  Whiteboard.associate = (models) => {
    Whiteboard.belongsTo(models.User, { foreignKey: 'ownerId', as: 'owner' })
    Whiteboard.belongsTo(models.Subject, { foreignKey: 'subjectId', as: 'subject' })
    Whiteboard.belongsTo(models.ClassGroup, { foreignKey: 'classGroupId', as: 'classGroup' })
    Whiteboard.hasMany(models.WhiteboardZone, { foreignKey: 'whiteboardId', as: 'zones' })
    Whiteboard.hasMany(models.WhiteboardObject, { foreignKey: 'whiteboardId', as: 'objects' })
  }

  return Whiteboard
}
