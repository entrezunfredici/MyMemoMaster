/**
 * Vidéo 1 — Parcours guidé de création (≈ 6 min). Transcription de docs/demos/video-1-creation-guidee.md.
 *
 * Compte : lea.creation@demo.mymemomaster.local (vierge après `seed:demo`). Chaque séquence note son horodatage
 * dans out/video-1/video-1.marks.json pour caler la voix off au montage.
 */
import { test, expect } from '@playwright/test'
import { createDemo, demoPassword } from './lib/demo.js'

const EMAIL = 'lea.creation@demo.mymemomaster.local'
const OUT = 'demos/recordings/video-1'

// Range la vidéo à un endroit stable (le dossier de sortie de Playwright porte le titre du test).
test.afterEach(async ({ page }) => {
  const video = page.video()
  await page.close()
  await video?.saveAs(`${OUT}/video-1.webm`)
})

test('Vidéo 1 — parcours guidé de création', async ({ page }) => {
  const d = await createDemo(page, { name: 'video-1' })
  const banner = page.getByRole('region', { name: 'Parcours de création guidé' }).or(
    page.locator('[aria-label="Parcours de création guidé"]')
  )

  // ── 1.1 Connexion et accueil ────────────────────────────────────────────────────────────────────────────
  d.mark('1.1 Connexion et accueil')
  await page.goto('/auth')
  await d.pause(1500)
  await d.type(page.locator('#login-email'), EMAIL, { clear: false })
  await d.type(page.locator('#login-password'), demoPassword(), { clear: false })
  await d.click(page.getByRole('button', { name: 'Valider', exact: true }).first(), { after: 1500 })
  await expect(page).not.toHaveURL(/\/auth/)

  // La visite de l'interface démarre seule au premier login : une étape à l'écran, puis Échap.
  await d.pause(3500)
  await page.keyboard.press('Escape')
  await d.pause(1200)

  const guidedButton = page.getByRole('button', { name: /Parcours de création guidé/ })
  await d.hover(guidedButton, 3500)
  await d.click(guidedButton, { after: 2500 })
  await expect(page.getByText(/Étape 1\/4/)).toBeVisible()

  // ── 1.2 Étape 1/4 : la carte mentale ───────────────────────────────────────────────────────────────────
  d.mark('1.2 Étape 1/4 — la carte mentale')
  await expect(page).toHaveURL(/\/mindmaps/)
  await d.pause(1500)
  await d.click(page.getByRole('button', { name: /Nouvelle carte/ }))
  const mm = page.getByRole('dialog', { name: 'Nouvelle carte mentale' })
  await d.type(mm.getByLabel('Nom de la carte mentale'), 'Forces et mouvement')
  // La matière est présélectionnée sur une autre : il faut la changer.
  await d.moveTo(mm.getByLabel('Sujet'))
  await mm.getByLabel('Sujet').selectOption({ label: 'Physique-Chimie' })
  await d.pause(1200)
  await d.click(mm.getByRole('button', { name: 'Créer', exact: true }), { after: 2500 })

  // L'éditeur s'ouvre avec le nœud central ; « + » à droite du nœud central, deux fois.
  const nodes = page.locator('.mindmap-node')
  await expect(nodes.first()).toBeVisible()
  const central = nodes.first()
  await d.pause(1500)
  const addChild = () => d.click(central.locator('.mindmap-node__add text'), { after: 1200 })
  await addChild()
  await expect(nodes).toHaveCount(2)
  await renameNode(d, page, nodes.nth(1), 'Poids')
  await addChild()
  await expect(nodes).toHaveCount(3)
  await renameNode(d, page, nodes.nth(2), 'Deuxième loi de Newton')
  await d.pause(800)
  await d.click(page.getByRole('button', { name: 'Sauvegarder' }), { after: 1500 })
  await expect(page.getByText('Sauvegardé ✓')).toBeVisible()
  await expect(page.getByText(/C'est fait/)).toBeVisible()
  await d.pause(2500)
  await nextStep(d, page)

  // ── 1.3 Étape 2/4 : le système de Leitner et sa première carte ────────────────────────────────────────
  d.mark('1.3 Étape 2/4 — système de Leitner et première carte')
  await expect(page).toHaveURL(/\/flashcards/)
  await expect(page.getByText(/Étape 2\/4/)).toBeVisible()
  await d.pause(1500)
  await d.click(page.getByRole('button', { name: /Nouveau système/ }))
  const sys = page.getByRole('dialog').filter({ has: page.getByLabel('Nom du système de Leitner') })
  await d.type(sys.getByLabel('Nom du système de Leitner'), 'Physique — Mécanique')
  await d.hover(sys.getByLabel('Carte mentale liée au système'), 2500)
  await d.click(sys.getByRole('button', { name: 'Créer', exact: true }), { after: 2500 })
  await expect(page.getByText(/Ajoutez maintenant au moins une carte/)).toBeVisible()
  await d.pause(2000)
  await d.click(page.getByRole('button', { name: /Ajouter une carte/ }))
  const card = page.getByRole('dialog').filter({ has: page.getByLabel('Énoncé de la carte') })
  await d.hover(card.getByRole('button', { name: 'Ouverte' }), 1200)
  await d.type(card.getByLabel('Énoncé de la carte'), "Quelle est l'expression du poids d'un objet de masse $m$ ?", { delay: 40 })
  await d.type(card.getByLabel('Réponse de la carte'), '$P = m \\times g$', { delay: 60 })
  await d.pause(3500) // aperçu des formules et badge de qualité visibles
  await d.click(card.getByRole('button', { name: 'Ajouter', exact: true }), { after: 2500 })
  await expect(page.getByText(/Carte enregistrée/)).toBeVisible()
  await d.click(card.getByRole('button', { name: 'Fermer', exact: true }).last(), { after: 1500 })
  await expect(page.getByText(/C'est fait/)).toBeVisible()
  await d.pause(1500)
  await nextStep(d, page)

  // ── 1.4 Étape 3/4 : la série d'exercices ──────────────────────────────────────────────────────────────
  d.mark("1.4 Étape 3/4 — la série d'exercices")
  await expect(page).toHaveURL(/\/exercises/)
  await expect(page.getByText(/Étape 3\/4/)).toBeVisible()
  await d.pause(1500)
  await d.click(page.getByRole('button', { name: /Créer un exercice/ }))
  const ex = page.getByRole('dialog').filter({ has: page.getByLabel("Nom de l'exercice") })
  await expect(ex.getByLabel("Nom de l'exercice")).toHaveValue('Forces et mouvement')
  await d.hover(ex.getByLabel("Nom de l'exercice"), 2500) // prérempli : on le montre sans rien retaper
  const statement = ex.getByLabel("Entrez l'énoncé de la question")
  await d.type(statement.nth(0), "Quelle est l'unité du poids ?")
  await d.type(ex.getByLabel('Réponse correcte (utilisée pour la correction)').first(), 'Le newton (N)')
  await d.pause(1000)

  await d.click(ex.getByRole('button', { name: /Ajouter une question/ }))
  await ex.getByLabel('Type de question').nth(1).selectOption({ label: 'QCM (choix multiple)' })
  await d.pause(800)
  await d.type(statement.nth(1), 'Le poids dépend-il du lieu ?')
  await d.type(ex.getByLabel("Texte de l'option 1"), 'Oui')
  await d.type(ex.getByLabel("Texte de l'option 2"), 'Non')
  await d.click(ex.getByLabel("Marquer l'option 1 comme correcte"))

  await d.click(ex.getByRole('button', { name: /Ajouter une question/ }))
  await ex.getByLabel('Type de question').nth(2).selectOption({ label: 'Texte à trou' })
  await d.pause(800)
  await d.type(statement.nth(2), 'Complétez la phrase.')
  await d.type(ex.getByLabel('Texte à trous avec emplacements'), 'Le poids est une {{0}} dirigée vers le {{1}} de la Terre.')
  await d.type(ex.getByLabel('Réponse du trou 0'), 'force')
  await d.type(ex.getByLabel('Réponse du trou 1'), 'centre')
  await d.pause(1500)
  // La liste des types montre « Phrase à constituer » sans la remplir.
  await d.hover(ex.getByLabel('Type de question').nth(2), 2000)
  await d.click(ex.getByRole('button', { name: "Créer l'exercice" }), { after: 2500 })
  await expect(page.getByText(/Exercice créé avec succès/)).toBeVisible()
  await expect(page.getByText(/C'est fait/)).toBeVisible()
  await d.pause(2000)
  await nextStep(d, page)

  // ── 1.5 Étape 4/4 : planifier la révision ─────────────────────────────────────────────────────────────
  d.mark('1.5 Étape 4/4 — planifier la révision')
  await expect(page).toHaveURL(/\/calendar/)
  await expect(page.getByText(/Étape 4\/4/)).toBeVisible()
  await d.pause(1500)
  await d.click(page.getByRole('button', { name: 'Nouvelle séance de révision' }))
  const ses = page.getByRole('dialog', { name: /Nouvelle séance/ })
  await d.type(ses.getByLabel('Nom de la séance'), 'Révision — Forces et mouvement')
  await ses.getByLabel('Date de la séance').fill(todayIso())
  await ses.getByLabel('Heure de début').fill('18:00')
  await ses.getByLabel('Heure de fin').fill('18:30')
  await d.hover(ses.getByLabel('Système de Leitner lié'), 3000)
  await d.click(ses.getByRole('button', { name: 'Créer la séance' }), { after: 2500 })
  await expect(page.getByText('Révision — Forces et mouvement').first()).toBeVisible()
  await d.pause(2500)

  // ── 1.6 Récapitulatif et passage à la révision ───────────────────────────────────────────────────────
  d.mark('1.6 Récapitulatif et passage à la révision')
  await d.click(page.getByRole('button', { name: /Terminer le parcours/ }), { after: 1500 })
  await expect(page.getByText(/Bravo, parcours terminé/)).toBeVisible()
  await d.pause(4500)
  await d.click(page.getByRole('button', { name: /Commencer mes révisions/ }), { after: 2500 })
  await expect(page.getByText(/Prévu au calendrier/)).toBeVisible()
  await expect(page.getByText(/C.est un nouveau chapitre pour moi/)).toBeVisible()
  await d.pause(6000) // on s'arrête là : on ne démarre pas la révision
  d.mark('Fin de la prise')
  d.save(OUT)
})

/** Date locale du jour, au format attendu par un champ date. */
function todayIso() {
  const t = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())}`
}

/** Bandeau du parcours : « Étape suivante → » (ou « Terminer le parcours 🎉 » à la dernière étape). */
async function nextStep(d, page) {
  await d.click(page.getByRole('button', { name: /Étape suivante/ }), { after: 2000 })
}

/** Renomme le titre d'un nœud (double-clic sur le TITRE) et vide son contenu (double-clic sur le contenu). */
async function renameNode(d, page, node, title) {
  const titleEl = node.locator('.mindmap-node__title')
  await d.moveTo(titleEl)
  await titleEl.dblclick()
  await page.keyboard.press('Control+A')
  await page.keyboard.type(title, { delay: 70 })
  await page.mouse.click(1000, 600) // clic dans le vide : valide la saisie
  await d.pause(700)
  const body = node.locator('.mindmap-node__body')
  await d.moveTo(body)
  await body.dblclick()
  await page.keyboard.press('Control+A')
  await page.keyboard.press('Delete')
  await page.mouse.click(1000, 600)
  await d.pause(900)
}
