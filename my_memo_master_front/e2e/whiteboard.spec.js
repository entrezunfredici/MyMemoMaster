/**
 * Parcours E2E du tableau blanc — vrai serveur, vraie base, vrai navigateur.
 *
 * Scénarios :
 *   1. L'enseignant crée un tableau depuis la liste, dessine, recharge : le trait est conservé (enregistrement réel).
 *   2. Isolation puis partage : un élève ne voit pas le tableau d'un autre ; une fois la zone partagée en lecture il
 *      voit le trait sans pouvoir dessiner ; une fois le droit de création accordé il dessine, et l'enseignant
 *      retrouve son trait.
 *   3. Archivage : un tableau archivé quitte la liste, apparaît dans les archives, passe en lecture seule, puis revient.
 *
 * L'état de départ est monté par l'API (comme global-setup.js), jamais par l'interface : seul le parcours testé passe
 * par l'écran. Chaque test crée son tableau (titre horodaté) : rejouable sans nettoyage ni collision.
 *
 * Prérequis : stack docker-compose lancée avec SEED_E2E_USERS=true (voir playwright.e2e.config.js).
 */
import { test, expect } from '@playwright/test'
import { accounts } from './env.js'

const BASE = process.env.E2E_BASE_URL || 'http://localhost'
const API = `${BASE}/api/v1`

const STUDENT = accounts.student()
const TEACHER = accounts.teacher()

// ── Aides API ────────────────────────────────────────────────────────────────

