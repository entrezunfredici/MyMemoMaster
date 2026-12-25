// État d'un tableau ouvert : chargement, traits dessinés (envoyés par lots d'opérations), gomme, zones.
//
// Principe : l'écran réagit tout de suite (mise à jour optimiste) ; les opérations partent par lots toutes les
// FLUSH_DELAY ms, une requête à la fois. Le serveur reste juge : une opération rejetée (droit retiré, zone
// supprimée…) retire l'objet de l'écran et prévient l'utilisateur.

import { computed, ref } from 'vue'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { connectWhiteboardRealtime } from '@/helpers/whiteboardRealtime'
import { userColor } from '@/helpers/whiteboardPresence'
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
// Un curseur distant qui ne bouge plus depuis ce délai disparaît (onglet en veille, perte de réseau)
const CURSOR_TTL_MS = 6000
// Une activité (« dessine », « déplace »…) non renouvelée depuis ce délai est oubliée ; celui qui agit la renouvelle
// toutes les ACTIVITY_REFRESH_MS tant qu'il agit
const ACTIVITY_TTL_MS = 15000
const ACTIVITY_REFRESH_MS = 5000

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

  // ── Temps réel ──
  // 'off' (pas démarré) | 'connecting' | 'online' | 'offline' ; les curseurs et les participants sont éphémères
  const realtimeStatus = ref('off')
  const participants = ref([])
  const cursors = ref({})
  // Sélections des autres, par « utilisateur:zone » ; activités, par utilisateur
  const selections = ref({})
  const activities = ref({})
  const closedReason = ref(null)
  let realtime = null
  let cursorTimer = null
  // Événements reçus pendant que l'état se recharge : rejoués ensuite, dans l'ordre (aucune fenêtre de perte)
  let syncing = false
  let buffered = []
  let reloading = null
  let reloadAgain = false
  let everOnline = false
  // Ce que nous avons annoncé nous-mêmes (renvoyé après une reconnexion ou pour renouveler l'activité)
  let ownSelection = []
  let ownActivity = null
  let ownActivitySentAt = 0
  // Objets effacés ici : un événement tardif (écho de notre propre création) ne doit pas les faire réapparaître
  const removedIds = new Set()
  // Objets créés dans le lot en cours d'envoi
  let inflightIds = new Set()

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
    inflightIds = new Set(batch.map((op) => op.objectId))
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
      inflightIds = new Set()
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
    removedIds.add(objectId)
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

  // ── Temps réel : état partagé avec les autres participants ──

  const pendingObjectIds = () => new Set([...queue.value.map((op) => op.objectId), ...inflightIds])

  /**
   * Recharge le tableau, ses zones (donc nos droits) et ses objets, sans écran de chargement. Ce que nous
   * n'avons pas encore envoyé (objets créés, déplacés) garde sa version locale : le serveur ne l'a pas encore.
   *
   * @returns {Promise<boolean>} false si le rechargement a échoué (réseau) : l'état affiché est inchangé
   */
  const reload = async () => {
    const boardResp = await whiteboardApi.get(boardId)
    if (boardResp?.status !== 200) return false
    board.value = boardResp.data.data
    zones.value = board.value.zones
    const resp = await whiteboardApi.listObjects(boardId)
    if (resp?.status !== 200) return false
    const pending = pendingObjectIds()
    const local = new Map(objects.value.map((object) => [object.id, object]))
    const fromServer = resp.data.data
      .filter((object) => !removedIds.has(object.id))
      .map((object) => (pending.has(object.id) && local.has(object.id) ? local.get(object.id) : object))
    const known = new Set(fromServer.map((object) => object.id))
    const notSentYet = objects.value.filter((object) => pending.has(object.id) && !known.has(object.id))
    objects.value = [...fromServer, ...notSentYet]
    dropUnreadableShared()
    return true
  }

  // Un seul rechargement à la fois ; une demande arrivée pendant l'un déclenche un second passage
  const requestReload = async () => {
    if (reloading) {
      reloadAgain = true
      return reloading
    }
    reloading = (async () => {
      do {
        reloadAgain = false
        await reload()
      } while (reloadAgain)
    })().finally(() => {
      reloading = null
    })
    return reloading
  }

  /**
   * Applique ce qu'un autre participant a fait. Le serveur est autoritatif : un objet n'est remplacé que par une
   * version plus récente, et rien ne touche à un objet que nous avons des modifications en attente d'envoyer
   * (si elles sont en conflit, la réponse du serveur recharge l'état).
   */
  const applyRemoteChanges = ({ created = [], updated = [], deleted = [] }) => {
    if (syncing) {
      buffered.push({ created, updated, deleted })
      return
    }
    const pending = pendingObjectIds()
    let next = objects.value
    let changed = false

    if (deleted.length) {
      const gone = new Set(deleted)
      const kept = next.filter((object) => !gone.has(object.id) && !gone.has(object.parentObjectId))
      if (kept.length !== next.length) {
        next = kept
        changed = true
      }
    }
    const known = new Map(next.map((object) => [object.id, object]))
    const added = created.filter((object) => !known.has(object.id) && !removedIds.has(object.id))
    if (added.length) {
      next = [...next, ...added]
      changed = true
    }
    if (updated.length) {
      const fresher = new Map(
        updated
          .filter((object) => {
            const mine = known.get(object.id)
            return mine && !pending.has(object.id) && object.version > mine.version
          })
          .map((object) => [object.id, object]),
      )
      if (fresher.size) {
        next = next.map((object) => fresher.get(object.id) ?? object)
        changed = true
      }
    }
    if (changed) objects.value = next
  }

  const onJoined = async (list) => {
    participants.value = list
    // Après (re)connexion : on envoie ce qui attendait, puis on reprend l'état du serveur
    await flushAll()
    await requestReload()
    // Le serveur ne garde rien de ce que nous avions annoncé avant la coupure
    if (ownSelection.length) realtime?.sendSelection(ownSelection)
    syncing = false
    const replay = buffered
    buffered = []
    replay.forEach(applyRemoteChanges)
  }

  const onRealtimeStatus = (status) => {
    if (status === 'online') {
      everOnline = true
      // Tout ce qui arrive entre la connexion et le rechargement est gardé de côté
      syncing = true
    }
    // CHOIX: « hors ligne » seulement après une première connexion réussie
    // RAISON: un serveur temps réel injoignable dès l'ouverture ne doit pas alarmer ; le tableau reste utilisable en REST
    realtimeStatus.value = status === 'offline' && !everOnline ? 'connecting' : status
  }

  const onClosed = (reason) => {
    closedReason.value = reason
    failed.value = true
    notif.notify(
      reason === 'deleted' ? 'Ce tableau a été supprimé.' : "Vous n'avez plus accès à ce tableau.",
      'warning',
    )
    disconnectRealtime()
  }

  const onRefresh = () => {
    if (syncing) return
    requestReload()
  }

  const onCursor = ({ userId, x, y }) => {
    const name = participants.value.find((p) => p.userId === userId)?.name ?? ''
    cursors.value = { ...cursors.value, [userId]: { userId, name, x, y, at: Date.now() } }
  }

  const onPresence = (list) => {
    participants.value = list
    const present = new Set(list.map((p) => p.userId))
    const remaining = Object.fromEntries(Object.entries(cursors.value).filter(([id]) => present.has(Number(id))))
    if (Object.keys(remaining).length !== Object.keys(cursors.value).length) cursors.value = remaining
    const keep = (entries) => Object.fromEntries(Object.entries(entries).filter(([, entry]) => present.has(entry.userId)))
    selections.value = keep(selections.value)
    activities.value = keep(activities.value)
  }

  const onSelection = ({ userId, zoneId, objectIds }) => {
    const key = `${userId}:${zoneId}`
    if (!objectIds?.length) {
      if (!(key in selections.value)) return
      selections.value = Object.fromEntries(Object.entries(selections.value).filter(([entryKey]) => entryKey !== key))
      return
    }
    selections.value = { ...selections.value, [key]: { userId, zoneId, objectIds } }
  }

  const onActivity = ({ userId, zoneId, kind, objectIds }) => {
    if (!kind) {
      // L'annonce de fin d'une zone peut arriver après l'annonce de début dans la suivante (salons différents) :
      // on ne retire que l'activité de CETTE zone
      if (activities.value[userId]?.zoneId !== zoneId) return
      activities.value = Object.fromEntries(Object.entries(activities.value).filter(([id]) => Number(id) !== userId))
      return
    }
    activities.value = { ...activities.value, [userId]: { userId, zoneId, kind, objectIds: objectIds ?? [], at: Date.now() } }
  }

  // Droit de lecture retiré sur une zone : ce que les autres y font ne nous concerne plus
  const dropUnreadableShared = () => {
    const readable = (zoneId) => Boolean(zonesById.value.get(zoneId)?.myActions?.includes('read'))
    const kept = Object.entries(selections.value).filter(([, entry]) => readable(entry.zoneId))
    if (kept.length !== Object.keys(selections.value).length) selections.value = Object.fromEntries(kept)
    const keptActivities = Object.entries(activities.value).filter(([, entry]) => readable(entry.zoneId))
    if (keptActivities.length !== Object.keys(activities.value).length) activities.value = Object.fromEntries(keptActivities)
  }

  /**
   * Démarre la collaboration : suit les autres participants et reçoit leurs modifications.
   * Sans effet s'il est déjà démarré.
   */
  const connectRealtime = () => {
    if (realtime) return
    everOnline = false
    realtimeStatus.value = 'connecting'
    realtime = connectWhiteboardRealtime(boardId, {
      onStatus: onRealtimeStatus,
      onJoined,
      onObjects: applyRemoteChanges,
      onRefresh,
      onClosed,
      onPresence,
      onCursor,
      onSelection,
      onActivity,
    })
    cursorTimer = setInterval(() => {
      const now = Date.now()
      const alive = Object.entries(cursors.value).filter(([, cursor]) => cursor.at >= now - CURSOR_TTL_MS)
      if (alive.length !== Object.keys(cursors.value).length) cursors.value = Object.fromEntries(alive)
      const current = Object.entries(activities.value).filter(([, activity]) => activity.at >= now - ACTIVITY_TTL_MS)
      if (current.length !== Object.keys(activities.value).length) activities.value = Object.fromEntries(current)
      // Tant que nous agissons, on renouvelle l'annonce pour que les autres ne l'oublient pas
      if (ownActivity && now - ownActivitySentAt >= ACTIVITY_REFRESH_MS) {
        realtime?.sendActivity(ownActivity)
        ownActivitySentAt = now
      }
    }, 1000)
  }

  const disconnectRealtime = () => {
    realtime?.close()
    realtime = null
    if (cursorTimer) clearInterval(cursorTimer)
    cursorTimer = null
    realtimeStatus.value = 'off'
    participants.value = []
    cursors.value = {}
    selections.value = {}
    activities.value = {}
    ownSelection = []
    ownActivity = null
    syncing = false
    buffered = []
  }

  /** Position du pointeur de l'utilisateur (coordonnées du plan), montrée aux autres participants. */
  const sendCursor = (x, y) => realtime?.sendCursor(x, y)

  /**
   * Annonce aux autres les objets que nous avons sélectionnés (liste vide : plus rien de sélectionné).
   *
   * @param {string[]} objectIds
   */
  const shareSelection = (objectIds) => {
    ownSelection = objectIds
    realtime?.sendSelection(objectIds)
  }

  /**
   * Annonce aux autres ce que nous faisons : tracer et gommer (au point x, y), déplacer (objectIds). `null` : terminé.
   * La zone est celle où l'action a lieu ; sans droit de lecture dessus, rien n'est annoncé.
   *
   * @param {{kind: 'draw'|'move'|'erase', x?: number, y?: number, objectIds?: string[]}|null} activity
   */
  const announceActivity = (activity) => {
    if (!realtime) return
    if (!activity) {
      ownActivity = null
      realtime.sendActivity({ kind: null })
      return
    }
    const zoneId =
      activity.kind === 'move'
        ? objects.value.find((object) => object.id === activity.objectIds?.[0])?.zoneId
        : zoneAt(activity.x, activity.y)?.id
    if (!zoneId || !zonesById.value.get(zoneId)?.myActions?.includes('read')) return
    ownActivity = { kind: activity.kind, zoneId, objectIds: activity.objectIds ?? [] }
    ownActivitySentAt = Date.now()
    realtime.sendActivity(ownActivity)
  }

  const nameOf = (userId) => participants.value.find((participant) => participant.userId === userId)?.name ?? ''
  const remoteCursors = computed(() => Object.values(cursors.value))
  // Chaque sélection et activité porte le nom et la couleur de son auteur, prêts à afficher
  const remoteSelections = computed(() =>
    Object.values(selections.value).map((entry) => ({ ...entry, name: nameOf(entry.userId), color: userColor(entry.userId) })),
  )
  const remoteActivities = computed(() =>
    Object.values(activities.value).map((entry) => ({ ...entry, name: nameOf(entry.userId), color: userColor(entry.userId) })),
  )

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
    realtimeStatus,
    participants,
    remoteCursors,
    remoteSelections,
    remoteActivities,
    shareSelection,
    announceActivity,
    closedReason,
    connectRealtime,
    disconnectRealtime,
    sendCursor,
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
