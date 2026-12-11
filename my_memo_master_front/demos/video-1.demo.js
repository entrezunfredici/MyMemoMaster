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

  // L'éditeur s'ouvre avec le nœud central. On dézoome (80 %) pour que toute la carte tienne à l'écran, puis on
  // place chaque item par ⇧ + clic. Les décalages `at` sont en unités du plan, RELATIFS AU NŒUD CENTRAL (pas au
  // parent) : la disposition est pensée d'un bloc pour éviter tout chevauchement. Les grandeurs créées par la
  // proposition « Créer les grandeurs » tombent à (+270, 0) et (−229, +209) de leur formule.
  const nodes = page.locator('.mindmap-node')
  await expect(nodes.first()).toBeVisible()
  await d.pause(1500)
  const zoomOut = page.locator('.mindmap-board__zoom').getByRole('button', { name: 'Zoom arrière' })
  for (let i = 0; i < 2; i++) await d.click(zoomOut, { after: 400 })
  await d.pause(800)

  // Branche 1 (en haut à gauche) — Pesanteur (le poids P est la grandeur, calculée par la formule) : texte, formule P = m × g, puis les grandeurs m et g qui la calculent.
  const poids = await addNode(d, page, { parent: nodes.first(), type: 'text', at: [-420, -360] })
  await renameNode(d, page, poids, 'Pesanteur', "Attraction exercée par la Terre sur un objet")
  const formulePoids = await addNode(d, page, { parent: poids, type: 'formula', at: [-100, -360] })
  await renameNode(d, page, formulePoids, 'Loi de la pesanteur', null)
  // Saisie visuelle (éditeur de formule + boutons du clavier) : P = m ⋅ g
  await fillInterpreterVisual(d, page, formulePoids, '.mindmap-node__formula', [
    'P=m', { tab: 'Opérateurs', btn: 'multiplié (point)' }, 'g',
  ])
  // La carte propose de créer les grandeurs des variables de la formule : on accepte.
  await expect(page.getByText('Créer les grandeurs de la formule ?')).toBeVisible()
  await d.pause(1800)
  await d.click(page.getByRole('button', { name: 'Créer les grandeurs' }), { after: 1500 })
  await expect(nodes).toHaveCount(5)
  // La grandeur « g » tombe sur la branche Forces → Poids : on la range sous « m » en la faisant glisser.
  await moveNode(d, page, quantityNode(page, 'g'), [170, -190])
  await setQuantity(d, page, 'm', 5, 'kg')
  await setQuantity(d, page, 'g', 9.81, 'm.s^-2')
  // La formule se calcule seule à partir des grandeurs reliées.
  await expect(formulePoids.getByText(/49[.,]0/)).toBeVisible()
  await d.hover(formulePoids, 3500)

  // Branche 2 (à droite) — Deuxième loi de Newton : texte, formule F = m × a et graphique avec curseur.
  const newton = await addNode(d, page, { parent: nodes.first(), type: 'text', at: [440, -130] })
  await renameNode(d, page, newton, '2e loi de Newton', 'Somme des forces = masse × accélération')
  const formuleNewton = await addNode(d, page, { parent: newton, type: 'formula', at: [440, 60] })
  await renameNode(d, page, formuleNewton, 'Relation fondamentale', null)
  await fillInterpreter(d, page, formuleNewton, '.mindmap-node__formula', 'F = m \\times a')
  await dismissVariablePrompt(d, page)
  const graphique = await addNode(d, page, { parent: newton, type: 'graph', at: [500, 300] })
  await renameNode(d, page, graphique, 'Position en fonction du temps', null)
  await fillInterpreter(d, page, graphique, '.mmgraph__empty', 'y = \\frac{1}{2} a x^{2}')
  await expect(graphique.locator('.mmgraph__curve')).toBeVisible()
  await d.pause(1500)
  // Le paramètre « a » se règle au curseur : la courbe suit.
  const slider = graphique.getByRole('slider').first()
  await d.moveTo(slider)
  await slider.fill('0.4')
  await d.pause(1500)
  await slider.fill('0.8')
  await d.pause(2500)
  // Le même nœud peut s'afficher en formule.
  await d.click(graphique.getByRole('button', { name: 'Formule', exact: true }), { after: 2500 })
  await d.click(graphique.getByRole('button', { name: 'Graphique', exact: true }), { after: 1500 })

  // Branche 3 (en bas à gauche) — Énergie cinétique : texte et formule.
  const energie = await addNode(d, page, { parent: nodes.first(), type: 'text', at: [-440, 120] })
  await renameNode(d, page, energie, 'Énergie cinétique', "Énergie d'un objet en mouvement")
  const formuleEnergie = await addNode(d, page, { parent: energie, type: 'formula', at: [-440, 330] })
  await renameNode(d, page, formuleEnergie, "Formule de l'énergie", null)
  // Saisie visuelle : indice, fraction et exposant par les boutons du clavier (Tab = placeholder suivant) : E_c = ½ ⋅ m ⋅ v²
  const POINT = { tab: 'Opérateurs', btn: 'multiplié (point)' }
  await fillInterpreterVisual(d, page, formuleEnergie, '.mindmap-node__formula', [
    { tab: 'Formules', btn: 'indice' }, 'E', { key: 'Tab' }, 'c', { key: 'ArrowRight' }, '=',
    { tab: 'Formules', btn: 'fraction' }, '1', { key: 'Tab' }, '2', { key: 'ArrowRight' },
    POINT, 'm', POINT,
    { tab: 'Formules', btn: 'exposant' }, 'v', { key: 'Tab' }, '2',
  ])
  await dismissVariablePrompt(d, page)
  await d.pause(2500)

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

