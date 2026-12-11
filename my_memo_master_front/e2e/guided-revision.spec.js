/**
 * Parcours E2E de la révision adaptative (C-07.09) — vrai serveur, vraie base, vrai navigateur.
 *
 * Scénario nominal : l'étudiant a une séance de révision aujourd'hui (système Leitner de 3 cartes) ; il la lance depuis
 * le bouton du menu, règle la durée, révise les cartes proposées, termine, lit le bilan, et sa séance est validée.
 * Scénarios complémentaires : pause puis reprise après rechargement ; isolation entre utilisateurs ; mode libre
 * inchangé (une session Leitner hors parcours n'ouvre aucun parcours).
 *
 * L'état est monté par l'API (comme global-setup.js), jamais par l'interface : seul le parcours testé passe par l'écran.
 * Chaque test crée ses propres données (noms horodatés) : rejouable sans nettoyage ni collision.
 *
 * Prérequis : stack docker-compose lancée avec SEED_E2E_USERS=true (voir playwright.e2e.config.js). La correction des
 * cartes passe par le correcteur réel (Mistral, ou le repli local sans clé) : les réponses saisies sont EXACTEMENT les
 * réponses attendues pour que le résultat ne dépende pas de la qualité du correcteur.
 */
import { execFileSync } from 'node:child_process'
import { test, expect } from '@playwright/test'
import { accounts } from './env.js'

const BASE = process.env.E2E_BASE_URL || 'http://localhost'
const API = `${BASE}/api/v1`

const STUDENT = accounts.student()
const TEACHER = accounts.teacher()

const CARDS = [
  { statement: 'Capitale de la France ?', answer: 'Paris' },
  { statement: 'Résultat de 2 + 2 ?', answer: '4' },
  { statement: 'Couleur du ciel par temps clair ?', answer: 'Bleu' },
]

// Conteneur PostgreSQL de la stack docker-compose, pour vieillir un parcours : la pause automatique attend 10 minutes
// d'inactivité, et on ne rend pas ce délai configurable côté test (le front enverrait ses signes de vie trop tard).
const DB_CONTAINER = process.env.E2E_DB_CONTAINER || 'mymemomaster-postgres-1'

/** Recule le dernier signe de vie d'un parcours d'une heure (simule un étudiant parti sans mettre en pause). */
function ageRun(runId) {
  const user = process.env.PG_USER || execFileSync('docker', ['exec', DB_CONTAINER, 'printenv', 'POSTGRES_USER']).toString().trim()
  const db = process.env.PG_DB || execFileSync('docker', ['exec', DB_CONTAINER, 'printenv', 'POSTGRES_DB']).toString().trim()
  execFileSync('docker', [
    'exec', DB_CONTAINER, 'psql', '-U', user, '-d', db, '-c',
    `UPDATE "AdaptiveRevisionRun" SET "lastActivityAt" = now() - interval '1 hour', "activeSince" = now() - interval '1 hour' WHERE id = ${Number(runId)}`,
  ])
}

// ── Aides API ────────────────────────────────────────────────────────────────

