/**
 * Session web par cookie httpOnly (DECISIONS 2026-12-12) : comportement du front dans un vrai navigateur.
 *
 * L'API est simulée (comme les autres specs de ce dossier) : ces tests prouvent ce que FAIT LE FRONT — il
 * demande le mode cookie, n'écrit aucun jeton dans le localStorage, redemande un jeton d'accès après un
 * rechargement, ferme la session si le cookie est refusé et la garde si l'API est injoignable. Le cookie
 * lui-même (httpOnly, Secure, SameSite, rotation) est posé par l'API : il est vérifié contre la vraie API
 * par e2e/session-cookie.spec.js (stack docker-compose) et par les tests Jest de l'API.
 */
import { test, expect } from '@playwright/test'

test.skip(!!process.env.A11Y_BASE_URL, 'API simulée : réservé à la version buildée locale')

const USER = { userId: 7, id: 7, roleId: 2, name: 'Élève Test', email: 'eleve@example.test' }
// Le front lit l'identifiant dans la charge utile du JWT : header.payload.signature (base64 sans contrôle de signature)
const jwt = (id) => `h.${Buffer.from(JSON.stringify({ id })).toString('base64')}.s`
const ACCESS_TOKEN = jwt(7)
const REFRESHED_TOKEN = jwt(7) + 'x'

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

/**
 * Simule l'API et journalise ce que le front lui envoie.
 *
 * @param {import('@playwright/test').Page} page - Page à instrumenter
 * @param {string} origin - Origine du front (les appels vers cette origine ne sont pas simulés)
 * @param {{ refresh?: 'ok'|'refused'|'down' }} [options] - Comportement du renouvellement
 * @returns {{ calls: Array<{ path: string, method: string, headers: Record<string,string> }> }} Journal des appels
 */
async function mockApi(page, origin, { refresh = 'ok' } = {}) {
  const calls = []
  await page.route((url) => url.origin !== origin && url.protocol.startsWith('http'), (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname.replace(/^.*\/api\/v1\//, '')
    calls.push({ path, method: request.method(), headers: request.headers() })

    if (path === 'users/login') return json(route, { token: ACCESS_TOKEN })
    if (path === 'users/refresh-token') {
      if (refresh === 'down') return route.abort('connectionrefused')
      if (refresh === 'refused') return json(route, { message: 'Token de rafraîchissement invalide ou expiré.' }, 401)
      return json(route, { token: REFRESHED_TOKEN })
    }
    if (path === 'users/logout') return json(route, { message: 'Déconnexion réussie.' })
    if (path === `users/${USER.userId}`) return json(route, USER)
    if (path.startsWith('onboardingState')) return json(route, { tour_seen: true })
    return json(route, { data: [] })
  })
  return { calls }
}

const refreshCalls = (calls) => calls.filter((c) => c.path === 'users/refresh-token')
const storedAuth = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('auth') || 'null'))

// Session « ouverte » telle que le front web la persiste désormais : identité seulement, aucun jeton.
const PERSISTED = { authenticated: true, user: { userId: 7, id: 7, roleId: 2, name: 'Élève Test' } }

