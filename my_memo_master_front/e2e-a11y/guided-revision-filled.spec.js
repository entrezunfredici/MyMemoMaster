/**
 * Audit RGAA navigateur du parcours de révision adaptative à l'état REMPLI (C-07.08) : écran de préparation, accueil
 * avec la prochaine activité, bilan, parcours en pause, et bandeau au-dessus d'un écran d'outil. pages.spec.js
 * n'audite que l'état vide (« révision introuvable ») : la proposition, le bilan et le bandeau n'y sont jamais rendus,
 * donc leur contraste n'y est jamais contrôlé.
 *
 * L'API est simulée (une session est injectée dans localStorage, la visite guidée est marquée vue). Toutes les règles
 * WCAG 2.1 A/AA d'axe-core sont contrôlées, contraste inclus.
 */
import { test, expect } from './helpers/test.js'
import AxeBuilder from '@axe-core/playwright'

test.skip(!!process.env.A11Y_BASE_URL, 'API simulée : audit réservé à la version buildée locale')

const USER = { userId: 21, id: 21, roleId: 2, firstName: 'Audit', lastName: 'RGAA', email: 'audit@example.test' }
const SESSION = { token: 'a11y-audit', refreshToken: 'a11y-audit', authenticated: true, user: USER }

const ACTIVITY = { stepId: 34, type: 'LEITNER', resourceId: 1, reasonCode: 'DUE_CARDS', estimatedSeconds: 600, status: 'in_progress', parameters: { cardIds: [] } }
const RUN = { runId: 12, version: 3, status: 'active', allocatedSeconds: 1800, remainingSeconds: 1500, endReason: null, nextActivity: ACTIVITY }
const SUMMARY_STEP = { ...ACTIVITY, stepId: 40, type: 'SUMMARY', resourceId: null, reasonCode: 'NO_FURTHER_USEFUL_ACTIVITY' }
const SUMMARY = {
  runId: 12, status: 'active', endReason: null, outcome: null, workDone: true, slotValidated: false,
  effort: { activeSeconds: 754, cardsProcessed: 8, completedActivities: 2 },
  success: {
    recall: { rate: 62.5, sample: 8, sufficient: true, excludedUnreliable: 1 },
    exercises: [{ score: 7, total: 10, rate: 70 }],
  },
  activities: [], skippedActivities: ['MINDMAP'],
  mastery: { before: 20, after: 45, levelAfter: 'partial' },
  remaining: { dueCards: 3, nextReviewAt: '2026-12-10T08:30:00.000Z' },
}
const PLANNED_SESSION = {
  id: 5, name: 'Révision de cinématique', date: '2026-12-03', startTime: '09:00:00', endTime: '09:45:00', isDone: false,
  idSystem: 1, idTest: 2, leitnerSystem: { idSystem: 1, name: 'Cinématique' }, test: { testId: 2, name: 'Série de cinématique' },
}

// `routes` : réponses propres au scénario, par chemin d'API ; tout le reste renvoie une liste vide.
async function audit(page, baseURL, url, routes = {}) {
  const origin = new URL(baseURL).origin
  await page.addInitScript((s) => localStorage.setItem('auth', JSON.stringify(s)), SESSION)
  await page.route((u) => u.origin !== origin && u.protocol.startsWith('http'), (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^.*\/api\/v1\//, '')
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    if (path === `users/${USER.userId}`) return json(USER)
    if (path.startsWith('onboardingState')) return json({ tour_seen: true })
    if (path in routes) return json(routes[path])
    // Signe de vie d'un écran de parcours ouvert : même vue que le parcours simulé, jamais une liste vide
    const beat = path.match(/^adaptive-revisions\/(\d+)\/heartbeat$/)
    if (beat && `adaptive-revisions/${beat[1]}` in routes) return json(routes[`adaptive-revisions/${beat[1]}`])
    return json({ data: [] })
  })

  await page.goto(url)
  await page.waitForLoadState('networkidle')
  await page.waitForTimeout(600)
  const toast = page.locator('.Vue-Toastification__toast')
  if (await toast.count()) await toast.first().waitFor({ state: 'detached', timeout: 8000 }).catch(() => {})

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  return results.violations.map((v) =>
    `${v.id} (${v.impact}) : ${v.nodes.map((n) => {
      const d = n.any?.[0]?.data
      return `${n.target.join(' ')}${d?.contrastRatio ? ` [${d.contrastRatio}:1 ${d.fgColor} sur ${d.bgColor}]` : ''}`
    }).join(' | ')}`
  )
}

