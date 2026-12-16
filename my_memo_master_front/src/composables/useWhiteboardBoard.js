// État d'un tableau ouvert : chargement, traits dessinés (envoyés par lots d'opérations), gomme, zones.
//
// Principe : l'écran réagit tout de suite (mise à jour optimiste) ; les opérations partent par lots toutes les
// FLUSH_DELAY ms, une requête à la fois. Le serveur reste juge : une opération rejetée (droit retiré, zone
// supprimée…) retire l'objet de l'écran et prévient l'utilisateur.

import { computed, ref } from 'vue'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { notif } from '@/helpers/notif'
import {
  eraseFromPoints,
  simplifyPoints,
  strokeAbsolutePoints,
  strokeHit,
  toStrokeShape,
} from '@/helpers/whiteboardGeometry'

const FLUSH_DELAY = 400
const MAX_BATCH = 200

const newId = () => crypto.randomUUID()

// Actions qu'un auteur peut faire sur ses propres objets dès qu'il peut créer dans leur zone (même règle que l'API,
// WhiteboardObject.service._canActOn)
const OWN_OBJECT_ACTIONS = ['edit_content', 'transform', 'delete']

/**
 * @param {number} boardId
 * @param {{currentUserId?: () => (number|undefined)}} [options] - utilisateur connecté : il peut reprendre ses
 *   propres objets
 */
