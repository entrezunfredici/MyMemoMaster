// Prises de vue des vidéos de démo (jury RNCP) : un script Playwright par vidéo.
//
// Config SÉPARÉE de playwright.e2e.config.js : ici on enregistre une vidéo propre en 1920×1080, au rythme d'un
// humain (saisie lente, pauses), et on ne rejoue PAS la suite E2E. Les parcours restent des tests (chaque étape
// importante est vérifiée par un `expect`) : un script de démo qui casse signale une régression de l'interface.
//
// PRÉREQUIS : stack docker-compose lancée + base seedée (voir docs/demos/00-LISEZ-MOI.md) :
//   docker exec -e DEMO_USER_PASSWORD mymemomaster-api-1 npm run seed:demo -- --confirm
// Lancement :  npm run demo:video1      (sortie : demos/recordings/video-1/)
import { defineConfig, devices } from '@playwright/test'

// Facteur de zoom d'affichage : 1 par défaut, viewport = taille de la vidéo (1920×1080). Playwright ne met PAS la page
// à l'échelle quand le viewport est plus petit que la vidéo : l'image est posée en haut à gauche sur du gris. Un
// DEMO_ZOOM > 1 réduit le viewport et laisse donc des bandes grises (à éviter).
const ZOOM = Number(process.env.DEMO_ZOOM || 1)
const WIDTH = 1920
const HEIGHT = 1080

export default defineConfig({
  testDir: '.',
  testMatch: /video-\d+\.demo\.js/,
  outputDir: './out',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // Une vidéo longue : les attentes de l'IA et les pauses de narration dépassent le délai par défaut.
  timeout: 15 * 60 * 1000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost',
    ...devices['Desktop Chrome'],
    viewport: { width: Math.round(WIDTH / ZOOM), height: Math.round(HEIGHT / ZOOM) },
    video: { mode: 'on', size: { width: WIDTH, height: HEIGHT } },
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    // Chromium sans la barre d'info « piloté par un logiciel de test ».
    launchOptions: { args: ['--hide-scrollbars'] },
  },
  projects: [{ name: 'demo' }],
})
