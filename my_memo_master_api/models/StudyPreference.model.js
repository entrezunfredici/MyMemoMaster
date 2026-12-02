const { DataTypes } = require('sequelize')

// Disponibilités déclarées par l'étudiant pour la proposition de séances.
// L'absence de ligne vaut « valeurs par défaut » (StudyPlanner.service).
module.exports = (instance) => {
  const StudyPreference = instance.define(
    'StudyPreference',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      userId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
        references: { model: 'User', key: 'userId' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      // Jours disponibles, 1 = lundi … 7 = dimanche
      days: { type: DataTypes.JSON, allowNull: false },
      startTime: { type: DataTypes.STRING(5), allowNull: false },
      endTime: { type: DataTypes.STRING(5), allowNull: false },
      sessionMinutes: { type: DataTypes.INTEGER, allowNull: false },
      maxPerDay: { type: DataTypes.INTEGER, allowNull: false }
    },
    { tableName: 'StudyPreference', timestamps: false }
  )

  StudyPreference.associate = (models) => {
    StudyPreference.belongsTo(models.User, { foreignKey: 'userId', as: 'user' })
  }

  return StudyPreference
}
