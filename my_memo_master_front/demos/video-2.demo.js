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

const OUT = 'demos/out/video-2'
saveVideoHook(test, OUT, 'video-2.webm')

// Clé de réponses (annexe du script) : fragment d'énoncé en minuscules → réponse juste. QCM : texte de l'option.
const ANSWERS = [
  ['deuxième loi de newton', 'La somme des forces est égale à la masse fois l\'accélération'],
  ['unité de la force', 'Le newton (N)'],
  ['expression du poids', '$P = m \\times g$'],
  ['valeur de $g$', '9,81 N/kg'],
  ['principe d\'inertie', 'sans force, un objet reste immobile ou file tout droit à vitesse constante'],
  ['différence y a-t-il entre masse et poids', 'La masse est invariable (kg), le poids est une force (N) qui dépend du lieu'],
  ['énergie cinétique.', '$E_c = \\frac{1}{2} m v^2$'],
  ['dans quelle unité s\'exprime l\'énergie', 'Le joule (J)'],
  ['troisième loi de newton', 'Les actions réciproques sont égales et opposées'],
  ['chute libre ?', 'Un mouvement où le système n\'est soumis qu\'à son poids'],
  ['vitesse après', '$v = g\\,t$'],
  ['référentiel galiléen', 'Un référentiel dans lequel le principe d\'inertie est vérifié'],
  ['accélération ?', '5 m/s²'],
  ['poids d\'un objet de 5 kg', 'Environ 49 N'],
  ['direction et le sens du poids', 'Vertical, vers le centre de la Terre'],
  ['masse de 2 kg à 3 m/s', '9 J'],
  ['unité de l\'accélération', 'm/s²'],
  ['somme des forces est nulle', 'rectiligne uniforme ou au repos'],
  ['sur la lune', 'plus faible'],
  ['trois lois du mouvement', 'Newton'],
  ['travail d\'une force', 'Le produit scalaire de la force par le déplacement de son point d\'application'],
  ['relation lie force et accélération', 'Elles sont proportionnelles, de même direction et de même sens'],
  ['apesanteur', 'Il est en chute libre permanente autour de la Terre'],
  ['forces de contact', 'La réaction du support et les frottements'],
]

