const { DataTypes } = require('sequelize')

// Trace d'une confirmation de plan de révision réussie (SP-05b) : sert à l'idempotence de `POST /planning/confirm`.
// Purgée au fil de l'eau par PlanConfirmation.service (7 jours).
module.exports = (instance) => {
  const PlanConfirmation = instance.define(
    'PlanConfirmation',
    {
      id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      userId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'User', key: 'userId' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      idempotencyKey: { type: DataTypes.STRING(64), allowNull: false },
      // SHA-256 de l'aperçu et de la sélection confirmés : une même clé ne peut pas servir à un autre contenu
      fingerprint: { type: DataTypes.STRING(64), allowNull: false },
      // Identifiants des séances créées, pour renvoyer le même résultat à un nouvel essai
      sessionIds: { type: DataTypes.JSON, allowNull: false },
      createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
    },
    {
      tableName: 'PlanConfirmation',
      timestamps: false,
      indexes: [{ unique: true, fields: ['userId', 'idempotencyKey'], name: 'plan_confirmation_user_key' }, { fields: ['createdAt'] }]
    }
  )

  PlanConfirmation.associate = (models) => {
    PlanConfirmation.belongsTo(models.User, { foreignKey: 'userId', as: 'user' })
  }

  return PlanConfirmation
}