test.describe('Parcours de révision adaptative — état rempli', () => {
  test('écran de préparation avec la séance, ses ressources et la durée', async ({ page, baseURL }) => {
    const violations = await audit(page, baseURL, '/guided-revision/start/5', { 'revision-sessions/5': { data: PLANNED_SESSION } })
    await expect(page.getByRole('heading', { name: 'Révision de cinématique' })).toBeVisible()
    expect(violations).toEqual([])
  })

  test('écran de préparation avec une durée invalide (message d’erreur annoncé)', async ({ page, baseURL }) => {
    const violations = await audit(page, baseURL, '/guided-revision/start/5', { 'revision-sessions/5': { data: PLANNED_SESSION } })
    await page.getByLabel('Durée à consacrer (minutes)').fill('999')
    await expect(page.getByRole('alert')).toContainText('entre 1 et 240')
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(violations).toEqual([])
    expect(results.violations.map((v) => v.id)).toEqual([])
  })

  test('écran de préparation avec avertissements (séance en avance, aucune carte due)', async ({ page, baseURL }) => {
    const violations = await audit(page, baseURL, '/guided-revision/start/5', {
      'revision-sessions/5': { data: { ...PLANNED_SESSION, date: '2099-06-06' } },
      'leitnercards/due/1': [],
    })
    await expect(page.getByTestId('guided-start-warning-early')).toBeVisible()
    await expect(page.getByTestId('guided-start-warning-no-due')).toBeVisible()
    expect(violations).toEqual([])
  })

  test('accueil du parcours avec la prochaine activité proposée', async ({ page, baseURL }) => {
    const violations = await audit(page, baseURL, '/guided-revision/12', { 'adaptive-revisions/12': RUN })
    await expect(page.getByRole('heading', { name: 'Révision des cartes' })).toBeVisible()
    expect(violations).toEqual([])
  })

  test('accueil d’un parcours en pause', async ({ page, baseURL }) => {
    const violations = await audit(page, baseURL, '/guided-revision/12', { 'adaptive-revisions/12': { ...RUN, status: 'paused' } })
    await expect(page.getByText('Votre parcours est en pause')).toBeVisible()
    expect(violations).toEqual([])
  })

  test('bilan d’un parcours encore ouvert (résultats, effort, suite)', async ({ page, baseURL }) => {
    const violations = await audit(page, baseURL, '/guided-revision/12', {
      'adaptive-revisions/12': { ...RUN, nextActivity: SUMMARY_STEP },
      'adaptive-revisions/12/summary': SUMMARY,
    })
    await expect(page.getByRole('heading', { name: 'Bilan de votre révision' })).toBeVisible()
    expect(violations).toEqual([])
  })

  test('bilan avec maîtrise inchangée et progression des cartes expliquée', async ({ page, baseURL }) => {
    const violations = await audit(page, baseURL, '/guided-revision/12', {
      'adaptive-revisions/12': { ...RUN, nextActivity: SUMMARY_STEP },
      'adaptive-revisions/12/summary': { ...SUMMARY, mastery: { before: 0, after: 0, levelAfter: 'low', advancedCards: 4, resetCards: 2 } },
    })
    await expect(page.getByTestId('guided-progress')).toContainText('4 carte(s) montée(s) d’une boîte')
    expect(violations).toEqual([])
  })

  test('bilan d’un parcours terminé avec le créneau validé', async ({ page, baseURL }) => {
    const violations = await audit(page, baseURL, '/guided-revision/12', {
      'adaptive-revisions/12': { ...RUN, status: 'completed', outcome: 'completed', nextActivity: null },
      'adaptive-revisions/12/summary': { ...SUMMARY, status: 'completed', outcome: 'completed', slotValidated: true },
    })
    await expect(page.getByText('Votre séance est validée dans votre calendrier.')).toBeVisible()
    expect(violations).toEqual([])
  })

  test('bandeau au-dessus d’une session de révision', async ({ page, baseURL }) => {
    const violations = await audit(page, baseURL, '/flashcardssession/1?run=12&step=34', {
      'adaptive-revisions/12': RUN,
      'adaptive-revisions/12/steps/34/events': RUN,
    })
    await expect(page.getByRole('region', { name: 'Parcours de révision' })).toBeVisible()
    expect(violations).toEqual([])
  })

  test('bandeau avec le temps écoulé (bouton Terminer mis en avant)', async ({ page, baseURL }) => {
    const violations = await audit(page, baseURL, '/flashcardssession/1?run=12&step=34', {
      'adaptive-revisions/12': { ...RUN, remainingSeconds: 0 },
      'adaptive-revisions/12/steps/34/events': { ...RUN, remainingSeconds: 0 },
    })
    await expect(page.getByText('Le temps prévu est écoulé')).toBeVisible()
    expect(violations).toEqual([])
  })

  test('bandeau d’un parcours en pause', async ({ page, baseURL }) => {
    const paused = { ...RUN, status: 'paused' }
    const violations = await audit(page, baseURL, '/flashcardssession/1?run=12&step=34', {
      'adaptive-revisions/12': paused,
      'adaptive-revisions/12/steps/34/events': paused,
    })
    await expect(page.getByText('Parcours en pause').first()).toBeVisible()
    expect(violations).toEqual([])
  })
})