test.describe('session web par cookie httpOnly', () => {
  test('connexion - demande le mode cookie et n\'écrit aucun jeton dans le localStorage', async ({ page, baseURL }) => {
    const origin = new URL(baseURL).origin
    const { calls } = await mockApi(page, origin)

    await page.goto('/auth')
    await page.locator('#login-email').fill('eleve@example.test')
    await page.locator('#login-password').fill('MotDePasse123!')
    await page.getByRole('button', { name: 'Valider' }).click()
    await expect(page).toHaveURL(/\/$/, { timeout: 15000 })

    const login = calls.find((c) => c.path === 'users/login')
    expect(login.headers['x-auth-mode']).toBe('cookie')

    const stored = await storedAuth(page)
    expect(stored.authenticated).toBe(true)
    expect(stored).not.toHaveProperty('token')
    expect(stored).not.toHaveProperty('refreshToken')
    const everything = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))
    expect(everything).not.toContain(ACCESS_TOKEN)
  })

  test('rechargement - cookie valide - la session continue sans repasser par /auth', async ({ page, baseURL }) => {
    const origin = new URL(baseURL).origin
    const { calls } = await mockApi(page, origin)
    await page.addInitScript((s) => localStorage.setItem('auth', JSON.stringify(s)), PERSISTED)

    await page.goto('/profile')
    await page.waitForLoadState('networkidle')

    await expect(page).toHaveURL(/\/profile$/)
    const refreshes = refreshCalls(calls)
    expect(refreshes.length).toBeGreaterThanOrEqual(1)
    expect(refreshes[0].headers['x-auth-mode']).toBe('cookie')
    // Le premier renouvellement part sans jeton d'accès (il n'en existe pas encore) ni corps de refresh token
    expect(refreshes[0].headers.authorization).toBeUndefined()
    expect(refreshes[0].method).toBe('POST')

    // Les appels suivants portent le jeton obtenu, tenu en mémoire
    const profileCall = calls.find((c) => c.path === 'users/7')
    expect(profileCall.headers.authorization).toBe(`Bearer ${REFRESHED_TOKEN}`)
    expect(await storedAuth(page)).not.toHaveProperty('token')
  })

  test('rechargement - cookie refusé (401) - la session est fermée et la page renvoie vers /auth', async ({ page, baseURL }) => {
    const origin = new URL(baseURL).origin
    await mockApi(page, origin, { refresh: 'refused' })
    await page.addInitScript((s) => localStorage.setItem('auth', JSON.stringify(s)), PERSISTED)

    await page.goto('/profile')

    await expect(page).toHaveURL(/\/auth$/, { timeout: 10000 })
    expect((await storedAuth(page)).authenticated).toBe(false)
  })

  test('rechargement - API injoignable - la session est conservée, pas de déconnexion', async ({ page, baseURL }) => {
    const origin = new URL(baseURL).origin
    await mockApi(page, origin, { refresh: 'down' })
    await page.addInitScript((s) => {
      // Une seule fois : sinon chaque rechargement réécrirait la session
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem('auth', JSON.stringify(s))
        sessionStorage.setItem('seeded', '1')
      }
    }, PERSISTED)

    await page.goto('/profile')
    await page.waitForLoadState('networkidle')

    await expect(page).not.toHaveURL(/\/auth/)
    expect((await storedAuth(page)).authenticated).toBe(true)
  })

  test('ancienne session (jetons dans le localStorage) - ils sont purgés au premier chargement', async ({ page, baseURL }) => {
    const origin = new URL(baseURL).origin
    await mockApi(page, origin)
    const legacy = { ...PERSISTED, token: 'ancien-jwt-secret', refreshToken: 'ancien-refresh-secret' }
    await page.addInitScript((s) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem('auth', JSON.stringify(s))
        sessionStorage.setItem('seeded', '1')
      }
    }, legacy)

    await page.goto('/profile')
    await page.waitForLoadState('networkidle')

    const raw = await page.evaluate(() => localStorage.getItem('auth'))
    expect(raw).not.toContain('ancien-jwt-secret')
    expect(raw).not.toContain('ancien-refresh-secret')
  })

  test('déconnexion - demande la révocation à l\'API et ne renouvelle plus la session', async ({ page, baseURL }) => {
    const origin = new URL(baseURL).origin
    const { calls } = await mockApi(page, origin)
    await page.addInitScript((s) => localStorage.setItem('auth', JSON.stringify(s)), PERSISTED)

    await page.goto('/profile')
    await page.waitForLoadState('networkidle')
    const refreshesBefore = refreshCalls(calls).length

    await page.getByRole('button', { name: 'Se déconnecter' }).click()
    await expect(page).toHaveURL(/\/auth$/, { timeout: 10000 })

    const logout = calls.find((c) => c.path === 'users/logout')
    expect(logout).toBeTruthy()
    expect(logout.method).toBe('POST')
    expect(logout.headers['x-auth-mode']).toBe('cookie')
    expect((await storedAuth(page)).authenticated).toBe(false)
    expect(refreshCalls(calls).length).toBe(refreshesBefore)
  })

  test('profil - le jeton d\'accès n\'est pas lisible dans le stockage ni dans document.cookie', async ({ page, baseURL }) => {
    const origin = new URL(baseURL).origin
    await mockApi(page, origin)
    await page.addInitScript((s) => localStorage.setItem('auth', JSON.stringify(s)), PERSISTED)

    await page.goto('/profile')
    await page.waitForLoadState('networkidle')

    const exposed = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + document.cookie)
    expect(exposed).not.toContain(REFRESHED_TOKEN)
    expect(exposed).not.toContain('mmm_refresh')
  })
})
