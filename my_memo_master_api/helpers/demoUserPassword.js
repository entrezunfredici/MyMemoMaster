// Mot de passe des utilisateurs de démonstration des seeders historiques (seeds/User.seed.json) : lu dans
// DEMO_USER_PASSWORD, jamais écrit dans le dépôt. Les seeders refusent de s'exécuter sans lui.
module.exports = function demoUserPassword() {
  const password = process.env.DEMO_USER_PASSWORD
  if (!password) throw new Error('DEMO_USER_PASSWORD est requis pour les seeders de démonstration (voir .env.example).')
  return password
}
