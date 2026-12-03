const { DataTypes } = require('sequelize')

// Journal minimal des réponses données à une carte Leitner pendant un parcours de révision adaptative (C-07.02).
// Une ligne = une réponse corrigée. Le moteur de décision (helpers/adaptiveRevisionPolicy.js) en tire le taux de
// rappel R sur la première tentative fiable de chaque carte ; il ne remplace pas les compteurs cumulés de LeitnerCard.
// CHOIX: journal réservé aux parcours adaptatifs (runId obligatoire) plutôt que toute réponse de l'application
// RAISON: minimisation des données (spec §14) et mode libre inchangé (spec §1.3).
module.exports = (instance) => {
  const LeitnerAttempt = instance.define(
    'LeitnerAttempt',
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },
      userId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'User', key: 'userId' },
        onDelete: 'CASCADE'
      },
      idCard: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'LeitnerCard', key: 'idCard' },
        onDelete: 'CASCADE'
      },
      idSystem: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'LeitnerSystem', key: 'idSystem' },
        onDelete: 'CASCADE'
      },
      // Parcours adaptatif d'origine : les tentatives disparaissent avec lui.
      runId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'AdaptiveRevisionRun', key: 'id' },
        onDelete: 'CASCADE'
      },
      isCorrect: {
        type: DataTypes.BOOLEAN,
        allowNull: false
      },
      // false = correction dégradée (repli sémantique de MistralGrading) : exclue du taux décisionnel (spec §4.2).
      isReliable: {
        type: DataTypes.BOOLEAN,
        allowNull: false
      },
      attemptedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
      }
    },
    {
      tableName: 'LeitnerAttempt',
      timestamps: false,
      indexes: [{ fields: ['runId', 'idCard'] }, { fields: ['userId'] }]
    }
  )

  LeitnerAttempt.associate = (models) => {
    LeitnerAttempt.belongsTo(models.User, { foreignKey: 'userId', as: 'user' })
    LeitnerAttempt.belongsTo(models.LeitnerCard, { foreignKey: 'idCard', as: 'card' })
    LeitnerAttempt.belongsTo(models.LeitnerSystem, { foreignKey: 'idSystem', as: 'system' })
  }

  return LeitnerAttempt
}
