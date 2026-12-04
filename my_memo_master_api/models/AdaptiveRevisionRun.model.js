const { DataTypes } = require('sequelize')

// Exécution effective d'un parcours de révision adaptative (C-07.04, spec §10.1). Distincte de RevisionSession
// (le créneau planifié) : plusieurs exécutions peuvent se rattacher à un même créneau, mais une seule active ou en
// pause par utilisateur et par créneau (index unique partiel).
module.exports = (instance) => {
  const AdaptiveRevisionRun = instance.define(
    'AdaptiveRevisionRun',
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
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      revisionSessionId: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'RevisionSession', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      idSystem: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'LeitnerSystem', key: 'idSystem' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      idTest: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'Test', key: 'testId' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE'
      },
      // Pas de clé étrangère : LeitnerSystem.idMindMap n'en a pas non plus (la carte peut disparaître sans effet en cascade).
      idMindMap: {
        type: DataTypes.INTEGER,
        allowNull: true
      },
      status: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: 'active',
        validate: { isIn: [['active', 'paused', 'completed', 'abandoned']] }
      },
      // Étape courante, sans clé étrangère (dépendance circulaire avec AdaptiveRevisionStep.runId).
      currentStepId: {
        type: DataTypes.INTEGER,
        allowNull: true
      },
      chapterIsNew: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
      },
      allocatedSeconds: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      // Temps actif cumulé des périodes terminées ; la période en cours démarre à activeSince.
      activeElapsedSeconds: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
      },
      activeSince: {
        type: DataTypes.DATE,
        allowNull: true
      },
      // Dernier signe de vie (action de l'étudiant ou battement de l'écran ouvert) : au-delà du délai d'inactivité, un
      // parcours actif est mis en pause automatiquement (le temps compte jusqu'à cet instant).
      lastActivityAt: {
        type: DataTypes.DATE,
        allowNull: true
      },
      startedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW
      },
      endedAt: {
        type: DataTypes.DATE,
        allowNull: true
      },
      policyVersion: {
        type: DataTypes.STRING(40),
        allowNull: false
      },
      initialMetrics: {
        type: DataTypes.JSON,
        allowNull: true
      },
      endReason: {
        type: DataTypes.STRING(60),
        allowNull: true
      },
      // Contrôle de concurrence optimiste : incrémenté à chaque modification du parcours.
      version: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1
      }
    },
    {
      tableName: 'AdaptiveRevisionRun',
      timestamps: false,
      indexes: [
        { fields: ['userId'] },
        { fields: ['revisionSessionId'] },
        {
          name: 'adaptive_run_one_open_per_session',
          unique: true,
          fields: ['userId', 'revisionSessionId'],
          where: { status: ['active', 'paused'] }
        }
      ]
    }
  )

  AdaptiveRevisionRun.associate = (models) => {
    AdaptiveRevisionRun.belongsTo(models.User, { foreignKey: 'userId', as: 'user' })
    AdaptiveRevisionRun.belongsTo(models.RevisionSession, { foreignKey: 'revisionSessionId', as: 'revisionSession' })
    AdaptiveRevisionRun.hasMany(models.AdaptiveRevisionStep, { foreignKey: 'runId', as: 'steps' })
  }

  return AdaptiveRevisionRun
}