async function apiLogin({ email, password }) {
  const res = await fetch(`${API}/users/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!res.ok) throw new Error(`Connexion impossible pour ${email} (HTTP ${res.status}) : stack lancée avec SEED_E2E_USERS=true ?`)
  return (await res.json()).token
}

async function call(token, method, path, body) {
  const res = await fetch(`${API}/${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, data: text ? JSON.parse(text) : null }
}

/** Date locale du jour au format YYYY-MM-DD (le serveur compare avec la date du jour). */
function today() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Crée un système Leitner de trois cartes à réponse ouverte et une séance de révision aujourd'hui. */
async function seedSession(token, label) {
  const stamp = Date.now()
  // Le serveur refuse les séances qui se chevauchent (409) : les séances du jour laissées par les tests précédents
  // (même créneau 06:00–23:00) sont supprimées d'abord, après abandon de leurs parcours ouverts.
  const open = await call(token, 'GET', 'adaptive-revisions/open')
  for (const run of open.data ?? []) {
    await call(token, 'POST', `adaptive-revisions/${run.runId}/abandon`, { expectedVersion: run.version })
  }
  const existing = await call(token, 'GET', 'revision-sessions/today')
  for (const s of existing.data?.data ?? []) await call(token, 'DELETE', `revision-sessions/${s.id}`)
  const created = async (path, body) => {
    const resp = await call(token, 'POST', path, body)
    if (![200, 201].includes(resp.status)) throw new Error(`POST ${path} refusé (HTTP ${resp.status}) : ${JSON.stringify(resp.data)}`)
    return resp.data?.data ?? resp.data
  }

  const system = await created('leitnersystems', { name: `E2E ARE ${stamp}` })
  const idSystem = system.idSystem ?? system.id
  // Cinq boîtes comme un vrai système : avec une seule, une carte réussie n'a nulle part où monter et reste due.
  let idBox = null
  for (const [i, intervall] of [1, 2, 4, 8, 16].entries()) {
    const box = await created('leitnerboxes', { level: i + 1, intervall, color: 0x3366ff, idSystem })
    if (i === 0) idBox = box.idBox ?? box.id
  }

  for (const [i, card] of CARDS.entries()) {
    const question = await created('questions', { statement: card.statement, questionPosition: i, type: 'open', content: null })
    const idQuestion = question.idQuestion ?? question.id
    await created('responses', { content: card.answer, correction: true, idQuestion })
    await created('leitnercards', { idQuestion, idSystem, idBox })
  }

  const session = await created('revision-sessions', {
    name: `${label} ${stamp}`,
    date: today(),
    startTime: '06:00',
    endTime: '23:00',
    idSystem,
  })
  return { idSystem, sessionId: session.id ?? session.idRevisionSession, name: `${label} ${stamp}` }
}

/**
 * Isole la journée de l'étudiant de test : les autres séances du jour sont marquées faites et les parcours ouverts
 * abandonnés. Sans cela, les données des exécutions précédentes (compte partagé) rendent le bouton du menu ambigu
 * (plusieurs séances → renvoi vers la to-do) et le test dépendrait de l'historique de la base.
 */
async function isolateToday(token, keepSessionId) {
  const todaySessions = await call(token, 'GET', 'revision-sessions/today')
  for (const s of todaySessions.data?.data ?? []) {
    if (s.id !== keepSessionId && !s.isDone) await call(token, 'PUT', `revision-sessions/${s.id}/done`, { isDone: true })
  }
  const open = await call(token, 'GET', 'adaptive-revisions/open')
  for (const run of open.data ?? []) {
    await call(token, 'POST', `adaptive-revisions/${run.runId}/abandon`, { expectedVersion: run.version })
  }
}

/** Connexion par le formulaire réel. */
async function login(page, { email, password }) {
  // Les badges gagnés pendant la révision (« Première révision »…) ouvrent une modale qui bloque les clics :
  // elle est refermée dès qu'elle apparaît, comme le ferait l'étudiant.
  await page.addLocatorHandler(page.getByTestId('badge-celebration'), async (dialog) => {
    await dialog.getByRole('button').first().click()
  })
  await page.goto('/auth')
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(password)
  await page.getByRole('button', { name: 'Valider' }).click()
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 })
}

/** Réponses saisies pour la carte affichée : celle attendue, lue dans le jeu de données par l'énoncé. */
async function answerCurrentCard(page) {
  const statement = (await page.locator('#session-question-statement').innerText()).trim()
  const card = CARDS.find((c) => statement.includes(c.statement.replace(' ?', '')))
  expect(card, `énoncé inattendu : « ${statement} »`).toBeTruthy()
  await page.getByLabel('Saisissez votre réponse').fill(card.answer)
  await page.getByRole('button', { name: 'Valider' }).click()
  await page.getByRole('button', { name: 'Continuer' }).click({ timeout: 30000 })
}

// ── Scénarios ────────────────────────────────────────────────────────────────

