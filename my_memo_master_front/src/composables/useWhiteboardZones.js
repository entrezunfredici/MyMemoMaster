// Gestion des zones d'un tableau ouvert (propriétaire ou enseignant du groupe) : création par un rectangle tracé,
// déplacement / redimensionnement, renommage, suppression.
//
// Contrairement aux traits (opérations par lots), chaque changement de zone est une requête : il est rare, et le
// serveur doit le valider (profondeur d'imbrication, version) avant que l'on dessine dedans. L'écran est mis à
// jour tout de suite et revient en arrière si le serveur refuse.

import { whiteboardApi } from '@/helpers/whiteboardApi'
import { notif } from '@/helpers/notif'
import { descendantIds, nextZoneName, parentZoneFor } from '@/helpers/whiteboardZones'

// Le gestionnaire du tableau a tous les droits sur toute zone (voir WhiteboardPolicy côté API)
const ALL_ACTIONS = ['read', 'create', 'edit_content', 'transform', 'delete']

/**
 * @param {number} boardId
 * @param {{zones: import('vue').Ref<Object[]>, objects: import('vue').Ref<Object[]>}} state - état du tableau
 *   (useWhiteboardBoard) : les zones et objets affichés
 */
export function useWhiteboardZones(boardId, { zones, objects }) {
  const findZone = (zoneId) => zones.value.find((zone) => zone.id === zoneId)

  // Remplace la zone dans un nouveau tableau : le canvas ne surveille que l'identité et la longueur de la liste
  const replaceZone = (zone) => {
    zones.value = zones.value.map((item) => (item.id === zone.id ? zone : item))
  }

  const reloadZones = async () => {
    const resp = await whiteboardApi.listZones(boardId)
    if (resp?.status === 200) zones.value = resp.data.data
  }

  const failure = (resp, fallback) => notif.notify(resp?.data?.message || fallback, 'error')

  /**
   * Crée une zone sur le rectangle tracé, dans la zone encadrée qui le contient le cas échéant.
   *
   * @param {{x: number, y: number, width: number, height: number}} rect - coordonnées du plan
   * @returns {Promise<Object|null>} la zone créée, ou null si le serveur refuse
   */
  const createZone = async (rect) => {
    const parent = parentZoneFor(rect, zones.value)
    const resp = await whiteboardApi.createZone(boardId, {
      name: nextZoneName(zones.value),
      ...rect,
      parentZoneId: parent?.id ?? null,
      zIndex: zones.value.length,
    })
    if (resp?.status !== 201) {
      failure(resp, 'Impossible de créer la zone.')
      return null
    }
    const zone = { ...resp.data.data, myActions: ALL_ACTIONS }
    zones.value = [...zones.value, zone]
    return zone
  }

  /**
   * Déplace ou redimensionne une zone. Si elle sort de sa zone parente ou entre dans une autre, elle change de
   * parente. Le contenu de la zone ne bouge pas : il lui appartient toujours.
   *
   * @param {string} zoneId
   * @param {{x: number, y: number, width: number, height: number}} rect
   * @returns {Promise<boolean>}
   */
  const placeZone = async (zoneId, rect) => {
    const zone = findZone(zoneId)
    if (!zone || zone.isDefault) return false
    const body = { ...rect, baseVersion: zone.version }
    const parentId = parentZoneFor(rect, zones.value, zoneId)?.id ?? null
    if (parentId !== (zone.parentZoneId ?? null)) body.parentZoneId = parentId

    replaceZone({ ...zone, ...rect, parentZoneId: parentId })
    const resp = await whiteboardApi.updateZone(boardId, zoneId, body)
    if (resp?.status === 200) {
      replaceZone({ ...resp.data.data, myActions: zone.myActions })
      return true
    }
    failure(resp, 'Impossible de déplacer la zone.')
    // Version périmée : quelqu'un d'autre a modifié les zones, on repart de l'état du serveur
    if (resp?.status === 409) await reloadZones()
    else replaceZone(zone)
    return false
  }

  /**
   * Renomme une zone.
   *
   * @param {string} zoneId
   * @param {string} name
   * @returns {Promise<boolean>}
   */
  const renameZone = async (zoneId, name) => {
    const zone = findZone(zoneId)
    const clean = name.trim()
    if (!zone || !clean || clean === zone.name) return false
    const resp = await whiteboardApi.updateZone(boardId, zoneId, { name: clean, baseVersion: zone.version })
    if (resp?.status === 200) {
      replaceZone({ ...resp.data.data, myActions: zone.myActions })
      return true
    }
    failure(resp, 'Impossible de renommer la zone.')
    if (resp?.status === 409) await reloadZones()
    return false
  }

  /**
   * Supprime une zone, ses zones filles et tout leur contenu (le serveur supprime en cascade).
   *
   * @param {string} zoneId
   * @returns {Promise<boolean>}
   */
  const removeZone = async (zoneId) => {
    const zone = findZone(zoneId)
    if (!zone || zone.isDefault) return false
    const resp = await whiteboardApi.removeZone(boardId, zoneId)
    if (resp?.status !== 200) {
      failure(resp, 'Impossible de supprimer la zone.')
      return false
    }
    const removed = new Set([zoneId, ...descendantIds(zoneId, zones.value)])
    zones.value = zones.value.filter((item) => !removed.has(item.id))
    objects.value = objects.value.filter((object) => !removed.has(object.zoneId))
    return true
  }

  return { createZone, placeZone, renameZone, removeZone }
}
