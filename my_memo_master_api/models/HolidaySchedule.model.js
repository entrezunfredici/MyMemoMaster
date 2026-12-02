const { DataTypes } = require('sequelize')

module.exports = (instance) => {
  const HolidaySchedule = instance.define(
    'HolidaySchedule',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      name: { type: DataTypes.STRING(100), allowNull: false },
      // 'A' | 'B' | 'C' pour les plannings officiels, null pour un planning personnalisé
      zone: { type: DataTypes.STRING(1), allowNull: true },
      // null = planning officiel visible de tous les établissements ; sinon privé à cet établissement
      etablissementId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'Etablissement', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      // [{ label, startDate, endDate }] (YYYY-MM-DD, premier et dernier jour sans cours INCLUS), triées
      periods: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
      // Dernière synchronisation réussie (plannings officiels uniquement)
      syncedAt: { type: DataTypes.DATE, allowNull: true },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
      updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
    },
    {
      tableName: 'HolidaySchedule',
      timestamps: false,
      indexes: [{ fields: ['etablissementId'] }]
    }
  )

  HolidaySchedule.associate = (models) => {
    HolidaySchedule.belongsTo(models.Etablissement, { foreignKey: 'etablissementId', as: 'etablissement' })
  }

  return HolidaySchedule
}
