/**
 * Aides communes aux scripts de démo : gestes lents, faux curseur visible dans la vidéo, journal d'horodatages.
 *
 * Playwright n'affiche pas le pointeur dans l'enregistrement : on injecte un curseur (un rond) et on le déplace par
 * petits pas pour que le jury voie où l'on clique. Le journal d'horodatages (`marks`) sert au montage : chaque
 * séquence y note son début, en secondes depuis le début de la vidéo, pour caler la voix off.
 */
import process from 'node:process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { requireEnv } from '../../e2e/env.js'

export const wait = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Les vidéos sont muettes (le présentateur commente à l'oral devant le jury) : les pauses de narration sont
 * raccourcies par ce facteur (DEMO_PAUSE=1 pour retrouver le rythme d'origine, 0.5 par défaut).
 */
const PAUSE_SCALE = Number(process.env.DEMO_PAUSE || 0.5)
const scaled = (ms) => wait(Math.round(ms * PAUSE_SCALE))

/** Légende à l'écran : bandeau discret en bas, conservé d'une page à l'autre (sessionStorage). */
const CAPTION_SCRIPT = `
(() => {
  const KEY = '__demoCaption'
  const show = (text) => {
    let el = document.getElementById('__demo-caption')
    if (!text) { el?.remove(); return }
    if (!el) {
      el = document.createElement('div')
      el.id = '__demo-caption'
      el.setAttribute('aria-hidden', 'true')
      const st = document.createElement('style')
      st.textContent = '#__demo-caption::before{content:attr(data-caption)}'
      document.documentElement.appendChild(st)
      el.style.cssText = 'position:fixed;z-index:2147483646;left:50%;bottom:18px;transform:translateX(-50%);' +
        'padding:10px 22px;border-radius:12px;background:#0f172a;color:#f8fafc;font:600 20px Inter,Arial,sans-serif;' +
        'box-shadow:0 4px 18px rgba(0,0,0,.45);border:2px solid #38bdf8;pointer-events:none;max-width:80vw;text-align:center'
      document.documentElement.appendChild(el)
    }
    // Texte porté par un attribut et affiché en CSS : absent du DOM textuel, donc invisible pour getByText.
    el.setAttribute('data-caption', text)
  }
  window.__demoShowCaption = (text) => { try { sessionStorage.setItem(KEY, text || '') } catch {} show(text) }
  const restore = () => { try { show(sessionStorage.getItem(KEY)) } catch {} }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', restore); else restore()
})()
`

/** Mot de passe de démo : lu dans l'environnement ou le .env racine, jamais écrit ni journalisé. */
export const demoPassword = () => requireEnv('DEMO_USER_PASSWORD')

const CURSOR_SCRIPT = `
(() => {
  if (window.__demoCursor) return
  const mount = () => {
    const c = document.createElement('div')
    c.id = '__demo-cursor'
    c.style.cssText = 'position:fixed;z-index:2147483647;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;' +
      'background:rgba(255,200,0,.55);border:2px solid #b45309;pointer-events:none;left:-50px;top:-50px;' +
      'transition:transform .12s;box-shadow:0 0 0 1px #fff'
    document.documentElement.appendChild(c)
    window.__demoCursor = c
    document.addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px' }, true)
    document.addEventListener('mousedown', () => { c.style.transform = 'scale(.6)' }, true)
    document.addEventListener('mouseup', () => { c.style.transform = 'scale(1)' }, true)
  }
  if (document.documentElement) mount(); else document.addEventListener('DOMContentLoaded', mount)
})()
`

/** Crée le contexte de démonstration d'une vidéo : curseur, journal, gestes. */
export async function createDemo(page, { name, start = Date.now() }) {
  await page.addInitScript(CURSOR_SCRIPT)
  await page.addInitScript(CAPTION_SCRIPT)
  const marks = []
  let cx = 100
  let cy = 100

  const demo = {
    page,
    marks,
    /** Note le début d'une séquence (secondes depuis le début de la prise). */
    mark(label) {
      const t = Number(((Date.now() - start) / 1000).toFixed(1))
      marks.push({ t, label })
      console.log(`[${name}] ${String(t).padStart(6)} s  ${label}`)
      // Légende : le libellé sans sa numérotation (« 1.2 »). Pas de légende pour la fin de prise.
      const text = /^fin\b/i.test(label) ? '' : label.replace(/^\d+(\.\d+)*\s+/, '')
      page.evaluate((t) => window.__demoShowCaption?.(t), text).catch(() => {})
    },
    /** Écrit le journal à côté de la vidéo, pour le montage. */
    save(dir) {
      mkdirSync(dir, { recursive: true })
      writeFileSync(`${dir}/${name}.marks.json`, JSON.stringify(marks, null, 2))
    },
    /** Pause de narration. */
    pause: (ms = 1000) => scaled(ms),

    /** Déplace le pointeur vers un élément en une trajectoire lisible. */
    async moveTo(locator, { steps = 25 } = {}) {
      const target = locator.first()
      await target.scrollIntoViewIfNeeded()
      const box = await target.boundingBox()
      if (!box) return
      const x = box.x + box.width / 2
      const y = box.y + box.height / 2
      await page.mouse.move(x, y, { steps })
      cx = x
      cy = y
    },
    /** Survol lent (pour attirer l'oeil avant un clic ou pendant la voix off). */
    async hover(locator, ms = 1500) {
      await demo.moveTo(locator, { steps: 40 })
      await scaled(ms)
    },
    /** Clic précédé d'un déplacement visible. */
    async click(locator, { after = 600 } = {}) {
      await demo.moveTo(locator)
      await wait(250)
      await locator.first().click()
      await wait(after)
    },
    /** Efface puis saisit lentement, comme un humain (clic, Ctrl+A, frappe). */
    async type(locator, text, { delay = 55, clear = true, after = 500 } = {}) {
      await demo.moveTo(locator)
      await locator.first().click()
      if (clear) await page.keyboard.press('Control+A')
      await page.keyboard.type(text, { delay })
      await wait(after)
    },
    /** Position courante du pointeur (utile aux gestes composés). */
    get cursor() {
      return { x: cx, y: cy }
    },
  }
  return demo
}

/** Connexion par le formulaire, au rythme d'une démo. Ferme la visite guidée si elle se déclenche (premier login). */
export async function login(d, email, { tour = 'skip' } = {}) {
  const { page } = d
  await page.goto('/auth')
  await d.pause(1500)
  await d.type(page.locator('#login-email'), email, { clear: false })
  await d.type(page.locator('#login-password'), demoPassword(), { clear: false })
  await d.click(page.getByRole('button', { name: 'Valider', exact: true }).first(), { after: 2000 })
  await page.waitForURL((u) => !u.pathname.startsWith('/auth'), { timeout: 20_000 })
  if (tour === 'skip') {
    // La visite de l'interface n'apparaît qu'au premier login d'un compte : on la ferme si elle est là.
    await d.pause(2500)
    await page.keyboard.press('Escape')
    await d.pause(800)
  }
}

/** Range la vidéo de la prise à un emplacement stable (le dossier de sortie de Playwright porte le titre du test). */
export function saveVideoHook(test, outDir, fileName) {
  test.afterEach(async ({ page }) => {
    const video = page.video()
    await page.close()
    await video?.saveAs(`${outDir}/${fileName}`)
  })
}

/**
 * Ouvre une « fenêtre » de navigation privée supplémentaire (un contexte isolé, avec sa propre session et sa propre
 * vidéo) : la vidéo 4 alterne entre quatre comptes. Toutes les fenêtres partagent l'horloge `start` pour que leurs
 * horodatages soient comparables au montage.
 * @returns {{ d: object, close: () => Promise<void> }} `close()` enregistre la vidéo de cette fenêtre.
 */
export async function openWindow(browser, { name, start, outDir, viewport, baseURL }) {
  const context = await browser.newContext({
    baseURL,
    viewport,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    recordVideo: { dir: `${outDir}/tmp-${name}`, size: { width: 1920, height: 1080 } },
  })
  context.setDefaultTimeout(15_000)
  const page = await context.newPage()
  const d = await createDemo(page, { name, start })
  return {
    d,
    async close() {
      const video = page.video()
      await context.close()
      await video?.saveAs(`${outDir}/${name}.webm`)
    },
  }
}
