/**
 * Session web par cookie httpOnly contre la VRAIE API (DECISIONS 2026-12-12).
 *
 * Complète e2e-a11y/session-cookie.spec.js (API simulée : comportement du front) en prouvant ce que seule la
 * vraie API peut prouver : le cookie `mmm_refresh` est posé avec les bons attributs, JavaScript ne peut pas
 * le lire, il survit à un rechargement, pivote à chaque renouvellement et disparaît à la déconnexion.
 *
 * Prérequis : stack docker-compose lancée avec SEED_E2E_USERS=true et une API qui contient cette
 * fonctionnalité (`docker compose --profile dev up -d --build`). Voir playwright.e2e.config.js.
 * Lancement : `npm run test:e2e -- session-cookie`.
 */
import { test, expect } from '@playwright/test'
import { accounts } from './env.js'

const STUDENT = accounts.student()
const COOKIE = 'mmm_refresh'

async function login(page, { email, password }) {
  await page.goto('/auth')
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(password)
  await page.getByRole('button', { name: 'Valider' }).click()
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 })
}

const sessionCookie = async (context) => (await context.cookies()).find((c) => c.name === COOKIE)

test.describe('session web par cookie httpOnly (vraie API)', () => {
  test('connexion - le cookie est httpOnly, SameSite=Lax, limité à /api/v1/users, et JavaScript ne le voit pas', async ({ page, context }) => {
    await login(page, STUDENT)

    const cookie = await sessionCookie(context)
    expect(cookie, 'cookie mmm_refresh posé par l\'API').toBeTruthy()
    expect(cookie.httpOnly).toBe(true)
    expect(cookie.sameSite).toBe('Lax')
    expect(cookie.path).toBe('/api/v1/users')
    expect(cookie.expires).toBeGreaterThan(Date.now() / 1000)

    expect(await page.evaluate(() => document.cookie)).not.toContain(COOKIE)
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('auth') || '{}'))
    expect(stored).not.toHaveProperty('token')
    expect(stored).not.toHaveProperty('refreshToken')
  })

  test('rechargement - la session continue grâce au cookie et le refresh token pivote', async ({ page, context }) => {
    await login(page, STUDENT)
    const before = (await sessionCookie(context)).value

    await page.goto('/flashcards')
    await page.waitForLoadState('networkidle')

    await expect(page).toHaveURL(/\/flashcards$/)
    const after = (await sessionCookie(context)).value
    expect(after).not.toBe(before)
  })

  test('cookie supprimé - le rechargement d\'une page privée renvoie vers /auth', async ({ page, context }) => {
    await login(page, STUDENT)
    await context.clearCookies({ name: COOKIE })

    await page.goto('/flashcards')

    await expect(page).toHaveURL(/\/auth$/, { timeout: 15000 })
  })

  test('déconnexion - le cookie est effacé et ne rouvre plus la session', async ({ page, context }) => {
    await login(page, STUDENT)
    const oldValue = (await sessionCookie(context)).value

    await page.goto('/profile')
    await page.getByRole('button', { name: 'Se déconnecter' }).click()
    await expect(page).toHaveURL(/\/auth$/, { timeout: 15000 })
    expect(await sessionCookie(context)).toBeUndefined()

    // L'ancien refresh token est révoqué côté serveur : même rejoué à la main, il est refusé
    const replay = await page.request.post('/api/v1/users/refresh-token', {
      headers: { 'X-Auth-Mode': 'cookie', Cookie: `${COOKIE}=${oldValue}` },
      data: {},
    })
    expect(replay.status()).toBe(401)
  })

  test('refresh-token sans en-tête X-Auth-Mode - la réponse garde le refresh token dans le corps (compatibilité mobile)', async ({ page }) => {
    const res = await page.request.post('/api/v1/users/login', { data: { email: STUDENT.email, password: STUDENT.password } })
    expect(res.status()).toBe(200)
    const body = await res.json()
    expect(body.token).toBeTruthy()
    expect(body.refreshToken).toBeTruthy()
    expect(res.headers()['set-cookie']).toBeUndefined()
  })
})
