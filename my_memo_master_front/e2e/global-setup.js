/**
 * Préparation d'état pour les parcours E2E (QA.03 / QA.05).
 *
 * Monte l'état par l'API, assert par l'interface : c'est la pratique standard,
 * et surtout la seule praticable ici. Sans groupe classe, `/classroom` affiche
 * « Aucun groupe. » pour TOUS les rôles — les vues étudiant et enseignant sont
 * alors strictement indiscernables dans le DOM et aucun test ne peut prouver
 * que l'application distingue les rôles.
 *
 * FAIT DE DOMAINE : un enseignant (roleId 3) ne peut PAS créer de groupe —
 * `ClassGroupService.create` n'autorise que les rôles 1 (admin plateforme) et
 * 4 (admin établissement). Le parcours enseignant ne commence donc pas par
 * « créer une classe » : c'est un administrateur qui la crée et y rattache
 * l'enseignant. Cette préparation reproduit ce cheminement réel.
 *
 * Idempotent : rejouable sans accumuler de groupes ni échouer sur un doublon.
 */

import { accounts } from './env.js'

const BASE = process.env.E2E_BASE_URL || 'http://localhost'
const API = `${BASE}/api/v1`

const GROUP_CODE = 'E2E-QA-GROUP'

/** Se connecte et renvoie { token, userId }. */
async function login({ email, password }) {
  const res = await fetch(`${API}/users/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!res.ok) {
    throw new Error(
      `Connexion impossible pour ${email} (HTTP ${res.status}). ` +
        'La stack est-elle lancée avec SEED_E2E_USERS=true ?'
    )
  }
  const { token } = await res.json()
  // La réponse ne contient que { token, refreshToken } : l'identifiant est
  // dans le claim `id` du JWT (voir User.controller.js).
  const payload = JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url').toString('utf8')
  )
  return { token, userId: payload.id }
}

/**
 * Comme login(), mais renvoie `{ error }` au lieu de lever : un compte qui exige une double authentification par
 * e-mail (c'est le cas des rôles d'administration) ne peut pas être automatisé, et ne doit pas bloquer tout le lot.
 */
async function tryLogin({ email, password }) {
  const res = await fetch(`${API}/users/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) return { error: `HTTP ${res.status}` }
  if (body.twoFactorRequired) return { error: 'double authentification par e-mail requise' }
  if (!body.token) return { error: 'réponse sans jeton' }
  const payload = JSON.parse(Buffer.from(body.token.split('.')[1], 'base64url').toString('utf8'))
  return { token: body.token, userId: payload.id }
}

const authed = (token) => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${token}`,
})

export default async function globalSetup() {
  const student = await login(accounts.student())
  const teacher = await login(accounts.teacher())

  // Créer le groupe exige un administrateur. S'il ne peut pas se connecter sans humain (2FA), on vérifie que le groupe
  // existe déjà (créé lors d'un passage précédent) ; sinon les parcours « classe » sont ignorés, pas le reste du lot.
  const admin = await tryLogin(accounts.admin())
  if (admin.error) {
    // En CI la stack est jetable et l'admin vient de .env.ci : un échec est une vraie régression, jamais un cas à ignorer.
    if (process.env.CI) throw new Error(`Connexion admin impossible en CI (${admin.error}).`)
    const mine = await fetch(`${API}/class-groups`, { headers: authed(teacher.token) })
    const list = mine.ok ? await mine.json() : []
    const present = (Array.isArray(list) ? list : (list.data ?? [])).some((g) => g.code === GROUP_CODE)
    process.env.E2E_GROUP_READY = present ? 'true' : 'false'
    console.warn(
      `[e2e] compte admin inutilisable (${admin.error}) : ` +
        (present
          ? `groupe « ${GROUP_CODE} » déjà présent, on continue.`
          : `groupe « ${GROUP_CODE} » absent : les parcours de l'espace classe sont ignorés. ` +
            'Créez-le une fois avec un administrateur (ou fournissez un compte admin sans 2FA), puis relancez.')
    )
    return
  }
  process.env.E2E_GROUP_READY = 'true'

  // ── Groupe classe, créé une seule fois ────────────────────────────────────
  const listRes = await fetch(`${API}/class-groups`, { headers: authed(admin.token) })
  const list = listRes.ok ? await listRes.json() : []
  const groups = Array.isArray(list) ? list : (list.data ?? [])
  let group = groups.find((g) => g.code === GROUP_CODE)

  if (!group) {
    const createRes = await fetch(`${API}/class-groups`, {
      method: 'POST',
      headers: authed(admin.token),
      body: JSON.stringify({
        name: 'Groupe E2E (tests automatisés)',
        description: 'Créé par e2e/global-setup.js — parcours QA.03 et QA.05.',
        level: 'Terminale',
        code: GROUP_CODE,
        score: 0,
      }),
    })
    if (!createRes.ok) {
      throw new Error(
        `Création du groupe refusée (HTTP ${createRes.status}). ` +
          "Le compte d'administration a-t-il bien le rôle 1 ou 4 ?"
      )
    }
    group = (await createRes.json()).data
  }

  const groupId = group.idClassGroup ?? group.id ?? group.classGroupId
  if (!groupId) throw new Error('Groupe créé mais identifiant introuvable dans la réponse.')

  // ── Rattachement des membres ─────────────────────────────────────────────
  // Un 409/400 signifie « déjà membre » : c'est le cas nominal au 2e passage,
  // on ne le traite donc pas comme une erreur.
  for (const [who, role] of [
    [teacher, 'teacher'],
    [student, 'student'],
  ]) {
    const res = await fetch(`${API}/class-groups/${groupId}/members`, {
      method: 'POST',
      headers: authed(admin.token),
      body: JSON.stringify({ userId: who.userId, role }),
    })
    if (!res.ok && ![400, 409].includes(res.status)) {
      throw new Error(`Ajout du membre ${role} refusé (HTTP ${res.status}).`)
    }
  }

  console.log(`[e2e] groupe « ${GROUP_CODE} » (id ${groupId}) prêt : 1 enseignant, 1 étudiant.`)
}