export function useWhiteboardBoard(boardId, { currentUserId = () => undefined } = {}) {
  const board = ref(null)
  const zones = ref([])
  const objects = ref([])
  const loading = ref(true)
  const failed = ref(false)
  const queue = ref([])
  const sending = ref(false)
  let timer = null

  const zonesById = computed(() => new Map(zones.value.map((zone) => [zone.id, zone])))
  const defaultZone = computed(() => zones.value.find((zone) => zone.isDefault) ?? null)
  const isOwner = computed(() => board.value?.isOwner === true)
  // Gestion du tableau et de ses zones : propriétaire ou enseignant de son groupe classe (champ fourni par l'API)
  const canManage = computed(() => board.value?.canManage === true || isOwner.value)
  const archived = computed(() => Boolean(board.value?.archivedAt))
  const pendingCount = computed(() => queue.value.length + (sending.value ? 1 : 0))

  const can = (zoneId, action) => !archived.value && Boolean(zonesById.value.get(zoneId)?.myActions?.includes(action))

  /**
   * Droit d'agir sur un objet : l'action donnée par sa zone, ou, pour son auteur, celle de reprendre ce qu'il a
   * tracé tant qu'il peut créer dans la zone (les objets tracés ici portent aussi leur auteur, `createdBy`).
   */
  const canOnObject = (object, action) => {
    if (can(object.zoneId, action)) return true
    const userId = currentUserId()
    const mine = userId !== undefined && userId !== null && object.createdBy === userId
    return OWN_OBJECT_ACTIONS.includes(action) && mine && can(object.zoneId, 'create')
  }

  /**
   * Zone qui reçoit un tracé commencé au point (x, y) : la zone délimitée la plus profonde qui le contient,
   * sinon la zone par défaut (illimitée).
   */
  const zoneAt = (x, y) => {
    const depthOf = (zone) => {
      let depth = 0
      for (let z = zone; z?.parentZoneId; z = zonesById.value.get(z.parentZoneId)) depth += 1
      return depth
    }
    const containing = zones.value
      .filter(
        (zone) =>
          !zone.isDefault &&
          zone.width != null &&
          x >= zone.x &&
          y >= zone.y &&
          x <= zone.x + zone.width &&
          y <= zone.y + zone.height,
      )
      .sort((a, b) => depthOf(b) - depthOf(a) || b.zIndex - a.zIndex)
    return containing[0] ?? defaultZone.value
  }

  const load = async () => {
    loading.value = true
    failed.value = false
    const boardResp = await whiteboardApi.get(boardId)
    if (boardResp?.status !== 200) {
      failed.value = true
      loading.value = false
      return false
    }
    board.value = boardResp.data.data
    zones.value = board.value.zones
    await loadObjects()
    loading.value = false
    return true
  }

  const loadObjects = async () => {
    const resp = await whiteboardApi.listObjects(boardId)
    if (resp?.status === 200) objects.value = resp.data.data
  }

  const schedule = () => {
    if (timer) return
    timer = setTimeout(() => {
      timer = null
      flush()
    }, FLUSH_DELAY)
  }

  const flush = async () => {
    if (sending.value || queue.value.length === 0) return
    sending.value = true
    const batch = queue.value.splice(0, MAX_BATCH)
    try {
      const resp = await whiteboardApi.sendOperations(boardId, batch)
      if (resp?.status !== 200) {
        // Réseau coupé ou refus global : le lot est remis en tête pour le prochain essai
        queue.value.unshift(...batch)
        notif.notify('Enregistrement impossible pour le moment, nouvel essai en cours.', 'warning')
        setTimeout(schedule, 3000)
        return
      }
      applyResults(batch, resp.data.data)
    } finally {
      sending.value = false
      if (queue.value.length) schedule()
    }
  }

  const applyResults = (batch, results) => {
    let reload = false
    results.forEach((result, index) => {
      const op = batch[index]
      if (result.status === 'applied') {
        const local = objects.value.find((object) => object.id === op.objectId)
        if (local && result.objectVersion) local.version = result.objectVersion
        return
      }
      reload = true
      if (op.kind === 'object.create') objects.value = objects.value.filter((object) => object.id !== op.objectId)
      notif.notify(result.message || 'Une modification a été refusée.', 'error')
    })
    if (reload) loadObjects()
  }

  const enqueue = (operation) => {
    queue.value.push({ operationId: newId(), ...operation })
    schedule()
  }

  /**
   * Termine l'envoi en attente (changement de page, fermeture) : renvoie true s'il ne reste rien.
   */
  const flushAll = async () => {
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    for (let i = 0; i < 20 && queue.value.length; i += 1) await flush()
    return queue.value.length === 0
  }

  /**
   * Ajoute un trait (coordonnées absolues du plan) dans la zone qui contient son point de départ.
   *
   * @returns {boolean} false si l'utilisateur n'a pas le droit de dessiner à cet endroit
   */
  const addStroke = (absolutePoints, style) => {
    const zone = zoneAt(absolutePoints[0], absolutePoints[1])
    if (!zone || !can(zone.id, 'create')) return false
    const { geometry, points } = toStrokeShape(simplifyPoints(absolutePoints))
    const object = {
      id: newId(),
      zoneId: zone.id,
      parentObjectId: null,
      type: 'stroke',
      createdBy: currentUserId(),
      ...geometry,
      rotation: 0,
      zIndex: objects.value.length,
      version: 1,
      style,
      payload: { points },
    }
    objects.value.push(object)
    enqueue({
      kind: 'object.create',
      objectId: object.id,
      zoneId: zone.id,
      type: 'stroke',
      geometry: { ...geometry, zIndex: object.zIndex },
      style,
      payload: { points },
    })
    return true
  }

  /**
   * Efface un objet (et ses enfants, supprimés en cascade par le serveur).
   */
  const removeObject = (objectId) => {
    const target = objects.value.find((object) => object.id === objectId)
    if (!target || !canOnObject(target, 'delete')) return false
    objects.value = objects.value.filter((object) => object.id !== objectId && object.parentObjectId !== objectId)
    dropObject(objectId)
    return true
  }

  /**
   * Retire un objet côté serveur. La file ne contient que des opérations pas encore parties : si la création de
   * l'objet y est encore, le serveur ne l'a jamais vu et il suffit d'abandonner ses opérations.
   */
  const dropObject = (objectId) => {
    // CHOIX: annuler une création non partie plutôt qu'envoyer création puis suppression
    // RAISON: la gomme qui efface recoupe sans cesse, pendant le même geste, les morceaux qu'elle vient de créer
    const unsent = queue.value.some((op) => op.objectId === objectId && op.kind === 'object.create')
    queue.value = queue.value.filter((op) => op.objectId !== objectId)
    if (!unsent) enqueue({ kind: 'object.delete', objectId })
  }

  /**
   * Déplace un objet (coordonnées absolues de son coin haut-gauche). Un objet ne quitte pas sa zone : le
   * déplacement est refusé si son premier point passe de sa zone à une autre. Un objet déjà hors de sa zone (zone
   * déplacée sans son contenu) reste déplaçable, pour pouvoir l'y ramener.
   *
   * @returns {'moved'|'forbidden'|'outside'} issue du déplacement
   */
  const moveObject = (objectId, x, y) => {
    const target = objects.value.find((object) => object.id === objectId)
    if (!target || !canOnObject(target, 'transform')) return 'forbidden'
    const nx = Math.round(x * 10) / 10
    const ny = Math.round(y * 10) / 10
    const first = target.type === 'stroke' ? target.payload.points : [0, 0]
    const inZone = (ox, oy) => zoneAt(ox + first[0], oy + first[1])?.id === target.zoneId
    if (inZone(target.x, target.y) && !inZone(nx, ny)) return 'outside'
    // CHOIX: version avancée dès l'envoi en file
    // RAISON: deux déplacements rapprochés partiraient sinon avec la même version de base et le second serait
    // refusé comme un conflit ; un vrai conflit (autre utilisateur) recharge les objets (applyResults)
    const moved = { ...target, x: nx, y: ny, version: target.version + 1 }
    objects.value = objects.value.map((object) => (object.id === objectId ? moved : object))
    enqueue({ kind: 'object.transform', objectId, baseVersion: target.version, changes: { x: nx, y: ny } })
    return 'moved'
  }

  /**
   * Gomme qui efface : retire des traits la partie couverte par le disque (x, y, radius). Un trait coupé est
   * remplacé par ses morceaux restants (même zone, même style, même place dans l'empilement).
   *
   * @returns {'erased'|'forbidden'|'none'} 'forbidden' si un trait touché ne peut pas être modifié ici
   */
  const eraseAt = (x, y, radius) => {
    let outcome = 'none'
    const next = []
    for (const object of objects.value) {
      if (object.type !== 'stroke' || !strokeHit(object, x, y, radius)) {
        next.push(object)
        continue
      }
      // Couper = supprimer le trait et créer ses morceaux
      if (!canOnObject(object, 'delete') || !can(object.zoneId, 'create')) {
        if (outcome === 'none') outcome = 'forbidden'
        next.push(object)
        continue
      }
      const reach = radius + (object.style?.width ?? 2) / 2
      const { changed, pieces } = eraseFromPoints(strokeAbsolutePoints(object), x, y, reach)
      if (!changed) {
        next.push(object)
        continue
      }
      outcome = 'erased'
      dropObject(object.id)
      for (const piece of pieces) {
        const { geometry, points } = toStrokeShape(simplifyPoints(piece))
        const created = {
          id: newId(),
          zoneId: object.zoneId,
          parentObjectId: null,
          type: 'stroke',
          // Comme sur le serveur : les morceaux appartiennent à celui qui gomme
          createdBy: currentUserId(),
          ...geometry,
          rotation: 0,
          zIndex: object.zIndex,
          version: 1,
          style: object.style,
          payload: { points },
        }
        next.push(created)
        enqueue({
          kind: 'object.create',
          objectId: created.id,
          zoneId: created.zoneId,
          type: 'stroke',
          geometry: { ...geometry, zIndex: created.zIndex },
          style: created.style,
          payload: { points },
        })
      }
    }
    if (outcome === 'erased') objects.value = next
    return outcome
  }

  const canDrawAnywhere = computed(() => zones.value.some((zone) => can(zone.id, 'create')))

  return {
    board,
    zones,
    objects,
    loading,
    failed,
    isOwner,
    canManage,
    archived,
    pendingCount,
    defaultZone,
    canDrawAnywhere,
    can,
    canOnObject,
    zoneAt,
    load,
    loadObjects,
    addStroke,
    removeObject,
    moveObject,
    eraseAt,
    flushAll,
  }
}
