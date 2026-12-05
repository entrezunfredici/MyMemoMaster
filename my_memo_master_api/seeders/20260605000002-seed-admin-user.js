'use strict'

const bcrypt = require('bcryptjs')

// CHOIX: mot de passe lu depuis ADMIN_SEED_PASSWORD, sans valeur par défaut : le seeder refuse de s'exécuter sans lui
// RAISON: aucun mot de passe en clair dans le dépôt, même « pour le développement »
/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const email = process.env.ADMIN_SEED_EMAIL || 'admin@mymemomaster.local'
    const rawPassword = process.env.ADMIN_SEED_PASSWORD
    if (!rawPassword) {
      throw new Error('ADMIN_SEED_PASSWORD est requis : le définir dans le .env (voir .env.example).')
    }
    const password = await bcrypt.hash(rawPassword, 10)
    const now = new Date()
    const existing = await queryInterface.rawSelect('User', { where: { email } }, ['userId'])
    if (existing) return
    await queryInterface.bulkInsert('User', [
      {
        email,
        name: 'Admin',
        roleId: 1,
        password,
        hasValidatedEmail: true,
        createdAt: now,
        updatedAt: now
      }
    ])
  },

  async down(queryInterface) {
    const email = process.env.ADMIN_SEED_EMAIL || 'admin@mymemomaster.local'
    await queryInterface.bulkDelete('User', { email })
  }
}