/** Clic dans une zone vide du canevas (coin haut-gauche, libre de nœuds) : valide une saisie et désélectionne. */
async function clickEmpty(page) {
  const box = await page.locator('.mindmap-board').boundingBox()
  await page.mouse.click(box.x + 24, box.y + 24)
}

/**
 * Renomme le titre d'un nœud (double-clic sur le TITRE) et remplace son contenu (double-clic sur le contenu).
 * `body` vide : le contenu est effacé ; `null` : le contenu n'est pas touché.
 */
async function renameNode(d, page, node, title, body = '') {
  const titleEl = node.locator('.mindmap-node__title')
  await d.moveTo(titleEl)
  await titleEl.dblclick()
  await page.keyboard.press('Control+A')
  await page.keyboard.type(title, { delay: 70 })
  await clickEmpty(page) // valide la saisie
  await d.pause(700)
  if (body === null) return // formule / graphique : pas de contenu texte
  const bodyEl = node.locator('.mindmap-node__body')
  await d.moveTo(bodyEl)
  await bodyEl.dblclick()
  await page.keyboard.press('Control+A')
  if (body) await page.keyboard.type(body, { delay: 45 })
  else await page.keyboard.press('Delete')
  await clickEmpty(page)
  await d.pause(900)
}

/** Sélectionne un nœud en cliquant sur sa bordure gauche (le centre est occupé par ses champs éditables). */
async function selectNode(d, page, node) {
  const rect = node.locator('rect').first()
  await rect.scrollIntoViewIfNeeded()
  const box = await rect.boundingBox()
  const x = box.x + 3
  const y = box.y + box.height / 2
  await page.mouse.move(x, y, { steps: 25 })
  await d.pause(250)
  await page.mouse.click(x, y)
  await d.pause(400)
}

/**
 * Ajoute un item enfant de `parent` : on le sélectionne, on choisit le type par défaut dans la palette, puis ⇧ + clic
 * à `at` = [dx, dy] (unités du plan, relatives au nœud central, mises à l'échelle du zoom).
 * @returns le nouveau nœud (le dernier du DOM).
 */
async function addNode(d, page, { parent, type, at: [dx, dy] }) {
  const nodes = page.locator('.mindmap-node')
  const before = await nodes.count()
  await selectNode(d, page, parent)
  const typeSelect = page.getByTestId('builder-tools').getByLabel('Type par défaut', { exact: true })
  await d.moveTo(typeSelect)
  await typeSelect.selectOption(type)
  await d.pause(600)

  const zoom = parseInt(await page.locator('.mindmap-board__zoom-level').innerText(), 10) / 100
  const origin = await nodes.first().locator('rect').first().boundingBox()
  const board = await page.locator('.mindmap-board').boundingBox()
  const x = origin.x + origin.width / 2 + dx * zoom
  const y = origin.y + origin.height / 2 + dy * zoom
  if (x < board.x + 130 || x > board.x + board.width - 130 || y < board.y + 90 || y > board.y + board.height - 90) {
    throw new Error(`Position (${Math.round(x)}, ${Math.round(y)}) hors du canevas : revoir le zoom ou les décalages`)
  }
  await page.mouse.move(x, y, { steps: 30 })
  await d.pause(400)
  await page.keyboard.down('Shift')
  await page.mouse.click(x, y)
  await page.keyboard.up('Shift')
  await expect(nodes).toHaveCount(before + 1)
  await d.pause(900)
  return nodes.nth(before)
}