test.describe('C-07.09 — révision adaptative de bout en bout', () => {
  test('lancement depuis le menu, révision des cartes, bilan et séance validée', async ({ page }) => {
    const token = await apiLogin(STUDENT)
    const seeded = await seedSession(token, 'ARE nominal')
    await isolateToday(token, seeded.sessionId)
    await login(page, STUDENT)

    // 1. Le bouton du menu propose la séance du jour (il n'existe que s'il y a quelque chose à réviser)
    const launch = page.getByTestId('revision-launch')
    await expect(launch).toBeVisible({ timeout: 15000 })
    await launch.click()
    await expect(page).toHaveURL(/\/guided-revision\/(start\/)?\d+/)

    // 2. Écran de préparation : durée, puis démarrage
    if (/\/guided-revision\/start\//.test(page.url())) {
      await expect(page.getByTestId('guided-start')).toBeVisible()
      await page.getByLabel('Durée à consacrer (minutes)').fill('20')
      await page.getByTestId('guided-start').getByRole('button', { name: 'Commencer ma révision' }).click()
    }

    // 3. Accueil du parcours : activité proposée = révision des cartes (cartes dues, aucune carte mentale liée)
    await expect(page.getByTestId('guided-proposal')).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('heading', { name: 'Révision des cartes' })).toBeVisible()
    await expect(page.getByTestId('guided-remaining')).toBeVisible()
    await page.getByTestId('guided-start-activity').click()

    // 4. Session de cartes, avec le bandeau du parcours au-dessus
    await expect(page).toHaveURL(/flashcardssession\/\d+\?.*run=\d+/)
    await expect(page.getByRole('region', { name: 'Parcours de révision' })).toBeVisible()
    for (let i = 0; i < CARDS.length; i++) await answerCurrentCard(page)
    await expect(page.getByTestId('average-score')).toBeVisible({ timeout: 30000 })

    // 5. Suite choisie par le serveur ; on termine quand il n'a plus rien d'utile ou à la demande
    await expect(page.getByTestId('guided-next')).toBeEnabled({ timeout: 30000 })
    await page.getByTestId('guided-next').click()
    // Le serveur choisit la suite : soit le bilan (plus rien d'utile), soit une autre activité qu'on n'a pas besoin de
    // faire pour ce test. Dans les deux cas le parcours est encore ouvert : on le termine, puis on lit le bilan.
    const hubFinish = page.getByTestId('guided-hub-finish').or(page.getByTestId('guided-finish'))
    await expect(hubFinish).toBeVisible({ timeout: 15000 })
    await hubFinish.click()
    await page.getByRole('dialog').getByRole('button', { name: 'Confirmer' }).click()
    await expect(page.getByRole('heading', { name: 'Bilan de votre révision' })).toBeVisible({ timeout: 15000 })

    // 6. Bilan : effort, résultats, créneau validé
    await expect(page.getByRole('heading', { name: 'Bilan de votre révision' })).toBeVisible({ timeout: 15000 })
    await expect(page.getByTestId('guided-recall')).toBeVisible()
    await expect(page.getByTestId('guided-slot-validated')).toBeVisible()

    // 7. Côté serveur : la séance planifiée est bien validée, et aucun parcours n'est resté ouvert pour elle
    const session = await call(token, 'GET', `revision-sessions/${seeded.sessionId}`)
    expect((session.data?.data ?? session.data).isDone).toBe(true)
    const open = await call(token, 'GET', 'adaptive-revisions/open')
    expect(open.data.some((run) => run.revisionSessionId === seeded.sessionId)).toBe(false)
  })

  test('pause puis reprise après un rechargement : le parcours est retrouvé, pas recréé', async ({ page }) => {
    const token = await apiLogin(STUDENT)
    const seeded = await seedSession(token, 'ARE pause')
    await isolateToday(token, seeded.sessionId)
    await login(page, STUDENT)

    await page.goto(`/guided-revision/start/${seeded.sessionId}`)
    await page.getByTestId('guided-start').getByRole('button', { name: 'Commencer ma révision' }).click()
    await expect(page.getByTestId('guided-proposal')).toBeVisible({ timeout: 15000 })
    const runUrl = page.url()

    await page.getByTestId('guided-hub-pause').click()
    await expect(page.getByTestId('guided-paused')).toBeVisible()

    // Rechargement complet : le serveur est la source de vérité, l'état « en pause » doit survivre
    await page.reload()
    await expect(page.getByTestId('guided-paused')).toBeVisible({ timeout: 15000 })
    expect(page.url()).toBe(runUrl)

    // Relancer la séance depuis la préparation ouvre le MÊME parcours (aucun doublon)
    const before = await call(token, 'GET', 'adaptive-revisions/open')
    await page.goto(`/guided-revision/start/${seeded.sessionId}`)
    await page.getByTestId('guided-start').getByRole('button', { name: 'Commencer ma révision' }).click()
    await expect(page.getByTestId('guided-proposal')).toBeVisible({ timeout: 15000 })
    const after = await call(token, 'GET', 'adaptive-revisions/open')
    const mine = (runs) => runs.filter((r) => r.revisionSessionId === seeded.sessionId)
    expect(mine(after.data)).toHaveLength(1)
    expect(mine(after.data)[0].runId).toBe(mine(before.data)[0].runId)

    // Nettoyage : un parcours laissé ouvert fausserait le bouton du menu des autres tests
    const runId = mine(after.data)[0].runId
    const view = await call(token, 'GET', `adaptive-revisions/${runId}`)
    await call(token, 'POST', `adaptive-revisions/${runId}/abandon`, { expectedVersion: view.data.version })
  })

  test('isolation : un autre utilisateur ne peut ni lire ni piloter le parcours', async ({ page }) => {
    const studentToken = await apiLogin(STUDENT)
    const teacherToken = await apiLogin(TEACHER)
    const seeded = await seedSession(studentToken, 'ARE isolation')

    const started = await call(studentToken, 'POST', 'adaptive-revisions', { revisionSessionId: seeded.sessionId, allocatedSeconds: 600 })
    expect([200, 201]).toContain(started.status)
    const runId = started.data.runId

    for (const [method, path, body] of [
      ['GET', `adaptive-revisions/${runId}`],
      ['GET', `adaptive-revisions/${runId}/summary`],
      ['POST', `adaptive-revisions/${runId}/pause`, { expectedVersion: started.data.version }],
      ['POST', `adaptive-revisions/${runId}/abandon`, { expectedVersion: started.data.version }],
    ]) {
      const resp = await call(teacherToken, method, path, body)
      expect([403, 404], `${method} ${path} → HTTP ${resp.status}`).toContain(resp.status)
    }
    // Et il ne peut pas non plus démarrer un parcours sur la séance d'un autre
    const stolen = await call(teacherToken, 'POST', 'adaptive-revisions', { revisionSessionId: seeded.sessionId })
    expect([403, 404]).toContain(stolen.status)

    // Le parcours de l'étudiant est intact
    const view = await call(studentToken, 'GET', `adaptive-revisions/${runId}`)
    expect(view.status).toBe(200)
    expect(view.data.status).toBe('active')
    await call(studentToken, 'POST', `adaptive-revisions/${runId}/abandon`, { expectedVersion: view.data.version })

    // Sans session, la page d'un parcours renvoie vers /auth
    await page.goto(`/guided-revision/${runId}`)
    await expect(page).toHaveURL(/\/auth/, { timeout: 15000 })
  })

  test('mode libre inchangé : une session Leitner hors parcours n’ouvre aucun parcours', async ({ page }) => {
    const token = await apiLogin(STUDENT)
    const seeded = await seedSession(token, 'ARE libre')
    await isolateToday(token, seeded.sessionId)
    const before = await call(token, 'GET', 'adaptive-revisions/open')
    await login(page, STUDENT)

    await page.goto(`/flashcardssession/${seeded.idSystem}`)
    await expect(page.getByRole('region', { name: 'Parcours de révision' })).toHaveCount(0)
    await answerCurrentCard(page)

    const after = await call(token, 'GET', 'adaptive-revisions/open')
    expect(after.data).toHaveLength(before.data.length)
  })

  test('parcours quitté sans pause : mis en pause automatiquement, repris depuis l’accueil là où il en était', async ({ page }) => {
    const token = await apiLogin(STUDENT)
    const seeded = await seedSession(token, 'ARE départ')
    await isolateToday(token, seeded.sessionId)

    // L'étudiant démarre puis « part » : onglet fermé, aucune pause envoyée (on vieillit simplement le parcours)
    const started = await call(token, 'POST', 'adaptive-revisions', { revisionSessionId: seeded.sessionId, allocatedSeconds: 1200 })
    expect([200, 201]).toContain(started.status)
    const runId = started.data.runId
    ageRun(runId)

    // Côté serveur : lu après l'absence, le parcours est en pause et le temps d'absence n'a pas été décompté
    const open = await call(token, 'GET', 'adaptive-revisions/open')
    const mine = open.data.find((r) => r.runId === runId)
    expect(mine.status).toBe('paused')
    expect(mine.remainingSeconds).toBeGreaterThan(1100)

    // Côté écran : le bloc de l'accueil propose de reprendre
    await login(page, STUDENT)
    const card = page.getByTestId('guided-resume-card')
    await expect(card).toBeVisible({ timeout: 15000 })
    await expect(card).toContainText('Votre révision est en pause')
    await page.getByTestId('guided-resume-btn').click()

    // Accueil du parcours : écran de reprise (et non le bilan), puis la reprise redonne une activité
    await expect(page).toHaveURL(new RegExp(`/guided-revision/${runId}$`))
    await expect(page.getByTestId('guided-paused')).toBeVisible({ timeout: 15000 })
    await expect(page.getByRole('heading', { name: 'Bilan de votre révision' })).toHaveCount(0)
    await page.getByTestId('guided-start-activity').click()
    await expect(page).toHaveURL(/flashcardssession\/\d+\?.*run=\d+/, { timeout: 15000 })
    await expect(page.getByRole('region', { name: 'Parcours de révision' })).toBeVisible()

    const view = await call(token, 'GET', `adaptive-revisions/${runId}`)
    expect(view.data.status).toBe('active')
    expect(view.data.remainingSeconds).toBeGreaterThan(1100)

    // Nettoyage : un parcours laissé ouvert fausserait les autres scénarios
    await call(token, 'POST', `adaptive-revisions/${runId}/abandon`, { expectedVersion: view.data.version })
  })

  test('signe de vie : un écran ouvert garde le parcours actif, et le bloc d’accueil est absent sans parcours ouvert', async ({ page }) => {
    const token = await apiLogin(STUDENT)
    const seeded = await seedSession(token, 'ARE présence')
    await isolateToday(token, seeded.sessionId)

    // Sans parcours ouvert : pas de bloc « Reprendre » sur l'accueil
    await login(page, STUDENT)
    await expect(page.getByTestId('guided-resume-card')).toHaveCount(0)

    // Un parcours démarré depuis l'écran envoie un signe de vie dès l'ouverture de l'accueil du parcours
    await page.goto(`/guided-revision/start/${seeded.sessionId}`)
    const heartbeat = page.waitForRequest((req) => /adaptive-revisions\/\d+\/heartbeat$/.test(req.url()) && req.method() === 'POST')
    await page.getByTestId('guided-start').getByRole('button', { name: 'Commencer ma révision' }).click()
    await expect(page.getByTestId('guided-proposal')).toBeVisible({ timeout: 15000 })
    await heartbeat

    const open = await call(token, 'GET', 'adaptive-revisions/open')
    const run = open.data.find((r) => r.revisionSessionId === seeded.sessionId)
    expect(run.status).toBe('active')

    // Quitter l'écran du parcours (retour à l'accueil) laisse le parcours ouvert, repris par le bloc d'accueil
    await page.goto('/')
    await expect(page.getByTestId('guided-resume-card')).toBeVisible({ timeout: 15000 })
    const view = await call(token, 'GET', `adaptive-revisions/${run.runId}`)
    await call(token, 'POST', `adaptive-revisions/${run.runId}/abandon`, { expectedVersion: view.data.version })
  })
})
