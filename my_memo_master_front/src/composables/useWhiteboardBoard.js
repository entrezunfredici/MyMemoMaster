// État d'un tableau ouvert : chargement, traits dessinés (envoyés par lots d'opérations), gomme, zones.
//
// Principe : l'écran réagit tout de suite (mise à jour optimiste) ; les opérations partent par lots toutes les
// FLUSH_DELAY ms, une requête à la fois. Le serveur reste juge : une opération rejetée (droit retiré, zone
// supprimée…) retire l'objet de l'écran et prévient l'utilisateur.

import { computed, ref } from 'vue'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { notif } from '@/helpers/notif'
import { simplifyPoints, toStrokeShape } from '@/helpers/whiteboardGeometry'

const FLUSH_DELAY = 400
const MAX_BATCH = 200

const newId = () => crypto.randomUUID()

export function useWhiteboardBoard(boardId) {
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
  const archived = computed(() => Boolean(board.value?.archivedAt))
  const pendingCount = computed(() => queue.value.length + (sending.value ? 1 : 0))

  const can = (zoneId, action) => !archived.value && Boolean(zonesById.value.get(zoneId)?.myActions?.includes(action))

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
    if (!target || !can(target.zoneId, 'delete')) return false
    objects.value = objects.value.filter((object) => object.id !== objectId && object.parentObjectId !== objectId)
    enqueue({ kind: 'object.delete', objectId })
    return true
  }

  const canDrawAnywhere = computed(() => zones.value.some((zone) => can(zone.id, 'create')))

  return {
    board,
    zones,
    objects,
    loading,
    failed,
    isOwner,
    archived,
    pendingCount,
    defaultZone,
    canDrawAnywhere,
    can,
    zoneAt,
    load,
    loadObjects,
    addStroke,
    removeObject,
    flushAll,
  }
}
