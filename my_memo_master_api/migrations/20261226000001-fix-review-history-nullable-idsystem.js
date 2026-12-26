'use strict'

// Corrige la migration 20261209000002 sous PostgreSQL : `LeitnerReviewSession.idSystem` y est resté NOT NULL, donc
// supprimer un système déjà révisé échouait (erreur 500). Sequelize v6 n'émet pas `DROP NOT NULL` quand
// `changeColumn` porte aussi une clé étrangère (`references`) ; il n'ajoute que la contrainte, sans erreur.
// SQLite n'est pas concerné : `changeColumn` y reconstruit la table avec la bonne définition.
module.exports = {
  async up(queryInterface) {
    if (queryInterface.sequelize.getDialect() !== 'postgres') return
    await queryInterface.sequelize.query('ALTER TABLE "LeitnerReviewSession" ALTER COLUMN "idSystem" DROP NOT NULL')
  },

  // Rien à défaire : la colonne nullable est l'état voulu par 20261209000002, dont le `down` rétablit NOT NULL.
  async down() {}
}
