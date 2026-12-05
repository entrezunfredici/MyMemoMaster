/**
 * Lecture des identifiants des parcours E2E : jamais de mot de passe dans le code.
 *
 * Une valeur vient de l'environnement du processus, sinon du `.env` à la racine du dépôt (le même que docker-compose,
 * ignoré par git). Seule la clé demandée est lue, rien n'est affiché ni journalisé. Une valeur absente fait échouer
 * avec un message qui nomme la variable : aucun repli sur un mot de passe « par défaut » écrit dans le dépôt.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT_ENV = fileURLToPath(new URL('../../.env', import.meta.url))

function fromRootEnv(name) {
  try {
    for (const line of readFileSync(ROOT_ENV, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/)
      if (match && match[1] === name) return match[2].trim().replace(/^(['"])(.*)\1$/, '$2')
    }
  } catch {
    // pas de .env lisible : la variable devra venir de l'environnement
  }
  return ''
}

/**
 * @param {string} name - Nom de la variable (ex. E2E_STUDENT_PASSWORD)
 * @returns {string} Sa valeur
 * @throws {Error} Si elle n'est définie ni dans l'environnement ni dans le .env racine
 */
export function requireEnv(name) {
  const value = process.env[name] || fromRootEnv(name)
  if (!value) {
    throw new Error(
      `Variable ${name} absente : la définir dans le .env à la racine du dépôt (ou dans l'environnement). ` +
        'Aucun mot de passe par défaut n\'est écrit dans le code ; voir .env.ci pour la liste des variables E2E.'
    )
  }
  return value
}

/** Variable non secrète (ex. adresse d'un compte de test) avec une valeur par défaut publique. */
export function optionalEnv(name, fallback) {
  return process.env[name] || fromRootEnv(name) || fallback
}

/** Comptes de test : adresses par défaut publiques, mots de passe toujours lus (jamais écrits ici). */
export const accounts = {
  student: () => ({
    email: optionalEnv('E2E_STUDENT_EMAIL', 'e2e-student@mymemomaster.local'),
    password: requireEnv('E2E_STUDENT_PASSWORD'),
  }),
  teacher: () => ({
    email: optionalEnv('E2E_TEACHER_EMAIL', 'e2e-teacher@mymemomaster.local'),
    password: requireEnv('E2E_TEACHER_PASSWORD'),
  }),
  admin: () => ({
    email: requireEnv('ADMIN_SEED_EMAIL'),
    password: requireEnv('ADMIN_SEED_PASSWORD'),
  }),
}
