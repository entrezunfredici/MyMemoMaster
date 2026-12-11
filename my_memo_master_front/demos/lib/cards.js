/**
 * Clé de réponses des cartes « Physique — Mécanique » et session de cartes pilotée (vidéos 2 et 3).
 */
import { expect } from '@playwright/test'

// Clé de réponses (annexe du script) : fragment d'énoncé en minuscules → réponse juste. QCM : texte de l'option.
export const ANSWERS = [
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


/**
 * Répond aux cartes de la session en cours jusqu'à l'écran de fin.
 * @param {object} d - contexte de démo
 * @param {(i:number)=>boolean|'right'|'partial'|'wrong'|'unknown'} plan - sort de la i-ème carte : `true`/`'right'`
 *   (bonne réponse), `'partial'` (début de la bonne réponse, incomplet), `'wrong'` (réponse plausible mais fausse),
 *   `false`/`'unknown'` (clic sur le bouton « Je ne sais pas », sans rien saisir)
 * @param {() => Promise<boolean>} endReached - la session est-elle terminée ?
 * @returns {Promise<number>} nombre de cartes traitées
 */
export async function answerSession(d, plan, endReached, { readMs = 2500 } = {}) {
  const { page } = d
  let answered = 0
  while (!(await endReached().catch(() => false))) {
    const statementEl = page.locator('#session-question-statement')
    if (!(await statementEl.isVisible().catch(() => false))) {
      await d.pause(500)
      continue
    }
    const statement = (await statementEl.innerText()).toLowerCase()
    const known = ANSWERS.find(([k]) => statement.includes(k))
    let outcome = plan(answered)
    if (outcome === true) outcome = 'right'
    if (outcome === false) outcome = 'unknown'
    const isMcq = (await page.getByRole('radiogroup').count()) > 0
    const right = outcome === 'right' || outcome === 'partial'
    if (isMcq) {
      if (outcome !== 'unknown') {
        // Bonne option, ou première option qui n'est PAS la bonne (sinon une « erreur » pourrait tomber juste).
        const labels = page.locator('label', { has: page.getByRole('radio') })
        const rightOption = known ? page.locator('label', { hasText: known[1] }).first() : null
        const option = right && rightOption ? rightOption : labels.filter({ hasNotText: known ? known[1] : '\u0000' }).first()
        await d.click(option, { after: 500 })
      }
    } else if (outcome === 'right' && known) {
      await d.type(page.getByLabel('Saisissez votre réponse'), known[1], { delay: 35 })
    } else if (outcome === 'partial' && known) {
      await d.type(page.getByLabel('Saisissez votre réponse'), known[1].split(/\s+/).slice(0, Math.max(2, Math.ceil(known[1].split(/\s+/).length / 2))).join(' '), { delay: 35 })
    } else if (outcome === 'wrong' || (outcome === 'right' && !known)) {
      await d.type(page.getByLabel('Saisissez votre réponse'), 'Je dirais que cela dépend surtout de la vitesse', { delay: 35 })
    }
    // « unknown » : rien n'est saisi, le bouton s'appelle alors « Je ne sais pas » (parcours guidé).
    await d.click(page.getByRole('button', { name: /Valider|Je ne sais pas/ }).last(), { after: 500 })
    await expect(page.getByRole('button', { name: 'Continuer', exact: true })).toBeVisible({ timeout: 30_000 })
    await d.pause(readMs)
    await d.click(page.getByRole('button', { name: 'Continuer', exact: true }), { after: 600 })
    answered++
  }
  return answered
}