async function apiLogin({ email, password }) {
  const res = await fetch(`${API}/users/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!res.ok) throw new Error(`Connexion impossible pour ${email} (HTTP ${res.status}) : stack lancée avec SEED_E2E_USERS=true ?`)
  const { token } = await res.json()
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'))
  return { token, userId: payload.id }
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

/** Crée un tableau pour l'enseignant et renvoie { id, zoneId }. */
async function createBoard(token, title) {
  const created = await call(token, 'POST', 'whiteboards', { title })
  if (created.status !== 201) throw new Error(`Création du tableau refusée (HTTP ${created.status}) : ${JSON.stringify(created.data)}`)
  const board = created.data.data
  return { id: board.id, zoneId: board.zones.find((zone) => zone.isDefault).id }
}

const uuid = () => crypto.randomUUID()

/** Un trait posé par l'API (état de départ). */
async function addStroke(token, boardId, zoneId) {
  const resp = await call(token, 'POST', `whiteboards/${boardId}/operations`, {
    operations: [
      {
        operationId: uuid(),
        kind: 'object.create',
        objectId: uuid(),
        zoneId,
        type: 'stroke',
        geometry: { x: 100, y: 100, width: 80, height: 40 },
        style: { color: '#1e293b', width: 6 },
        payload: { points: [0, 0, 30, 20, 80, 40] },
      },
    ],
  })
  expect(resp.data.data[0].status).toBe('applied')
}

// ── Aides interface ──────────────────────────────────────────────────────────

/** Connexion par le formulaire réel, pas par injection de jeton. */
async function login(page, { email, password }) {
  await page.goto('/auth')
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(password)
  await page.getByRole('button', { name: 'Valider' }).click()
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 })
}

const canvasOf = (page) => page.getByTestId('whiteboard-canvas')

/** Nombre de pixels non transparents des couches du canvas : 0 = tableau vide. */
const inkPixels = (page) =>
  canvasOf(page).evaluate((el) => {
    let count = 0
    for (const canvas of el.querySelectorAll('canvas')) {
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
      for (let i = 3; i < data.length; i += 4) if (data[i] > 0) count += 1
    }
    return count
  })

/** Trace une courbe à la souris dans le canvas, à partir d'un décalage donné. */
async function drawStroke(page, offset = { x: 200, y: 200 }) {
  const box = await canvasOf(page).boundingBox()
  const x = box.x + offset.x
  const y = box.y + offset.y
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= 20; i += 1) await page.mouse.move(x + i * 8, y + Math.sin(i / 3) * 30)
  await page.mouse.up()
}

const stamp = () => `E2E tableau ${Date.now()}-${Math.floor(Math.random() * 1000)}`

// ── Parcours ─────────────────────────────────────────────────────────────────

test.describe('Tableau blanc', () => {
  test('enseignant : crée un tableau, dessine, et retrouve son trait après rechargement', async ({ page }) => {
    const title = stamp()
    await login(page, TEACHER)

    await page.goto('/whiteboards')
    await page.getByTestId('whiteboard-title').fill(title)
    await page.getByTestId('whiteboard-create').click()
    await page.getByRole('link', { name: title }).click()
    await expect(page.getByTestId('whiteboard-name')).toHaveText(title)
    await expect(canvasOf(page).locator('canvas').first()).toBeVisible()
    expect(await inkPixels(page)).toBe(0)

    await drawStroke(page)
    expect(await inkPixels(page)).toBeGreaterThan(200)
    await expect(page.getByTestId('whiteboard-save-state')).toHaveText('Enregistré', { timeout: 10000 })

    await page.reload()
    await expect(canvasOf(page).locator('canvas').first()).toBeVisible()
    await expect.poll(() => inkPixels(page), { timeout: 10000 }).toBeGreaterThan(200)
  })

  test("l'élève ne voit pas le tableau d'un autre, puis le consulte en lecture seule, puis y dessine une fois autorisé", async ({ page, browser }) => {
    const teacher = await apiLogin(TEACHER)
    const student = await apiLogin(STUDENT)
    const board = await createBoard(teacher.token, stamp())
    await addStroke(teacher.token, board.id, board.zoneId)

    await login(page, STUDENT)

    // 1. Pas de partage : le tableau n'existe pas pour l'élève
    await page.goto(`/whiteboards/${board.id}`)
    await expect(page.getByTestId('whiteboard-missing')).toBeVisible()

    // 2. Lecture seule
    const grant = (actions) =>
      call(teacher.token, 'PUT', `whiteboards/${board.id}/zones/${board.zoneId}/permissions`, {
        subjectType: 'user',
        subjectId: student.userId,
        actions,
      })
    expect((await grant(['read'])).status).toBe(201)
    await page.goto(`/whiteboards/${board.id}`)
    await expect(page.getByTestId('whiteboard-readonly')).toBeVisible()
    // En lecture seule, les outils d'écriture sont retirés de la barre et la main est l'outil actif
    await expect(page.getByTestId('tool-pen')).toHaveCount(0)
    await expect(page.getByTestId('tool-pan')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => inkPixels(page), { timeout: 10000 }).toBeGreaterThan(50)
    // Un glisser déplace la vue (main) : aucun objet ne doit être créé côté serveur
    await drawStroke(page, { x: 300, y: 300 })
    const unchanged = await call(teacher.token, 'GET', `whiteboards/${board.id}/objects`)
    expect(unchanged.data.data).toHaveLength(1)

    // 3. Droit de création accordé : l'élève dessine, l'enseignant le retrouve
    expect((await grant(['read', 'create'])).status).toBe(200)
    await page.goto(`/whiteboards/${board.id}`)
    await expect(page.getByTestId('whiteboard-readonly')).toHaveCount(0)
    await expect(page.getByTestId('tool-pen')).toBeVisible()
    await expect.poll(() => inkPixels(page), { timeout: 10000 }).toBeGreaterThan(50)
    const start = await inkPixels(page)
    await drawStroke(page, { x: 300, y: 300 })
    expect(await inkPixels(page)).toBeGreaterThan(start)
    await expect(page.getByTestId('whiteboard-save-state')).toHaveText('Enregistré', { timeout: 10000 })

    const objects = await call(teacher.token, 'GET', `whiteboards/${board.id}/objects`)
    expect(objects.data.data).toHaveLength(2)
    // L'auteur est toujours l'utilisateur authentifié
    expect(objects.data.data.map((object) => object.createdBy)).toContain(student.userId)

    // L'enseignant ouvre le tableau dans son propre navigateur
    const teacherContext = await browser.newContext()
    const teacherPage = await teacherContext.newPage()
    await login(teacherPage, TEACHER)
    await teacherPage.goto(`/whiteboards/${board.id}`)
    await expect(teacherPage.getByTestId('whiteboard-name')).toBeVisible()
    await expect.poll(() => inkPixels(teacherPage), { timeout: 10000 }).toBeGreaterThan(start)
    await teacherContext.close()
  })

  test('enseignant : archive un tableau (lecture seule), le retrouve dans les archives et le restaure', async ({ page }) => {
    const teacher = await apiLogin(TEACHER)
    const title = stamp()
    const board = await createBoard(teacher.token, title)
    await login(page, TEACHER)

    await page.goto('/whiteboards')
    const row = page.getByTestId('whiteboard-item').filter({ hasText: title })
    await row.getByRole('button', { name: 'Archiver' }).click()
    await expect(page.getByTestId('whiteboard-item').filter({ hasText: title })).toHaveCount(0)

    await page.getByLabel('Voir les archives').check()
    const archived = page.getByTestId('whiteboard-item').filter({ hasText: title })
    await expect(archived).toHaveCount(1)

    await page.goto(`/whiteboards/${board.id}`)
    await expect(page.getByTestId('whiteboard-archived')).toBeVisible()
    await expect(page.getByTestId('tool-pen')).toHaveCount(0)

    await page.goto('/whiteboards')
    await page.getByLabel('Voir les archives').check()
    await page.getByTestId('whiteboard-item').filter({ hasText: title }).getByRole('button', { name: 'Restaurer' }).click()
    await page.getByLabel('Voir les archives').uncheck()
    await expect(page.getByTestId('whiteboard-item').filter({ hasText: title })).toHaveCount(1)
  })
})