/** Ouvre l'interpréteur depuis un nœud (double-clic sur `selector`) et attend la fenêtre. */
async function openInterpreterFrom(d, page, node, selector) {
  // La fenêtre de l'interpréteur vit dans la palette du nœud sélectionné : le double-clic dans un graphique ne
  // sélectionne pas le nœud (pointerdown arrêté), et le renommage vient de désélectionner. On le sélectionne donc.
  await selectNode(d, page, node)
  const zone = node.locator(selector)
  await d.moveTo(zone)
  await zone.dblclick()
  await expect(page.getByLabel('Saisir ou coller votre contenu mathématique')).toBeVisible()
  await d.pause(1500)
}

/** Ouvre l'interpréteur, saisit du LaTeX dans la zone brute (mode expert) et l'insère. */
async function fillInterpreter(d, page, node, selector, latex) {
  await openInterpreterFrom(d, page, node, selector)
  await d.type(page.getByLabel('Saisir ou coller votre contenu mathématique'), latex, { delay: 70 })
  await d.pause(2500) // le rendu de la formule s'affiche dans « Résultat »
  await d.click(page.getByRole('button', { name: "Insérer dans l'item" }), { after: 1500 })
}

/**
 * Ouvre l'interpréteur et saisit la formule dans l'éditeur visuel, comme un élève : frappe au clavier, boutons de la
 * palette à onglets (`{ tab, btn }` = onglet puis bouton par son nom accessible) et touches de navigation (`{ key }`).
 */
async function fillInterpreterVisual(d, page, node, selector, steps) {
  await openInterpreterFrom(d, page, node, selector)
  const field = page.locator('math-field')
  await expect(field).toBeVisible()
  await d.click(field, { after: 600 })
  for (const step of steps) {
    if (typeof step === 'string') {
      await page.keyboard.type(step, { delay: 160 })
    } else if (step.key) {
      await page.keyboard.press(step.key)
    } else {
      await page.getByRole('tab', { name: step.tab, exact: true }).click()
      await d.click(page.getByRole('button', { name: step.btn, exact: true }), { after: 400 })
    }
    await d.pause(350)
  }
  await d.pause(2500) // le rendu de la formule s'affiche dans « Résultat »
  await d.click(page.getByRole('button', { name: "Insérer dans l'item" }), { after: 1500 })
}

/** Refuse la proposition de créer les grandeurs d'une formule (si elle s'affiche). */
async function dismissVariablePrompt(d, page) {
  const prompt = page.getByText('Créer les grandeurs de la formule ?')
  await prompt.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {})
  if (await prompt.isVisible()) {
    await d.pause(1000)
    await d.click(page.getByRole('button', { name: 'Ignorer', exact: true }), { after: 1000 })
  }
}

/** Nœud grandeur dont le titre est le symbole. */
const quantityNode = (page, symbol) =>
  page.locator('.mindmap-node').filter({
    has: page.locator('.mindmap-node__title', { hasText: new RegExp(`^${symbol}$`) }),
  })

/** Fait glisser un nœud (saisi par sa bordure gauche) vers `to` = [dx, dy], relatif au nœud central comme `addNode`. */
async function moveNode(d, page, node, [dx, dy]) {
  const zoom = parseInt(await page.locator('.mindmap-board__zoom-level').innerText(), 10) / 100
  const origin = await page.locator('.mindmap-node').first().locator('rect').first().boundingBox()
  const box = await node.locator('rect').first().boundingBox()
  const grabX = box.x + 3
  const grabY = box.y + box.height / 2
  const targetX = origin.x + origin.width / 2 + dx * zoom - (box.width / 2 - 3)
  const targetY = origin.y + origin.height / 2 + dy * zoom
  await page.mouse.move(grabX, grabY, { steps: 25 })
  await d.pause(300)
  await page.mouse.down()
  await page.mouse.move(targetX, targetY, { steps: 40 })
  await page.mouse.up()
  await d.pause(900)
}

/** Renseigne valeur et unité d'une grandeur (nœud dont le titre est le symbole) depuis la palette. */
async function setQuantity(d, page, symbol, value, unit) {
  const node = quantityNode(page, symbol)
  await selectNode(d, page, node)
  const tools = page.getByTestId('builder-tools')
  await d.type(tools.getByLabel('Valeur de la grandeur'), String(value))
  await page.keyboard.press('Tab') // la valeur est validée à la sortie du champ
  await d.type(tools.getByLabel('Unité de la grandeur'), unit)
  await page.keyboard.press('Tab')
  await d.pause(900)
}
