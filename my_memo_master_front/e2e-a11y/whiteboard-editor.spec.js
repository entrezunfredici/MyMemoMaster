/**
 * Tableau blanc dans un vrai navigateur (Chromium) : le dessin Konva ne se teste pas en jsdom (pas de canvas).
 *
 * Contrôles :
 *   1. la page s'affiche et le canvas est monté ;
 *   2. un trait tracé à la souris est dessiné (pixels non blancs) puis envoyé à l'API en `object.create` ;
 *   3. la gomme efface un trait et envoie `object.delete` ;
 *   4. axe-core WCAG 2.1 A/AA : aucune violation ;
 *   5. tableau de groupe classe : l'écran « Droits de la classe » s'ouvre, enregistre un niveau, et passe axe ;
 *   6. outil Zones : un rectangle tracé crée une zone, qui se déplace puis se redimensionne par sa poignée ;
 *      l'écran « Zones du tableau » passe axe ;
 *   7. outil Sélection : un trait se déplace à la souris et au clavier, Suppr l'efface ; la gomme « Effacer » coupe
 *      un trait en deux ; une zone sélectionnée se supprime après confirmation (axe sur ces écrans) ;
 *   8. élève : sans droit d'écrire, les outils d'écriture sont masqués ; avec le droit d'écrire, il efface son
 *      propre trait mais pas celui de l'enseignant.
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

test('tableau de groupe classe - écran « Droits de la classe » et accessibilité', async ({ page, baseURL }) => {
  await page.addInitScript((session) => localStorage.setItem('auth', JSON.stringify(session)), SESSION)
  const origin = new URL(baseURL).origin
  const exercise = { ...ZONE, id: '22222222-2222-4222-8222-222222222222', name: 'Exercice 1', isDefault: false, x: 0, y: 0, width: 400, height: 300, zIndex: 1 }
  const classBoard = { ...BOARD, classGroupId: 7, canManage: true, visibleAt: null, zones: [ZONE, exercise] }
  const grants = []
  await page.route(
    (url) => url.origin !== origin && url.protocol.startsWith('http'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      let body = []
      if (/\/users\/1$/.test(pathname)) body = SESSION.user
      else if (/onboardingState/.test(pathname)) body = { tour_seen: true, checklist: {} }
      else if (/\/whiteboards\/1$/.test(pathname)) body = { message: 'ok', data: classBoard }
      else if (/\/whiteboards\/1\/objects$/.test(pathname)) body = { message: 'ok', data: [] }
      else if (/\/permissions$/.test(pathname) && method === 'PUT') {
        const sent = route.request().postDataJSON()
        grants.push({ zoneId: pathname.split('/').at(-2), ...sent })
        return route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ message: 'ok', data: { id: 1, ...sent } }) })
      } else if (/\/permissions$/.test(pathname)) body = { message: 'ok', data: [] }
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
    }
  )

  await page.goto('/whiteboards/1')
  await page.getByTestId('whiteboard-class-rights-open').click()
  const dialog = page.getByRole('dialog', { name: 'Droits de la classe' })
  await expect(dialog.getByTestId('whiteboard-class-right')).toHaveCount(2)
  await expect(dialog.getByTestId('whiteboard-class-rights-hidden')).toBeVisible()

  await dialog.getByLabel('Exercice 1').selectOption('draw')
  await expect.poll(() => grants.length).toBe(1)
  expect(grants[0]).toEqual({ zoneId: exercise.id, subjectType: 'classGroup', subjectId: 7, actions: ['read', 'create'] })

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
})

test('outil Zones - tracer, déplacer, redimensionner une zone ; écran Zones accessible', async ({ page, baseURL }) => {
  await page.addInitScript((session) => localStorage.setItem('auth', JSON.stringify(session)), SESSION)
  const origin = new URL(baseURL).origin
  const created = []
  const updates = []
  let stored = null
  await page.route(
    (url) => url.origin !== origin && url.protocol.startsWith('http'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
      if (/\/users\/1$/.test(pathname)) return json(200, SESSION.user)
      if (/onboardingState/.test(pathname)) return json(200, { tour_seen: true, checklist: {} })
      if (/\/whiteboards\/1$/.test(pathname)) return json(200, { message: 'ok', data: { ...BOARD, canManage: true } })
      if (/\/whiteboards\/1\/objects$/.test(pathname)) return json(200, { message: 'ok', data: [] })
      if (/\/whiteboards\/1\/zones$/.test(pathname) && method === 'POST') {
        const body = route.request().postDataJSON()
        created.push(body)
        stored = { ...ZONE, ...body, id: '33333333-3333-4333-8333-333333333333', isDefault: false, version: 1 }
        return json(201, { message: 'ok', data: stored })
      }
      if (/\/zones\/[^/]+$/.test(pathname) && method === 'PATCH') {
        const body = route.request().postDataJSON()
        updates.push(body)
        stored = { ...stored, ...body, version: stored.version + 1 }
        return json(200, { message: 'ok', data: stored })
      }
      return json(200, { message: 'ok', data: [] })
    }
  )

  await page.goto('/whiteboards/1')
  const canvas = page.getByTestId('whiteboard-canvas')
  await expect(canvas.locator('canvas').first()).toBeVisible()
  // Position mesurée sur le canvas Konva lui-même (sans la bordure du conteneur). L'aide de l'outil s'affiche
  // par-dessus le tableau : le canvas ne doit pas bouger quand on choisit l'outil.
  const box = await canvas.locator('canvas').first().boundingBox()
  await page.getByTestId('tool-zone').click()
  await expect(page.getByTestId('whiteboard-zone-hint')).toBeVisible()
  expect(await canvas.locator('canvas').first().boundingBox()).toEqual(box)
  const at = (x, y) => [box.x + x, box.y + y]
  const drag = async (from, to) => {
    await page.mouse.move(...from)
    await page.mouse.down()
    for (let i = 1; i <= 10; i += 1) {
      await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10)
    }
    await page.mouse.up()
  }

  // Tracé : vue non zoomée, les coordonnées du plan sont celles du canvas
  await drag(at(100, 100), at(400, 300))
  await expect.poll(() => created.length).toBe(1)
  expect(created[0]).toMatchObject({ name: 'Zone 1', x: 100, y: 100, width: 300, height: 200, parentZoneId: null })

  // Déplacement : clic dans la zone puis glisser
  await drag(at(250, 200), at(300, 240))
  await expect.poll(() => updates.length).toBe(1)
  expect(updates[0]).toMatchObject({ x: 150, y: 140, width: 300, height: 200, baseVersion: 1 })

  // Redimensionnement : poignée en bas à droite de la zone sélectionnée
  await drag(at(450, 340), at(510, 380))
  await expect.poll(() => updates.length).toBe(2)
  expect(updates[1]).toMatchObject({ x: 150, y: 140, baseVersion: 2 })
  expect(updates[1].width).toBeCloseTo(360, -1)
  expect(updates[1].height).toBeCloseTo(240, -1)

  await page.getByTestId('whiteboard-zones-open').click()
  const dialog = page.getByRole('dialog', { name: 'Zones du tableau' })
  await expect(dialog.getByLabel('Nom de la zone')).toHaveValue('Zone 1')

  // Équivalent clavier : position saisie dans l'écran Zones
  await dialog.getByTestId('zone-x').fill('40')
  await dialog.getByTestId('zone-x').press('Enter')
  await expect.poll(() => updates.length).toBe(3)
  expect(updates[2]).toMatchObject({ x: 40, y: 140, baseVersion: 3 })

  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
})

test('outil Sélection, gomme qui efface et suppression de zone sur le tableau', async ({ page, baseURL }) => {
  await page.addInitScript((session) => localStorage.setItem('auth', JSON.stringify(session)), SESSION)
  const origin = new URL(baseURL).origin
  const exercise = { ...ZONE, id: '44444444-4444-4444-8444-444444444444', name: 'Exercice', isDefault: false, x: 450, y: 50, width: 200, height: 200, zIndex: 1 }
  const stroke = (id, y) => ({
    id,
    whiteboardId: 1,
    zoneId: ZONE.id,
    parentObjectId: null,
    type: 'stroke',
    x: 100,
    y,
    width: 200,
    height: 0,
    rotation: 0,
    zIndex: 0,
    version: 1,
    style: { color: '#0f172a', width: 4 },
    payload: { points: [0, 0, 200, 0] },
  })
  const S1 = '55555555-5555-4555-8555-555555555555'
  const S2 = '66666666-6666-4666-8666-666666666666'
  const operations = []
  const zoneDeletes = []
  await page.route(
    (url) => url.origin !== origin && url.protocol.startsWith('http'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
      if (/\/users\/1$/.test(pathname)) return json(200, SESSION.user)
      if (/onboardingState/.test(pathname)) return json(200, { tour_seen: true, checklist: {} })
      if (/\/whiteboards\/1$/.test(pathname)) return json(200, { message: 'ok', data: { ...BOARD, canManage: true, zones: [ZONE, exercise] } })
      if (/\/whiteboards\/1\/objects$/.test(pathname)) return json(200, { message: 'ok', data: [stroke(S1, 100), stroke(S2, 250)] })
      if (/\/zones\/[^/]+$/.test(pathname) && method === 'DELETE') {
        zoneDeletes.push(pathname.split('/').at(-1))
        return json(200, { message: 'ok' })
      }
      if (/\/operations$/.test(pathname) && method === 'POST') {
        const sent = route.request().postDataJSON().operations
        operations.push(...sent)
        return json(200, {
          message: 'ok',
          data: sent.map((op) => ({ operationId: op.operationId, status: 'applied', objectId: op.objectId, objectVersion: (op.baseVersion ?? 0) + 1 })),
        })
      }
      return json(200, { message: 'ok', data: [] })
    }
  )

  await page.goto('/whiteboards/1')
  const konva = page.getByTestId('whiteboard-canvas').locator('canvas').first()
  await expect(konva).toBeVisible()
  const box = await konva.boundingBox()
  const at = (x, y) => [box.x + x, box.y + y]
  const drag = async (from, to) => {
    await page.mouse.move(...from)
    await page.mouse.down()
    for (let i = 1; i <= 10; i += 1) {
      await page.mouse.move(from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10)
    }
    await page.mouse.up()
  }
  // Encre autour d'un point du plan (toutes couches confondues), en pixels du canvas
  const inkAround = (x, y) =>
    page.getByTestId('whiteboard-canvas').evaluate(
      (el, [px, py]) => {
        let count = 0
        for (const c of el.querySelectorAll('canvas')) {
          const ratio = c.width / c.clientWidth
          const data = c.getContext('2d').getImageData((px - 4) * ratio, (py - 4) * ratio, 8 * ratio, 8 * ratio).data
          for (let i = 3; i < data.length; i += 4) if (data[i] > 0) count += 1
        }
        return count
      },
      [x, y]
    )
  const ops = (kind) => operations.filter((op) => op.kind === kind)

  // Sélection : le trait du haut se glisse 50 plus bas
  await page.getByTestId('tool-select').click()
  await expect(page.getByTestId('whiteboard-select-hint')).toBeVisible()
  expect(await inkAround(200, 100)).toBeGreaterThan(0)
  await drag(at(200, 100), at(200, 150))
  await expect.poll(() => ops('object.transform').length).toBe(1)
  expect(ops('object.transform')[0]).toMatchObject({ objectId: S1, baseVersion: 1, changes: { x: 100, y: 150 } })
  expect(await inkAround(200, 100)).toBe(0)
  expect(await inkAround(200, 150)).toBeGreaterThan(0)

  // Clavier : flèche droite (10), puis Suppr
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => ops('object.transform').length).toBe(2)
  expect(ops('object.transform')[1]).toMatchObject({ objectId: S1, baseVersion: 2, changes: { x: 110, y: 150 } })
  await page.keyboard.press('Delete')
  await expect.poll(() => ops('object.delete').length).toBe(1)
  expect(ops('object.delete')[0].objectId).toBe(S1)
  await expect.poll(() => inkAround(210, 150)).toBe(0)

  // Gomme « Effacer » : un clic au milieu du trait du bas le coupe en deux morceaux
  await page.getByTestId('tool-eraser').click()
  await page.getByTestId('eraser-mode-area').click()
  await expect(page.getByTestId('eraser-mode-area')).toHaveAttribute('aria-pressed', 'true')
  await page.mouse.click(...at(200, 250))
  await expect.poll(() => ops('object.create').length).toBe(2)
  expect(ops('object.delete')[1].objectId).toBe(S2)
  // Le disque de la gomme (pointillés) est dessiné au pointeur : on l'écarte avant de lire les pixels
  await page.mouse.move(...at(700, 400))
  await expect.poll(() => inkAround(200, 250)).toBe(0)
  expect(await inkAround(130, 250)).toBeGreaterThan(0)
  expect(await inkAround(270, 250)).toBeGreaterThan(0)

  let results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])

  // Zone sélectionnée sur le tableau : bouton de suppression puis confirmation
  // Images retardées (machine de CI chargée) : la zone doit être cliquable dès l'outil choisi, sans attendre
  // le prochain dessin de Konva (échec vu en CI le 2026-12-17)
  await page.evaluate(() => {
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (cb) => setTimeout(() => raf(cb), 300)
  })
  await page.getByTestId('tool-zone').click()
  await page.mouse.click(...at(550, 150))
  await page.getByTestId('whiteboard-zone-delete').click()
  const dialog = page.getByRole('dialog', { name: 'Supprimer la zone' })
  await expect(dialog).toContainText('« Exercice »')

  results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])

  await dialog.getByRole('button', { name: 'Confirmer' }).click()
  await expect.poll(() => zoneDeletes).toEqual([exercise.id])
  await expect(page.getByTestId('whiteboard-zone-delete')).toHaveCount(0)
})

test('élève - outils masqués sans droit d\'écrire ; avec ce droit, il efface ce qu\'il a tracé', async ({ page, baseURL }) => {
  await page.addInitScript((session) => localStorage.setItem('auth', JSON.stringify(session)), SESSION)
  const origin = new URL(baseURL).origin
  let actions = ['read']
  const TEACHER_STROKE = '77777777-7777-4777-8777-777777777777'
  const teacherStroke = {
    id: TEACHER_STROKE,
    whiteboardId: 1,
    zoneId: ZONE.id,
    parentObjectId: null,
    type: 'stroke',
    x: 100,
    y: 300,
    width: 200,
    height: 0,
    rotation: 0,
    zIndex: 0,
    version: 1,
    createdBy: 99,
    style: { color: '#0f172a', width: 4 },
    payload: { points: [0, 0, 200, 0] },
  }
  const operations = []
  await page.route(
    (url) => url.origin !== origin && url.protocol.startsWith('http'),
    (route) => {
      const { pathname } = new URL(route.request().url())
      const method = route.request().method()
      const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
      if (/\/users\/1$/.test(pathname)) return json(200, SESSION.user)
      if (/onboardingState/.test(pathname)) return json(200, { tour_seen: true, checklist: {} })
      if (/\/whiteboards\/1$/.test(pathname)) {
        const board = { ...BOARD, ownerId: 99, isOwner: false, canManage: false, classGroupId: 7, visibleAt: '2026-12-01T00:00:00Z' }
        return json(200, { message: 'ok', data: { ...board, zones: [{ ...ZONE, myActions: actions }] } })
      }
      if (/\/whiteboards\/1\/objects$/.test(pathname)) return json(200, { message: 'ok', data: [teacherStroke] })
      if (/\/operations$/.test(pathname) && method === 'POST') {
        const sent = route.request().postDataJSON().operations
        operations.push(...sent)
        return json(200, { message: 'ok', data: sent.map((op) => ({ operationId: op.operationId, status: 'applied', objectId: op.objectId, objectVersion: 1 })) })
      }
      return json(200, { message: 'ok', data: [] })
    }
  )

  // Consultation seule
  await page.goto('/whiteboards/1')
  await expect(page.getByTestId('whiteboard-readonly')).toBeVisible()
  await expect(page.getByTestId('tool-pan')).toHaveAttribute('aria-pressed', 'true')
  for (const id of ['pen', 'eraser', 'select', 'zone']) await expect(page.getByTestId(`tool-${id}`)).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Couleur du stylo' })).toHaveCount(0)
  let results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])

  // Droit d'écrire (niveau « Ajouter des traits »)
  actions = ['read', 'create']
  await page.reload()
  await expect(page.getByTestId('tool-pen')).toHaveAttribute('aria-pressed', 'true')
  const konva = page.getByTestId('whiteboard-canvas').locator('canvas').first()
  await expect(konva).toBeVisible()
  const box = await konva.boundingBox()
  const at = (x, y) => [box.x + x, box.y + y]
  await page.mouse.move(...at(100, 100))
  await page.mouse.down()
  for (let i = 1; i <= 10; i += 1) await page.mouse.move(...at(100 + i * 20, 100))
  await page.mouse.up()
  await expect.poll(() => operations.filter((op) => op.kind === 'object.create').length).toBe(1)
  const mine = operations.find((op) => op.kind === 'object.create').objectId

  await page.getByTestId('tool-eraser').click()
  // Trait de l'enseignant : refusé, rien n'est envoyé
  await page.mouse.click(...at(200, 300))
  await expect(page.getByText('Vous ne pouvez pas effacer à cet endroit.')).toBeVisible()
  // Son propre trait : effacé
  await page.mouse.click(...at(200, 100))
  await expect.poll(() => operations.filter((op) => op.kind === 'object.delete').map((op) => op.objectId)).toEqual([mine])

  results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
})
