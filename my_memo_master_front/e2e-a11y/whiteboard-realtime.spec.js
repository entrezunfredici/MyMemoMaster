/**
 * Collaboration sur un tableau, dans un vrai navigateur (Chromium) : le serveur Socket.IO est simulé (protocole
 * Engine.IO / Socket.IO v4 rejoué sur un WebSocket intercepté), l'API REST aussi.
 *
 * Contrôles :
 *   1. un participant connecté apparaît dans la liste, avec la couleur et ce qu'il fait (« déplace ») ;
 *   2. la sélection d'un autre participant dessine un cadre à sa couleur autour de l'objet (pixels contrôlés) ;
 *   3. sa sélection et son activité disparaissent quand le serveur les retire ;
 *   4. notre sélection (outil Sélection) et notre activité (déplacer) sont annoncées au serveur, puis terminées ;
 *   5. axe-core WCAG 2.1 A/AA : aucune violation avec la liste des participants.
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
const STROKE = {
  id: 'o1',
  whiteboardId: 1,
  zoneId: ZONE.id,
  parentObjectId: null,
  type: 'stroke',
  x: 100,
  y: 100,
  width: 120,
  height: 60,
  rotation: 0,
  zIndex: 0,
  version: 1,
  createdBy: 1,
  style: { color: '#1e293b', width: 3 },
  payload: { points: [0, 0, 120, 60] },
}
const PARTICIPANTS = [
  { userId: 1, name: 'Audit' },
  { userId: 8, name: 'Léa' },
]

test.skip(!!process.env.A11Y_BASE_URL, 'API simulée : audit réservé à la version buildée locale')

test('collaboration - participants, sélection et activité des autres, et les nôtres', async ({ page, baseURL }) => {
  await page.addInitScript((session) => localStorage.setItem('auth', JSON.stringify(session)), SESSION)
  const origin = new URL(baseURL).origin
  await page.route(
    (url) => url.origin !== origin && url.protocol.startsWith('http'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      let body = []
      if (/\/users\/1$/.test(pathname)) body = { userId: 1, id: 1, roleId: 1, firstName: 'Audit', lastName: 'RGAA', email: 'audit@example.test' }
      else if (/onboardingState/.test(pathname)) body = { tour_seen: true, checklist: {} }
      else if (/\/whiteboards\/1$/.test(pathname)) body = { message: 'ok', data: BOARD }
      else if (/\/whiteboards\/1\/objects$/.test(pathname)) body = { message: 'ok', data: [STROKE] }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    }
  )

  // Faux serveur Socket.IO : poignée de main, accusé de réception de l'entrée dans le tableau, puis envois à la demande
  const received = []
  let push = () => {}
  await page.routeWebSocket(/\/api\/socket\.io\//, (ws) => {
    push = (event, payload) => ws.send(`42${JSON.stringify([event, payload])}`)
    ws.send('0{"sid":"engine-1","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}')
    ws.onMessage((message) => {
      const text = String(message)
      if (text.startsWith('40')) {
        ws.send('40{"sid":"socket-1"}')
        return
      }
      const packet = /^42(\d*)(\[.*\])$/.exec(text)
      if (!packet) return
      const [event, payload] = JSON.parse(packet[2])
      received.push({ event, payload })
      if (event === 'board:join') ws.send(`43${packet[1]}${JSON.stringify([{ ok: true, participants: PARTICIPANTS }])}`)
    })
  })

  await page.goto('/whiteboards/1')
  const canvas = page.getByTestId('whiteboard-canvas')
  await expect(canvas.locator('canvas').first()).toBeVisible()
  await expect.poll(() => received.some((entry) => entry.event === 'board:join')).toBe(true)

  // Pixels de la couleur de Léa (utilisateur 8 : --green-500, #22c55e)
  const greenPixels = () =>
    canvas.evaluate((el) => {
      let count = 0
      for (const c of el.querySelectorAll('canvas')) {
        const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] > 200 && Math.abs(data[i] - 34) < 25 && Math.abs(data[i + 1] - 197) < 25 && Math.abs(data[i + 2] - 94) < 25) count += 1
        }
      }
      return count
    })

  // 1. Participants
  const participants = page.getByTestId('whiteboard-participants')
  await expect(participants).toBeVisible()
  await expect(participants.getByTestId('whiteboard-participant')).toHaveCount(2)
  await expect(participants).toContainText('Léa')
  expect(await greenPixels()).toBe(0)

  // 2. Sélection d'un autre participant : cadre à sa couleur autour du trait
  push('selection:update', { boardId: 1, userId: 8, zoneId: ZONE.id, objectIds: ['o1'] })
  await expect.poll(greenPixels).toBeGreaterThan(100)

  // Activité : « Léa déplace » dans la liste
  push('activity:update', { boardId: 1, userId: 8, zoneId: ZONE.id, kind: 'move', objectIds: ['o1'] })
  await expect(participants.getByTestId('whiteboard-participant-activity')).toHaveText('déplace')

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])

  // 3. Fin d'activité et de sélection
  push('activity:update', { boardId: 1, userId: 8, zoneId: ZONE.id, kind: null, objectIds: [] })
  await expect(participants.getByTestId('whiteboard-participant-activity')).toHaveCount(0)
  push('selection:update', { boardId: 1, userId: 8, zoneId: ZONE.id, objectIds: [] })
  await expect.poll(greenPixels).toBe(0)

  // 4. Notre sélection et notre activité
  await page.getByTestId('tool-select').click()
  const box = await canvas.boundingBox()
  const middle = { x: box.x + 160, y: box.y + 130 }
  received.length = 0
  await page.mouse.move(middle.x, middle.y)
  await page.mouse.down()
  await page.mouse.move(middle.x + 20, middle.y + 10)
  await page.mouse.up()

  await expect.poll(() => received.map((entry) => entry.event)).toContain('presence:selection')
  expect(received.find((entry) => entry.event === 'presence:selection').payload).toEqual({ objectIds: ['o1'] })
  const activities = received.filter((entry) => entry.event === 'presence:activity').map((entry) => entry.payload)
  expect(activities[0]).toEqual({ kind: 'move', zoneId: ZONE.id, objectIds: ['o1'] })
  expect(activities.at(-1)).toEqual({ kind: null })

  // Changer d'outil retire notre sélection chez les autres
  received.length = 0
  await page.getByTestId('tool-pan').click()
  await expect.poll(() => received.filter((entry) => entry.event === 'presence:selection').map((entry) => entry.payload)).toEqual([
    { objectIds: [] },
  ])
})

