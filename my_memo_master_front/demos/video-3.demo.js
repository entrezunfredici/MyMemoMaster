/**
 * Vidéo 3 — Suivi et gamification (≈ 4 min). Transcription de docs/demos/video-3-suivi-gamification.md.
 *
 * Compte : lea@demo.mymemomaster.local. Seeder AVANT la prise, SANS --with-today-session. À tourner dans l'ordre :
 * la séquence 3.4 (mini-session) fait passer Léa à 100 cartes et débloque le badge.
 */
import { test, expect } from '@playwright/test'
import { createDemo, login, saveVideoHook } from './lib/demo.js'
import { answerSession } from './lib/cards.js'

const OUT = 'demos/recordings/video-3'
saveVideoHook(test, OUT, 'video-3.webm')

/** Survole, l'un après l'autre, les éléments dont le texte est présent à l'écran (ceux qui manquent sont signalés). */
async function showcase(d, page, texts, ms = 2200) {
  for (const text of texts) {
    const target = page.getByText(text).first()
    // Les pauses sont raccourcies : on laisse jusqu'à 5 s au contenu pour se charger avant de le déclarer absent.
    await target.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {})
    if (await target.count()) await d.hover(target, ms)
    else console.log(`[video-3] (absent de l'écran) ${text}`)
  }
}

test('Vidéo 3 — suivi et gamification', async ({ page }) => {
  const d = await createDemo(page, { name: 'video-3' })
  await login(d, 'lea@demo.mymemomaster.local')
  await page.goto('/')
  await d.pause(1500)

  // ── 3.1 L'accueil motivant ─────────────────────────────────────────────────────────────────────────────
  d.mark("3.1 L'accueil motivant")
  await expect(page.getByText('Défi du jour')).toBeVisible()
  await showcase(d, page, [/jour(s)? (de suite|consécutifs)/i, /Objectif/i, 'Défi du jour', 'Mes succès'], 3000)

  // ── 3.2 Les indicateurs de progression ─────────────────────────────────────────────────────────────────
  d.mark('3.2 Les indicateurs de progression')
  await d.click(page.getByRole('link', { name: /Ma progression|KPI/i }).first(), { after: 2500 })
  await expect(page).toHaveURL(/\/kpi/)
  await expect(page.getByText(/Révision & Régularité/)).toBeVisible()
  await showcase(d, page, ['Révision & Régularité', 'Temps total de révision', /Streak actuel/, 'Discipline', 'Scores aux exercices'], 3500)
  await showcase(d, page, ['Exercices de classe', /Succès & Badges/], 3500)

  // ── 3.3 Niveau par matière ─────────────────────────────────────────────────────────────────────────────
  d.mark('3.3 Niveau par matière')
  // Le lien « Voir tous mes badges » n'est pas sur /kpi : on passe par l'accueil (où se trouve « Mes succès »).
  await d.click(page.getByRole('link', { name: /^Accueil|Tableau de bord/ }).first(), { after: 2000 })
  await d.click(page.getByRole('link', { name: /Voir tous mes badges/ }).first(), { after: 2500 })
  await expect(page).toHaveURL(/\/profile\/badges/)
  await d.hover(page.getByText('Mes matières'), 2500)
  await showcase(d, page, [/Prochain niveau/], 4000)

  // ── 3.4 Un badge en direct ─────────────────────────────────────────────────────────────────────────────
  d.mark('3.4 Un badge en direct')
  await d.click(page.locator('a[href="/flashcards"]').first(), { after: 2500 })
  await expect(page).toHaveURL(/\/flashcards/)
  const physique = page.locator('li, article, .card, div').filter({ hasText: 'Physique — Mécanique' }).filter({ has: page.getByRole('button', { name: /Lancer la session/ }) }).last()
  await d.hover(physique, 1500)
  await d.click(physique.getByRole('button', { name: /Lancer la session/ }), { after: 2500 })
  await expect(page).toHaveURL(/session/)
  const finished = () => page.getByText('Session terminée !').isVisible()
  const answered = await answerSession(d, () => true, finished, { readMs: 1500 })
  expect(answered, 'au moins 8 cartes pour atteindre 100').toBeGreaterThanOrEqual(8)
  await expect(page.getByText('Session terminée !')).toBeVisible()
  await d.pause(3000)
  await expect(page.getByTestId('badge-celebration')).toBeVisible({ timeout: 30_000 })
  d.mark('(badge « 100 cartes revues »)')
  await d.pause(4000)
  await page.keyboard.press('Escape')
  await d.pause(1000)

  // ── 3.5 Le profil gamifié ─────────────────────────────────────────────────────────────────────────────
  d.mark('3.5 Le profil gamifié')
  await page.goto('/profile/badges')
  await d.pause(2000)
  await showcase(d, page, ['Prochains badges', 'Tous les badges', 'Mon activité'], 3000)
  const badge = page.getByText(/100 cartes/i).first()
  if (await badge.count()) {
    // Le badge tout juste obtenu est animé : le détail est un bonus, on n'échoue pas s'il n'est pas cliquable.
    try {
      await badge.click({ timeout: 5000, force: true })
      await d.pause(3500)
      await page.keyboard.press('Escape')
    } catch {
      console.log('[video-3] (détail du badge non ouvert)')
    }
    await d.pause(800)
  }
  await showcase(d, page, ['Réglages de gamification', 'Montrer mes badges à mes enseignants', "Animations d'obtention", 'Mode zen'], 2800)

  // ── 3.6 Le mode zen et le consentement ────────────────────────────────────────────────────────────────
  d.mark('3.6 Le mode zen et le consentement')
  // La case est visuellement masquée (interrupteur stylé) : on clique sur son libellé.
  const zen = page.getByLabel('Mode zen').locator('xpath=..')
  await d.click(zen, { after: 1000 })
  await expect(page.getByText(/Mode zen activé/).first()).toBeVisible()
  await d.pause(3500)
  await d.click(zen, { after: 1500 })

  await d.click(page.locator('a[href="/classroom"]').first(), { after: 2500 })
  await expect(page).toHaveURL(/\/classroom/)
  const sharingTab = page.getByRole('tab', { name: /Partage de mes KPI/ }).or(page.getByRole('button', { name: /Partage de mes KPI/ }))
  if (await sharingTab.count()) await d.click(sharingTab.first(), { after: 2000 })
  await expect(page.getByText('Partage de mes KPI').first()).toBeVisible()
  await expect(page.getByText(/Martin/).first()).toBeVisible()
  await d.hover(page.getByRole('button', { name: 'Révoquer' }).first(), 5000) // ne pas cliquer
  d.mark('Fin de la prise')
  d.save(OUT)
})
