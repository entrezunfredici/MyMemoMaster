/**
 * `test` Playwright des audits à API simulée.
 *
 * Depuis la session par cookie httpOnly (DECISIONS 2026-12-12), le front web ne relit plus le jeton d'accès
 * dans le `localStorage` : après un chargement de page il le redemande à `POST users/refresh-token`. Les
 * audits injectent une session « connectée » sans jeton et simulent l'API par une route fourre-tout qui
 * répond `{ data: [] }` : sans ce renouvellement simulé, la session serait fermée et la page redirigée vers /auth.
 *
 * CHOIX: surcharger `page.goto` plutôt que modifier la route fourre-tout de chaque spec
 * RAISON: Playwright donne la priorité à la route déclarée en dernier ; les specs déclarent leurs routes avant
 *         `goto`, donc celle-ci passe devant la leur, sans toucher aux douze fichiers d'audit.
 */
import { test as base, expect } from '@playwright/test'

export const REFRESH_TOKEN_STUB = 'a11y-audit'

export const test = base.extend({
  page: async ({ page }, use) => {
    const goto = page.goto.bind(page)
    let installed = false
    page.goto = async (...args) => {
      if (!installed) {
        installed = true
        await page.route('**/users/refresh-token', (route) =>
          route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: REFRESH_TOKEN_STUB }) })
        )
      }
      return goto(...args)
    }
    await use(page)
  },
})

export { expect }
