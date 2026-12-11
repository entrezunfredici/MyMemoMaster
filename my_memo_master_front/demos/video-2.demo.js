/**
 * Vidéo 2 — Parcours guidé de révision, « ARE » (≈ 5 min). Transcription de docs/demos/video-2-revision-guidee.md.
 *
 * Compte : lea@demo.mymemomaster.local. Seeder AVANT chaque prise, avec la séance du jour :
 *   seed:demo -- --confirm --with-today-session
 * Les affirmations qui dépendent du moteur adaptatif (ordre du plan, remédiation après des erreurs) sont des
 * `expect.soft` : elles s'affichent dans le rapport sans arrêter la prise, pour décider quoi dire en voix off.
 */
import { test, expect } from '@playwright/test'
import { createDemo, login, saveVideoHook } from './lib/demo.js'
import { answerSession } from './lib/cards.js'

const OUT = 'demos/recordings/video-2'
saveVideoHook(test, OUT, 'video-2.webm')

test('Vidéo 2 — parcours guidé de révision (ARE)', async ({ page }) => {
  const d = await createDemo(page, { name: 'video-2' })

  await login(d, 'lea@demo.mymemomaster.local')
  await page.goto('/')
  await d.pause(1500)

  // ── 2.1 Lancer le parcours depuis l'accueil ───────────────────────────────────────────────────────────────
  // Raccourci de l'accueil : il lance (ou reprend) la révision adaptative de la séance prévue aujourd'hui, sans passer
  // par le calendrier ni la to-do (la planification est montrée dans la vidéo 1).
  d.mark('2.1 Lancer le parcours de révision guidé')
  const launchButton = page.getByRole('button', { name: 'Parcours de révision guidé' })
  await expect(launchButton).toBeVisible()
  await d.hover(launchButton, 3500)
  await d.click(launchButton, { after: 2500 })

  // ── 2.2 L'écran de préparation ────────────────────────────────────────────────────────────────────────
  d.mark("2.2 L'écran de préparation")
  await expect(page.getByText(/Prévu au calendrier/)).toBeVisible()
  await d.pause(4500)
  await d.type(page.locator('#guided-start-minutes'), '8')
  await d.click(page.locator('#guided-start-new'), { after: 1500 })
  await d.click(page.getByRole('button', { name: 'Commencer ma révision' }), { after: 2500 })

  // ── 2.3 Première activité : la carte mentale ──────────────────────────────────────────────────────────
  d.mark('2.3 Première activité — la carte mentale')
  await expect(page.getByTestId('guided-proposal-reason')).toBeVisible()
  expect.soft(await page.getByRole('heading', { level: 2 }).first().innerText(), 'première activité = carte mentale').toMatch(/Carte mentale/i)
  await d.pause(4000)
  await d.click(page.getByTestId('guided-start-activity'), { after: 3000 })
  await expect(page).toHaveURL(/mindmaps/)
  await expect(page.locator('.mindmap-node').first()).toBeVisible()
  await d.pause(1500)
  // La carte est plus grande que l'écran : Ctrl + molette pour dézoomer (60 %), puis on la fait glisser vers le haut
  // (consultation en lecture seule : se déplacer et zoomer restent permis).
  await page.mouse.move(960, 760, { steps: 15 })
  await page.keyboard.down('Control')
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 100); await d.pause(300) }
  await page.keyboard.up('Control')
  await page.mouse.move(250, 930, { steps: 15 })
  await page.mouse.down()
  await page.mouse.move(250, 750, { steps: 30 })
  await page.mouse.up()
  await d.pause(5000)
  await d.click(page.getByRole('button', { name: /J.ai terminé de consulter/ }), { after: 2500 })

  // ── 2.4 Les cartes, avec des erreurs volontaires ──────────────────────────────────────────────────────
  d.mark('2.4 Les cartes : « Je ne sais pas », réponses justes, partielles et fausses')
  // Constat à l'écran (prise du 2026-12-10) : « J'ai terminé de consulter » enchaîne directement sur la session de
  // cartes, sans repasser par l'écran « Ma révision ». On accepte les deux cas.
  await expect(page).toHaveURL(/flashcards|guided/)
  if (await page.getByTestId('guided-start-activity').isVisible().catch(() => false)) {
    await d.pause(3000)
    await d.click(page.getByTestId('guided-start-activity'), { after: 2500 })
  }
  await expect(page).toHaveURL(/flashcards/)
  const guidedNext = page.getByTestId('guided-next')
  // 1re carte : « Je ne sais pas » (bouton du parcours guidé) ; puis un mélange de réponses justes, partielles et fausses.
  const PLAN = ['unknown', 'right', 'partial', 'wrong', 'right', 'right', 'wrong', 'partial']
  const answered = await answerSession(d, (i) => (i === 0 ? PLAN[0] : PLAN[1 + ((i - 1) % (PLAN.length - 1))]), () => guidedNext.isVisible())
  expect.soft(answered, 'au moins 5 réponses pour déclencher la remédiation').toBeGreaterThanOrEqual(5)
  await d.pause(2000)
  // Constat à l'écran : cette session fait passer Léa le cap des 100 cartes (92 dans le seeder) → célébration de
  // badge par-dessus l'écran de fin. On la laisse 2 s (c'est un joli moment) puis on la ferme.
  const celebration = page.getByTestId('badge-celebration')
  if (await celebration.isVisible().catch(() => false)) {
    d.mark('(badge débloqué pendant la session)')
    await d.pause(3000)
    await page.keyboard.press('Escape')
    await d.pause(800)
  }
  await d.click(guidedNext, { after: 2500 })

  // ── 2.5 Le moteur s'adapte, pause et reprise ──────────────────────────────────────────────────────────
  // Constat à l'écran (prise du 2026-12-10) : après la session de cartes, le parcours ouvre DIRECTEMENT la carte
  // mentale (remédiation, après 3 justes sur 6), sans repasser par l'écran « Ma révision » ni demander de confirmation.
  d.mark("2.5 Le moteur s'adapte, pause et reprise")
  await expect(page).toHaveURL(/mindmaps/)
  await expect(page.getByRole('region', { name: 'Parcours de révision' })).toBeVisible()
  await d.hover(page.getByRole('region', { name: 'Parcours de révision' }), 6000)
  const banner = page.getByRole('region', { name: 'Parcours de révision' })
  await d.click(banner.getByRole('button', { name: 'Pause', exact: true }), { after: 2500 })
  await d.pause(2500)
  const resume = page.getByRole('button', { name: 'Reprendre', exact: true })
  await d.click(resume.first(), { after: 2500 })

  // ── 2.6 Le bilan ──────────────────────────────────────────────────────────────────────────────────────
  d.mark('2.6 Le bilan')
  // Après « Reprendre », selon l'écran : écran « Ma révision » (Terminer ma révision) ou bandeau (Terminer).
  await d.pause(1500)
  const hubFinish = page.getByTestId('guided-hub-finish')
  const finish = (await hubFinish.isVisible().catch(() => false)) ? hubFinish : page.getByTestId('guided-finish')
  await d.click(finish, { after: 1500 })
  const confirm = page.getByRole('dialog')
  if (await confirm.count()) await d.click(confirm.getByRole('button', { name: /Terminer|Confirmer|Oui/ }).last(), { after: 2500 })
  await expect(page.getByText('Bilan de votre révision')).toBeVisible()
  for (const section of ['Votre effort', 'Vos résultats', 'Et maintenant']) {
    const h = page.getByText(section).first()
    if (await h.count()) await d.hover(h, 3500)
  }
  await d.pause(3000)
  d.mark('Fin de la prise')
  d.save(OUT)
})
