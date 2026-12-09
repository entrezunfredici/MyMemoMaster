'use strict'

// Conserve l'historique de révision quand un système de cartes est supprimé : un paquet rangé ne doit pas effacer le
// fait que l'étudiant a travaillé (statistiques, régularité, badges, cadence du planificateur). Jusqu'ici la clé
// étrangère `idSystem` était NOT NULL avec `ON DELETE CASCADE` : supprimer un système effaçait aussi l'historique
// de tous les utilisateurs qui l'avaient révisé (systèmes partagés compris).
//   - `idSystem` devient nullable avec `ON DELETE SET NULL` ;
//   - `systemName` et `subjectId` conservent de quoi afficher « Histoire (supprimé) » et rattacher la séance à sa
//     matière une fois le système disparu (copiés à la création, rafraîchis à la suppression). Pas de clé étrangère
//     sur `subjectId` : c'est un instantané, pas un lien.
const TABLE = 'LeitnerReviewSession'
const POSTGRES_FK = 'LeitnerReviewSession_idSystem_fkey'

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn(TABLE, 'systemName', { type: Sequelize.STRING(150), allowNull: true })
    await queryInterface.addColumn(TABLE, 'subjectId', { type: Sequelize.INTEGER, allowNull: true })

    // Instantané des séances déjà journalisées.
    await queryInterface.sequelize.query(
      `UPDATE "${TABLE}" SET
         "systemName" = (SELECT s."name" FROM "LeitnerSystem" s WHERE s."idSystem" = "${TABLE}"."idSystem"),
         "subjectId" = (SELECT s."subjectId" FROM "LeitnerSystem" s WHERE s."idSystem" = "${TABLE}"."idSystem")`
    )

    // PostgreSQL : l'ancienne contrainte (CASCADE) doit être retirée explicitement, sinon elle resterait active à côté
    // de la nouvelle. SQLite reconstruit la table dans `changeColumn`.
    if (queryInterface.sequelize.getDialect() === 'postgres') {
      await queryInterface.sequelize.query(`ALTER TABLE "${TABLE}" DROP CONSTRAINT IF EXISTS "${POSTGRES_FK}"`)
    }
    await queryInterface.changeColumn(TABLE, 'idSystem', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'LeitnerSystem', key: 'idSystem' },
      onDelete: 'SET NULL'
    })
  },

  async down(queryInterface, Sequelize) {
    // Les séances dont le système a été supprimé n'ont plus de cible : elles ne peuvent pas revenir à NOT NULL.
    await queryInterface.sequelize.query(`DELETE FROM "${TABLE}" WHERE "idSystem" IS NULL`)

    if (queryInterface.sequelize.getDialect() === 'postgres') {
      await queryInterface.sequelize.query(`ALTER TABLE "${TABLE}" DROP CONSTRAINT IF EXISTS "${POSTGRES_FK}"`)
    }
    await queryInterface.changeColumn(TABLE, 'idSystem', {
      type: Sequelize.INTEGER,
      allowNull: false,
      references: { model: 'LeitnerSystem', key: 'idSystem' },
      onDelete: 'CASCADE'
    })
    await queryInterface.removeColumn(TABLE, 'subjectId')
    await queryInterface.removeColumn(TABLE, 'systemName')
  }
}
