/**
 * Tableau blanc dans un vrai navigateur (Chromium) : le dessin Konva ne se teste pas en jsdom (pas de canvas).
 *
 * Contrôles :
 *   1. la page s'affiche et le canvas est monté ;
 *   2. un trait tracé à la souris est dessiné (pixels non blancs) puis envoyé à l'API en `object.create` ;
 *   3. la gomme efface un trait et envoie `object.delete` ;
 *   4. axe-core WCAG 2.1 A/AA : aucune violation.
 *
 * L'API est simulée (aucun backend).
 */
import { test, expect } from './helpers/test.js'
import AxeBuilder from '@axe-core/playwright'

const SESSION = {
  token: 'a11y-audit',
  refreshToken: 'a11y-audit',
  authenticated: true,
  user: { userId: 1, id: 1, roleId: 1, firstName: 'Audit', lastName: 'RGAA', email: 'audit@example.test' },
}

const ZONE = {
  id: '11111111-1111-4111-8111-111111111111',
  whiteboardId: 1,
  parentZoneId: null,
  name: 'Zone par défaut',
  isDefault: true,
  x: null,
  y: null,
  width: null,
  height: null,
  zIndex: 0,
  version: 1,
  myActions: ['read', 'create', 'edit_content', 'transform', 'delete'],
}
const BOARD = { id: 1, ownerId: 1, title: 'Physique', isOwner: true, archivedAt: null, zones: [ZONE] }

test.skip(!!process.env.A11Y_BASE_URL, 'API simulée : audit réservé à la version buildée locale')

test('tableau blanc - dessin, gomme et accessibilité', async ({ page, baseURL }) => {
  await page.addInitScript((session) => localStorage.setItem('auth', JSON.stringify(session)), SESSION)
  const origin = new URL(baseURL).origin
  const operations = []
  await page.route(
    (url) => url.origin !== origin && url.protocol.startsWith('http'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      let body = []
      if (/\/users\/1$/.test(pathname)) body = { userId: 1, id: 1, roleId: 1, firstName: 'Audit', lastName: 'RGAA', email: 'audit@example.test' }
      else if (/onboardingState/.test(pathname)) body = { tour_seen: true, checklist: {} }
      else if (/\/whiteboards\/1$/.test(pathname)) body = { message: 'ok', data: BOARD }
      else if (/\/whiteboards\/1\/objects$/.test(pathname)) body = { message: 'ok', data: [] }
      else if (/\/whiteboards\/1\/operations$/.test(pathname) && method === 'POST') {
        const sent = route.request().postDataJSON().operations
        operations.push(...sent)
        body = { message: 'ok', data: sent.map((op) => ({ operationId: op.operationId, status: 'applied', objectId: op.objectId, objectVersion: 1 })) }
      }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    }
  )

  await page.goto('/whiteboards/1')
  const canvas = page.getByTestId('whiteboard-canvas')
  await expect(canvas.locator('canvas').first()).toBeVisible()
  await expect(page.getByTestId('whiteboard-name')).toHaveText('Physique')

  const box = await canvas.boundingBox()
  const inkPixels = () =>
    canvas.evaluate((el) => {
      let count = 0
      for (const c of el.querySelectorAll('canvas')) {
        const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        for (let i = 3; i < data.length; i += 4) if (data[i] > 0) count += 1
      }
      return count
    })
  expect(await inkPixels()).toBe(0)

  // Un trait à la souris
  const x = box.x + 100
  const y = box.y + 100
  await page.mouse.move(x, y)
  await page.mouse.down()
  for (let i = 1; i <= 20; i += 1) await page.mouse.move(x + i * 8, y + Math.sin(i / 3) * 30)
  await page.mouse.up()

  expect(await inkPixels()).toBeGreaterThan(200)
  await expect.poll(() => operations.filter((op) => op.kind === 'object.create').length, { timeout: 5000 }).toBe(1)
  const created = operations.find((op) => op.kind === 'object.create')
  expect(created).toMatchObject({ type: 'stroke', zoneId: ZONE.id })
  expect(created.payload.points.length).toBeGreaterThanOrEqual(4)
  expect(created.style.color).toMatch(/^#[0-9a-f]{6}$/)
  await expect(page.getByTestId('whiteboard-save-state')).toHaveText('Enregistré')

  // La gomme efface le trait
  await page.getByTestId('tool-eraser').click()
  await page.mouse.move(x + 8, y + Math.sin(1 / 3) * 30)
  await page.mouse.down()
  await page.mouse.up()
  await expect.poll(() => operations.filter((op) => op.kind === 'object.delete').length, { timeout: 5000 }).toBe(1)
  expect(await inkPixels()).toBe(0)

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
})
