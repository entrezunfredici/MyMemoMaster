// Présence des autres participants sur un tableau : une couleur par personne (la même sur le curseur, la sélection
// et la liste des participants) et les mots employés pour dire ce qu'elle fait.

import { themeHex } from '@/helpers/themeColors'

const COLORS = ['--red-500', '--orange-500', '--green-500', '--teal-500', '--violet-500', '--indigo-500']

// Activité diffusée par le serveur (`draw`, `move`, `erase`) et formulation affichée
const ACTIVITY_LABELS = { draw: 'dessine', move: 'déplace', erase: 'gomme' }

/**
 * @param {number} userId
 * @returns {string} couleur hexadécimale (variables du thème), stable pour un même utilisateur
 */
export const userColor = (userId) => themeHex(COLORS[Math.abs(Number(userId) || 0) % COLORS.length])

/**
 * @param {string} kind - 'draw' | 'move' | 'erase'
 * @returns {string} verbe affiché (« dessine »…), chaîne vide si l'activité est inconnue
 */
export const activityLabel = (kind) => ACTIVITY_LABELS[kind] ?? ''
