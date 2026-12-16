// Droits d'une classe sur une zone de tableau, présentés en niveaux simples plutôt qu'en liste d'actions.
//
// Rappel des règles de l'API (WhiteboardPolicy) : un élève lit tout tableau de classe visible ; une règle de zone
// ajoute des actions ; une zone sans règle hérite de la règle de sa zone parente.

const EDIT_ACTIONS = ['read', 'create', 'edit_content', 'transform', 'delete']

// `actions: null` = aucune règle sur la zone (la règle est retirée)
export const CLASS_RIGHT_LEVELS = [
  { value: 'inherit', label: 'Comme la zone parente', actions: null, childOnly: true },
  { value: 'read', label: 'Consulter seulement', actions: ['read'] },
  { value: 'draw', label: 'Ajouter des traits', actions: ['read', 'create'] },
  { value: 'edit', label: 'Tout modifier, y compris le travail des autres', actions: EDIT_ACTIONS },
]

const sameActions = (a, b) => a.length === b.length && a.every((action) => b.includes(action))

/**
 * Niveau correspondant à la règle d'une classe sur une zone.
 *
 * @param {string[]|null} actions - actions de la règle, ou null s'il n'y en a pas
 * @param {boolean} isRootZone - zone sans parente (sans règle, la classe n'y fait que consulter)
 * @returns {string} valeur d'un niveau de CLASS_RIGHT_LEVELS, ou 'custom' (règle posée autrement, par l'API)
 */
export function classRightLevel(actions, isRootZone) {
  if (!actions) return isRootZone ? 'read' : 'inherit'
  const level = CLASS_RIGHT_LEVELS.find((item) => item.actions && sameActions(item.actions, actions))
  return level ? level.value : 'custom'
}

/**
 * Actions à enregistrer pour un niveau.
 *
 * @param {string} level
 * @param {boolean} isRootZone
 * @returns {string[]|null} null = retirer la règle
 */
export function classRightActions(level, isRootZone) {
  // CHOIX: sur une zone sans parente, « Consulter seulement » retire la règle au lieu d'enregistrer ['read']
  // RAISON: les élèves lisent déjà tout tableau visible ; une règle ['read'] n'y ajouterait rien
  if (level === 'read' && isRootZone) return null
  const found = CLASS_RIGHT_LEVELS.find((item) => item.value === level)
  if (!found) throw new Error(`Niveau de droit inconnu : ${level}`)
  return found.actions
}

/**
 * Niveaux proposés pour une zone (« Comme la zone parente » n'a de sens que pour une zone imbriquée).
 *
 * @param {boolean} isRootZone
 * @returns {Array<{value: string, label: string}>}
 */
export function classRightOptions(isRootZone) {
  return CLASS_RIGHT_LEVELS.filter((item) => !(isRootZone && item.childOnly))
}