test('Vidéo 2 — parcours guidé de révision (ARE)', async ({ page }) => {
  const d = await createDemo(page, { name: 'video-2' })

  await login(d, 'lea@demo.mymemomaster.local')
  await page.goto('/')
  await d.pause(1500)

  // ── 2.1 Le calendrier de Léa ───────────────────────────────────────────────────────────────────────────
  d.mark('2.1 Le calendrier de Léa')
  await d.click(page.getByRole('link', { name: /Calendrier/ }).first(), { after: 2000 })
  await expect(page).toHaveURL(/\/calendar/)
  await d.click(page.getByRole('button', { name: 'Mois', exact: true }), { after: 2500 })
  const ds = page.getByText(/DS Mécanique/).first()
  await expect(ds).toBeVisible()
  await d.hover(ds, 2500)
  await d.click(ds, { after: 3000 })
  await page.keyboard.press('Escape')
  await d.pause(1500)

  // ── 2.2 Planifier ses révisions ───────────────────────────────────────────────────────────────────────
  d.mark('2.2 Planifier ses révisions')
  await d.click(page.getByRole('button', { name: 'Planifier mes révisions' }), { after: 2000 })
  const plan = page.getByRole('dialog', { name: /Plan de révision/ })
  await expect(plan.locator('.proposal-item').first()).toBeVisible({ timeout: 30_000 })
  await d.pause(2500)
  const prefs = plan.getByText('Mes disponibilités')
  if (await prefs.count()) await d.hover(prefs, 3500)
  // Constat à l'écran (prise du 2026-12-10) : les séances proposées sont toutes COCHÉES par défaut, dans l'ordre
  // chronologique ; la matière du DS n'est pas forcément en tête, mais ses séances portent la mention « Avant : DS ».
  const items = plan.locator('.proposal-item')
  const dsItems = items.filter({ hasText: /Avant : DS/ })
  await d.hover(dsItems.first(), 4000)
  expect(await dsItems.count(), 'des séances préparent le DS').toBeGreaterThanOrEqual(1)
  // Elle ne garde que les séances qui préparent le DS : on décoche les autres.
  const total = await items.count()
  for (let i = 0; i < total; i++) {
    const item = items.nth(i)
    if (!(await item.innerText()).includes('Avant : DS')) {
      await d.click(item.locator('input[type=checkbox]'), { after: 500 })
    }
  }
  const kept = await plan.locator('.proposal-item input:checked').count()
  await d.pause(1500)
  await d.click(plan.getByRole('button', { name: new RegExp(`Ajouter ${kept} séances?`) }), { after: 2500 })
  await d.pause(1500)

  // ── 2.3 Lancer la séance du jour ──────────────────────────────────────────────────────────────────────
  d.mark('2.3 Lancer la séance du jour')
  await d.click(page.getByRole('link', { name: /To-?do/i }).first(), { after: 2000 })
  await expect(page).toHaveURL(/\/todo/)
  await expect(page.getByText(/Révision — Physique, mécanique/).first()).toBeVisible()
  await d.hover(page.getByText(/Révision — Physique, mécanique/).first(), 2500)
  await d.click(page.getByRole('button', { name: /Commencer ma révision/ }).first(), { after: 2500 })

  // ── 2.4 L'écran de préparation ────────────────────────────────────────────────────────────────────────
  d.mark("2.4 L'écran de préparation")
  await expect(page.getByText(/Prévu au calendrier/)).toBeVisible()
  await d.pause(4500)
  await d.type(page.locator('#guided-start-minutes'), '8')
  await d.click(page.locator('#guided-start-new'), { after: 1500 })
  await d.click(page.getByRole('button', { name: 'Commencer ma révision' }), { after: 2500 })

  // ── 2.5 Première activité : la carte mentale ──────────────────────────────────────────────────────────
  d.mark('2.5 Première activité — la carte mentale')
  await expect(page.getByTestId('guided-proposal-reason')).toBeVisible()
  expect.soft(await page.getByRole('heading', { level: 2 }).first().innerText(), 'première activité = carte mentale').toMatch(/Carte mentale/i)
  await d.pause(4000)
  await d.click(page.getByTestId('guided-start-activity'), { after: 3000 })
  await expect(page).toHaveURL(/mindmaps/)
  await d.pause(5000)
  await d.click(page.getByRole('button', { name: /J.ai terminé de consulter/ }), { after: 2500 })

  // ── 2.6 Les cartes, avec des erreurs volontaires ──────────────────────────────────────────────────────
  d.mark('2.6 Les cartes, avec des erreurs volontaires')
  // Constat à l'écran (prise du 2026-12-10) : « J'ai terminé de consulter » enchaîne directement sur la session de
  // cartes, sans repasser par l'écran « Ma révision ». On accepte les deux cas.
  await expect(page).toHaveURL(/flashcards|guided/)
  if (await page.getByTestId('guided-start-activity').isVisible().catch(() => false)) {
    await d.pause(3000)
    await d.click(page.getByTestId('guided-start-activity'), { after: 2500 })
  }
  await expect(page).toHaveURL(/flashcards/)
  let answered = 0
  const guidedNext = page.getByTestId('guided-next')
  while (!(await guidedNext.isVisible().catch(() => false))) {
    const statementEl = page.locator('#session-question-statement')
    if (!(await statementEl.isVisible().catch(() => false))) {
      await d.pause(500)
      continue
    }
    const statement = (await statementEl.innerText()).toLowerCase()
    const known = ANSWERS.find(([k]) => statement.includes(k))
    const right = answered < 3 // 3 justes puis des fausses : < 70 % sur au moins 5 réponses
    const isMcq = (await page.getByRole('radiogroup').count()) > 0
    if (isMcq) {
      const option = right && known ? page.locator('label', { hasText: known[1] }).first() : page.getByRole('radio').first()
      await d.click(option, { after: 500 })
      if (!right) await d.pause(200)
    } else if (right && known) {
      await d.type(page.getByLabel('Saisissez votre réponse'), known[1], { delay: 35 })
    } else {
      await d.type(page.getByLabel('Saisissez votre réponse'), 'Je ne sais pas', { delay: 50 })
    }
    await d.click(page.getByRole('button', { name: /Valider|Je ne sais pas/ }).last(), { after: 500 })
    await expect(page.getByRole('button', { name: 'Continuer', exact: true })).toBeVisible({ timeout: 30_000 })
    await d.pause(2500) // résultat et réponse attendue lisibles
    await d.click(page.getByRole('button', { name: 'Continuer', exact: true }), { after: 600 })
    answered++
  }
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

  // ── 2.7 Le moteur s'adapte, pause et reprise ──────────────────────────────────────────────────────────
  // Constat à l'écran (prise du 2026-12-10) : après la session de cartes, le parcours ouvre DIRECTEMENT la carte
  // mentale (remédiation, après 3 justes sur 6), sans repasser par l'écran « Ma révision » ni demander de confirmation.
  d.mark("2.7 Le moteur s'adapte, pause et reprise")
  await expect(page).toHaveURL(/mindmaps/)
  await expect(page.getByRole('region', { name: 'Parcours de révision' })).toBeVisible()
  await d.hover(page.getByRole('region', { name: 'Parcours de révision' }), 6000)
  const banner = page.getByRole('region', { name: 'Parcours de révision' })
  await d.click(banner.getByRole('button', { name: 'Pause', exact: true }), { after: 2500 })
  await d.pause(2500)
  const resume = page.getByRole('button', { name: 'Reprendre', exact: true })
  await d.click(resume.first(), { after: 2500 })

  // ── 2.8 Le bilan ──────────────────────────────────────────────────────────────────────────────────────
  d.mark('2.8 Le bilan')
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
