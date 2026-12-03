const { DataTypes } = require('sequelize')

// Étape d'un parcours de révision adaptative (C-07.04, spec §10.1) : une activité proposée par le moteur de décision,
// avec sa raison explicable et son issue. Ne duplique ni les réponses ni les contenus pédagogiques : le résultat
// est référencé (`resultReference`) ou résumé en agrégats (`metrics`).
module.exports = (instance) => {
  const AdaptiveRevisionStep = instance.define(
    'AdaptiveRevisionStep',
    {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false
      },
      runId: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'AdaptiveRevisionRun', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      // Ordre effectif dans le parcours, à partir de 1.
      sequence: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      activityType: {
        type: DataTypes.STRING(20),
        allowNull: false,
        validate: { isIn: [['MINDMAP', 'LEITNER', 'REMEDIATION', 'TARGETED_RECALL', 'EXERCISE', 'SUMMARY']] }
      },
      // Identifiant de la ressource selon le type (système, carte mentale ou test) ; null pour le bilan.
      resourceId: {
        type: DataTypes.INTEGER,
        allowNull: true
      },
      reasonCode: {
        type: DataTypes.STRING(60),
        allowNull: false
      },
      status: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: 'offered',
        validate: { isIn: [['offered', 'in_progress', 'completed', 'skipped', 'failed', 'interrupted']] }
      },
      estimatedSeconds: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      // Paramètres de l'activité proposée (ex. { maxCards, cardIds } pour Leitner), rejoués à l'identique à la lecture.
      parameters: {
        type: DataTypes.JSON,
        allowNull: true
      },
      startedAt: {
        type: DataTypes.DATE,
        allowNull: true
      },
      endedAt: {
        type: DataTypes.DATE,
        allowNull: true
      },
      // Référence au résultat réellement enregistré (identifiant d'une session Leitner ou d'un TestResult), jamais un
      // score envoyé par le navigateur (spec §10.2).
      resultReference: {
        type: DataTypes.INTEGER,
        allowNull: true
      },
      metrics: {
        type: DataTypes.JSON,
        allowNull: true
      }
    },
    {
      tableName: 'AdaptiveRevisionStep',
      timestamps: false,
      indexes: [{ unique: true, fields: ['runId', 'sequence'] }]
    }
  )

  AdaptiveRevisionStep.associate = (models) => {
    AdaptiveRevisionStep.belongsTo(models.AdaptiveRevisionRun, { foreignKey: 'runId', as: 'run' })
  }

  return AdaptiveRevisionStep
}
