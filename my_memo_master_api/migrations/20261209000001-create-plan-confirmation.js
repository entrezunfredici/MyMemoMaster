'use strict'

// Confirmation d'un plan de révision (SP-05b) : une ligne par confirmation réussie, pour qu'un renvoi de la même
// requête (double clic, nouvel essai après un délai dépassé) retrouve son résultat au lieu de recréer les séances.
// Une clé d'idempotence n'est unique que pour un utilisateur ; l'empreinte détecte une clé réutilisée pour un autre contenu.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('PlanConfirmation', {
      id: { type: Sequelize.INTEGER, autoIncrement: true, primaryKey: true, allowNull: false },
      userId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'User', key: 'userId' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE'
      },
      idempotencyKey: { type: Sequelize.STRING(64), allowNull: false },
      fingerprint: { type: Sequelize.STRING(64), allowNull: false },
      sessionIds: { type: Sequelize.JSON, allowNull: false },
      createdAt: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.literal('CURRENT_TIMESTAMP') }
    })
    await queryInterface.addIndex('PlanConfirmation', ['userId', 'idempotencyKey'], {
      name: 'plan_confirmation_user_key',
      unique: true
    })
    await queryInterface.addIndex('PlanConfirmation', ['createdAt'])
  },

  async down(queryInterface) {
    await queryInterface.dropTable('PlanConfirmation')
  }
}
