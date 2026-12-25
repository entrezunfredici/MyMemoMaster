import { nextTick } from 'vue'

/**
 * Émet un vrai PointerEvent sur l'élément d'un wrapper de test.
 *
 * CHOIX: PointerEvent construit ici plutôt que `wrapper.trigger(type, options)`
 * RAISON: depuis jsdom 29, `shiftKey`, `clientX`, `button`… sont des accesseurs en lecture seule hérités de
 *         MouseEvent ; @vue/test-utils (2.5.1 et 2.6.0) tente de les réécrire après coup et lève une TypeError.
 *
 * @param {import('@vue/test-utils').DOMWrapper} wrapper - Élément visé
 * @param {string} type - Type d'événement (`pointerdown`, `pointermove`…)
 * @param {PointerEventInit} [init] - Propriétés de l'événement (coordonnées, touches, bouton)
 * @returns {Promise<void>} Résolue après la mise à jour du DOM par Vue
 */
export function firePointer(wrapper, type, init = {}) {
  wrapper.element.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, ...init }))
  return nextTick()
}
