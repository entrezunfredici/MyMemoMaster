'use strict'

// Dernier signe de vie d'un parcours de révision adaptative : sert à mettre en pause un parcours que l'étudiant a quitté
// sans le mettre en pause (onglet fermé, téléphone verrouillé). Nul pour les parcours créés avant : on se replie alors sur
// activeSince.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('AdaptiveRevisionRun', 'lastActivityAt', { type: Sequelize.DATE, allowNull: true })
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('AdaptiveRevisionRun', 'lastActivityAt')
  }
}
