const { Server } = require('socket.io')
const jwt = require('jsonwebtoken')
const logger = require('../helpers/logger')
const tokenBlacklist = require('../helpers/tokenBlacklist')
const WhiteboardError = require('../helpers/whiteboard/WhiteboardError')
const policy = require('./WhiteboardPolicy.service')
const { Op } = require('sequelize')
const { User, WhiteboardObject } = require('../models/index')

// Salons : un par tableau (présence, avis de rafraîchissement) et un par zone lisible (contenu).
// Un événement d'objet n'est émis que dans le salon de sa zone : un socket n'y entre que s'il a le droit de lire
// cette zone, donc aucun contenu ne part vers quelqu'un qui n'y a pas droit (CDC §12).
const boardRoom = (boardId) => `wb:${boardId}`
const zoneRoom = (boardId, zoneId) => `wb:${boardId}:z:${zoneId}`
const isZoneRoomOf = (boardId, room) => room.startsWith(`wb:${boardId}:z:`)

const MAX_CURSOR_PER_SECOND = 30
const MAX_SHARED_PER_SECOND = 20
const MAX_COORDINATE = 1e7
// Sélection et activité partagées : au plus 50 objets, identifiants courts (UUID)
const MAX_SHARED_OBJECTS = 50
const MAX_OBJECT_ID_LENGTH = 64
// Ce qu'un participant est en train de faire : tracer, déplacer des objets, gommer
const ACTIVITY_KINDS = ['draw', 'move', 'erase']

const isCoordinate = (value) => Number.isFinite(value) && Math.abs(value) <= MAX_COORDINATE

/**
 * @param {number} perSecond
 * @returns {() => boolean} true tant que la limite de la seconde en cours n'est pas atteinte
 */
const makeLimiter = (perSecond) => {
  let window = { start: 0, count: 0 }
  return () => {
    const now = Date.now()
    if (now - window.start >= 1000) window = { start: now, count: 0 }
    window.count += 1
    return window.count <= perSecond
  }
}

/**
 * @param {*} value
 * @returns {string[]} identifiants d'objets valides, sans doublon, bornés
 */
const cleanObjectIds = (value) => {
  if (!Array.isArray(value)) return []
  const ids = value.filter((id) => typeof id === 'string' && id.length > 0 && id.length <= MAX_OBJECT_ID_LENGTH)
  return [...new Set(ids)].slice(0, MAX_SHARED_OBJECTS)
}

/**
 * Temps réel du tableau (Socket.IO). Le serveur reste autoritatif : les écritures passent uniquement par le
 * service d'objets (REST), qui publie ici ce qu'il a réellement appliqué. Rien n'est écrit depuis le socket.
 */
class WhiteboardRealtimeService {
  constructor() {
    this.io = null
  }

  /**
   * Attache Socket.IO au serveur HTTP.
   *
   * @param {import('http').Server} httpServer
   * @param {{corsOrigins?: string[], adapter?: Function}} [options] - `adapter` : adaptateur Socket.IO (Redis)
   *   pour que plusieurs instances de l'API partagent leurs salons
   * @returns {import('socket.io').Server}
   */
  attach(httpServer, { corsOrigins = [], adapter } = {}) {
    // CHOIX: transport WebSocket seul, sans repli sur le long-polling
    // RAISON: le long-polling exige l'affinité de session dès qu'il y a plusieurs instances de l'API ; tous les
    // navigateurs et la WebView Android prennent en charge WebSocket, et le front se reconnecte tout seul
    this.io = new Server(httpServer, {
      // CHOIX: sous /api, comme les routes REST
      // RAISON: Traefik (dev) et les ingress ne routent vers l'API que le préfixe /api
      path: process.env.SOCKETIO_PATH || '/api/socket.io',
      transports: ['websocket'],
      cors: { origin: corsOrigins, credentials: true },
      maxHttpBufferSize: 16 * 1024,
      // CHOIX: ping toutes les 20 s
      // RAISON: l'ingress NGINX coupe une connexion muette après proxy-read-timeout (60 s) ; le ping la maintient
      // active sans toucher au délai des routes REST
      pingInterval: 20000,
      pingTimeout: 20000,
      ...(adapter ? { adapter } : {})
    })
    this.io.use((socket, next) => this._authenticate(socket, next))
    this.io.on('connection', (socket) => this._onConnection(socket))
    return this.io
  }

  async close() {
    if (!this.io) return
    await this.io.close()
    this.io = null
  }

  /**
   * @param {import('socket.io').Socket} socket
   * @param {Function} next
   * @private
   */
  async _authenticate(socket, next) {
    try {
      const token = socket.handshake.auth?.token
      if (typeof token !== 'string' || !token) return next(new Error('Authentification requise.'))
      const decoded = jwt.verify(token, process.env.AUTH_JWT_SECRET)
      if (await tokenBlacklist.isTokenRevoked(decoded.id, decoded.iat)) return next(new Error('Session révoquée.'))
      socket.data.userId = decoded.id
      socket.data.tokenExp = decoded.exp
      next()
    } catch {
      next(new Error('Token invalide ou expiré.'))
    }
  }

  /**
   * @param {import('socket.io').Socket} socket
   * @private
   */
  _onConnection(socket) {
    // Une connexion ne survit pas à son jeton : le client en présente un nouveau en se reconnectant.
    let expiryTimer = null
    if (socket.data.tokenExp) {
      const delay = Math.min(socket.data.tokenExp * 1000 - Date.now(), 2 ** 31 - 1)
      expiryTimer = setTimeout(() => socket.disconnect(true), Math.max(delay, 0))
      expiryTimer.unref?.()
    }

    const allowCursor = makeLimiter(MAX_CURSOR_PER_SECOND)
    const allowSelection = makeLimiter(MAX_SHARED_PER_SECOND)
    const allowActivity = makeLimiter(MAX_SHARED_PER_SECOND)
    // Les sélections se résolvent en base (zone de chaque objet) : traitées l'une après l'autre pour que la
    // dernière envoyée soit bien la dernière diffusée
    let selectionChain = Promise.resolve()
    const inBoard = () => Boolean(socket.data.boardId) && socket.rooms.has(boardRoom(socket.data.boardId))

    socket.on('board:join', (payload, ack) => this._join(socket, payload, ack))
    socket.on('board:leave', (_payload, ack) => {
      this._leave(socket).then(() => typeof ack === 'function' && ack({ ok: true }))
    })

    socket.on('presence:update', (payload) => {
      const boardId = socket.data.boardId
      // Le socket doit encore être dans le salon : un accès révoqué (salon quitté à distance) coupe aussi la présence
      if (!boardId || !socket.rooms.has(boardRoom(boardId)) || !payload || !isCoordinate(payload.x) || !isCoordinate(payload.y)) return
      if (!allowCursor()) return
      // volatile : un curseur périmé n'a aucun intérêt, on ne le met pas en file si le client est lent
      socket.volatile.to(boardRoom(boardId)).emit('presence:update', {
        userId: socket.data.userId,
        x: payload.x,
        y: payload.y
      })
    })

    // Objets que le participant a sélectionnés (liste d'identifiants), vus des seuls lecteurs de leur zone
    socket.on('presence:selection', (payload) => {
      if (!inBoard() || !allowSelection()) return
      selectionChain = selectionChain
        .then(() => this._shareSelection(socket, payload))
        .catch((error) => logger.error(`[Whiteboard realtime] sélection : ${error?.message || error}`))
    })

    // Ce que le participant fait en ce moment (tracer, déplacer, gommer), vu des seuls lecteurs de la zone
    socket.on('presence:activity', (payload) => {
      if (!inBoard() || !allowActivity()) return
      this._shareActivity(socket, payload)
    })

    socket.on('disconnect', () => {
      if (expiryTimer) clearTimeout(expiryTimer)
      const boardId = socket.data.boardId
      if (!boardId) return
      this._clearShared(boardId, socket.data.userId, socket.data.sharedZones)
      this._broadcastPresence(boardId).catch(() => {})
    })
  }

  /**
   * Entre dans un tableau : droits recalculés, salons des zones lisibles, présence diffusée.
   *
   * @param {import('socket.io').Socket} socket
   * @param {{boardId: number}} payload
   * @param {Function} ack - `{ok: true, participants}` ou `{ok: false, code}`
   * @private
   */
  async _join(socket, payload, ack) {
    const reply = typeof ack === 'function' ? ack : () => {}
    const boardId = Number(payload?.boardId)
    if (!Number.isInteger(boardId) || boardId <= 0) return reply({ ok: false, code: 'invalid' })
    try {
      const context = await policy.buildContext(boardId, socket.data.userId)
      if (socket.data.boardId && socket.data.boardId !== boardId) await this._leave(socket)
      const user = await this._displayName(socket.data.userId)
      socket.data.boardId = boardId
      socket.data.name = user
      await socket.join(boardRoom(boardId))
      await this._syncZoneRooms(socket, boardId, context)
      const participants = await this._broadcastPresence(boardId)
      reply({ ok: true, participants })
    } catch (error) {
      if (error instanceof WhiteboardError) return reply({ ok: false, code: error.code })
      logger.error(`[Whiteboard realtime] join : ${error?.message || error}`)
      reply({ ok: false, code: 'error' })
    }
  }

  /**
   * @param {import('socket.io').Socket|import('socket.io').RemoteSocket} socket
   * @private
   */
  async _leave(socket) {
    const boardId = socket.data.boardId
    if (!boardId) return
    this._clearShared(boardId, socket.data.userId, socket.data.sharedZones)
    socket.data.sharedZones = { selection: [], activity: [] }
    const rooms = [...socket.rooms].filter((room) => room === boardRoom(boardId) || isZoneRoomOf(boardId, room))
    await Promise.all(rooms.map((room) => socket.leave(room)))
    socket.data.boardId = null
    await this._broadcastPresence(boardId)
  }

  /**
   * Aligne les salons de zones d'un socket sur les zones que son utilisateur peut lire.
   *
   * @param {import('socket.io').Socket|import('socket.io').RemoteSocket} socket
   * @param {number} boardId
   * @param {import('./WhiteboardPolicy.service').BoardContext} context
   * @private
   */
  async _syncZoneRooms(socket, boardId, context) {
    const wanted = new Set(
      [...context.zonesById.keys()].filter((id) => context.can(id, 'read')).map((id) => zoneRoom(boardId, id))
    )
    const current = [...socket.rooms].filter((room) => isZoneRoomOf(boardId, room))
    const left = current.filter((room) => !wanted.has(room))
    // Une zone qui n'est plus lisible : ses lecteurs ne doivent plus voir ce participant y sélectionner ou y agir
    const prefix = zoneRoom(boardId, '')
    const leftZones = left.map((room) => room.slice(prefix.length))
    this._clearShared(boardId, socket.data.userId, { selection: leftZones, activity: leftZones })
    await Promise.all([
      ...left.map((room) => socket.leave(room)),
      ...[...wanted].filter((room) => !current.includes(room)).map((room) => socket.join(room))
    ])
  }

  /**
   * @param {number} userId
   * @returns {Promise<string>} nom à afficher près du curseur
   * @private
   */
  async _displayName(userId) {
    const user = await User.findByPk(userId, { attributes: ['name'] })
    return user?.name || 'Participant'
  }

  /**
   * Diffuse la liste des participants d'un tableau (un seul par utilisateur, même avec plusieurs onglets).
   *
   * @param {number} boardId
   * @returns {Promise<{userId: number, name: string}[]>}
   * @private
   */
  async _broadcastPresence(boardId) {
    if (!this.io) return []
    const sockets = await this.io.in(boardRoom(boardId)).fetchSockets()
    const byUser = new Map()
    for (const remote of sockets) {
      if (!byUser.has(remote.data.userId)) byUser.set(remote.data.userId, { userId: remote.data.userId, name: remote.data.name })
    }
    const participants = [...byUser.values()]
    this.io.in(boardRoom(boardId)).emit('presence:state', { participants })
    return participants
  }

  /**
   * Diffuse la sélection d'un participant, zone par zone : un objet n'est annoncé qu'aux lecteurs de sa zone, et
   * seulement si l'émetteur lui-même peut la lire (les identifiants d'une zone interdite sont ignorés). Une zone
   * où il avait une sélection et n'en a plus reçoit une sélection vide.
   *
   * @param {import('socket.io').Socket} socket
   * @param {{objectIds?: string[]}} payload
   * @private
   */
  async _shareSelection(socket, payload) {
    const { boardId, userId } = socket.data
    const ids = cleanObjectIds(payload?.objectIds)
    const rows = ids.length
      ? await WhiteboardObject.findAll({ where: { id: { [Op.in]: ids }, whiteboardId: boardId }, attributes: ['id', 'zoneId'] })
      : []
    const byZone = new Map()
    for (const row of rows) {
      if (!socket.rooms.has(zoneRoom(boardId, row.zoneId))) continue
      byZone.set(row.zoneId, [...(byZone.get(row.zoneId) ?? []), row.id])
    }
    const shared = socket.data.sharedZones ?? { selection: [], activity: [] }
    for (const zoneId of new Set([...shared.selection, ...byZone.keys()])) {
      socket.to(zoneRoom(boardId, zoneId)).emit('selection:update', { boardId, userId, zoneId, objectIds: byZone.get(zoneId) ?? [] })
    }
    socket.data.sharedZones = { ...shared, selection: [...byZone.keys()] }
  }

  /**
   * Diffuse l'activité en cours d'un participant (`kind` nul : il a terminé) aux lecteurs de la zone concernée.
   * Purement informatif : rien n'est verrouillé, les conflits restent réglés par les versions d'objets.
   *
   * @param {import('socket.io').Socket} socket
   * @param {{kind: ('draw'|'move'|'erase')|null, zoneId?: string, objectIds?: string[]}} payload
   * @private
   */
  _shareActivity(socket, payload) {
    const { boardId, userId } = socket.data
    const kind = payload?.kind ?? null
    if (kind !== null && !ACTIVITY_KINDS.includes(kind)) return
    const shared = socket.data.sharedZones ?? { selection: [], activity: [] }
    const stop = (zoneId) =>
      socket.to(zoneRoom(boardId, zoneId)).emit('activity:update', { boardId, userId, zoneId, kind: null, objectIds: [] })

    if (kind === null) {
      shared.activity.forEach(stop)
      socket.data.sharedZones = { ...shared, activity: [] }
      return
    }
    const zoneId = payload?.zoneId
    if (typeof zoneId !== 'string' || !socket.rooms.has(zoneRoom(boardId, zoneId))) return
    shared.activity.filter((previous) => previous !== zoneId).forEach(stop)
    socket.to(zoneRoom(boardId, zoneId)).emit('activity:update', {
      boardId,
      userId,
      zoneId,
      kind,
      objectIds: cleanObjectIds(payload.objectIds)
    })
    socket.data.sharedZones = { ...shared, activity: [zoneId] }
  }

  /**
   * Retire d'un coup la sélection et l'activité d'un participant chez les autres (départ, accès retiré).
   * Émet depuis le serveur, donc sans dépendre de l'appartenance du socket aux salons.
   *
   * @param {number} boardId
   * @param {number} userId
   * @param {{selection?: string[], activity?: string[]}} [zones] - zones où il avait publié
   * @private
   */
  _clearShared(boardId, userId, zones = {}) {
    if (!this.io) return
    for (const zoneId of zones.selection ?? []) {
      this.io.to(zoneRoom(boardId, zoneId)).emit('selection:update', { boardId, userId, zoneId, objectIds: [] })
    }
    for (const zoneId of zones.activity ?? []) {
      this.io.to(zoneRoom(boardId, zoneId)).emit('activity:update', { boardId, userId, zoneId, kind: null, objectIds: [] })
    }
  }

  /**
   * Publie ce qu'un lot d'opérations a réellement appliqué, vers les seuls salons des zones concernées.
   * Sans effet (et sans erreur) quand le temps réel n'est pas démarré : l'API REST ne dépend jamais de lui.
   *
   * @param {number} boardId
   * @param {{created?: Object[], updated?: Object[], deleted?: {objectId: string, zoneId: string}[]}} changes
   */
  publishObjectChanges(boardId, { created = [], updated = [], deleted = [] }) {
    if (!this.io) return
    try {
      const perZone = new Map()
      const bucket = (zoneId) => {
        if (!perZone.has(zoneId)) perZone.set(zoneId, { created: [], updated: [], deleted: [] })
        return perZone.get(zoneId)
      }
      created.forEach((object) => bucket(object.zoneId).created.push(object))
      updated.forEach((object) => bucket(object.zoneId).updated.push(object))
      deleted.forEach((entry) => bucket(entry.zoneId).deleted.push(entry.objectId))
      for (const [zoneId, payload] of perZone) {
        this.io.to(zoneRoom(boardId, zoneId)).emit('objects:changed', { boardId, ...payload })
      }
    } catch (error) {
      logger.error(`[Whiteboard realtime] publication : ${error?.message || error}`)
    }
  }

  /**
   * Droits, zones ou état du tableau modifiés : recalcule les salons de chaque participant (un droit retiré
   * coupe le flux tout de suite) puis demande aux clients de recharger. Sans effet si le temps réel est éteint.
   *
   * @param {number} boardId
   * @param {string} reason - `permissions`, `zones`, `board`, …
   * @returns {Promise<void>}
   */
  async refreshBoard(boardId, reason) {
    if (!this.io) return
    try {
      const sockets = await this.io.in(boardRoom(boardId)).fetchSockets()
      const contexts = new Map()
      for (const remote of sockets) {
        const userId = remote.data.userId
        try {
          if (!contexts.has(userId)) contexts.set(userId, await policy.buildContext(boardId, userId))
          await this._syncZoneRooms(remote, boardId, contexts.get(userId))
        } catch (error) {
          if (!(error instanceof WhiteboardError)) throw error
          // Plus aucun accès (tableau masqué, élève retiré) : on le sort du tableau
          await this._leave(remote)
          remote.emit('board:closed', { boardId, reason: 'forbidden' })
        }
      }
      this.io.in(boardRoom(boardId)).emit('board:refresh', { boardId, reason })
    } catch (error) {
      logger.error(`[Whiteboard realtime] rafraîchissement : ${error?.message || error}`)
    }
  }

  /**
   * Tableau supprimé : tout le monde est sorti.
   *
   * @param {number} boardId
   * @returns {Promise<void>}
   */
  async closeBoard(boardId) {
    if (!this.io) return
    try {
      this.io.in(boardRoom(boardId)).emit('board:closed', { boardId, reason: 'deleted' })
      const sockets = await this.io.in(boardRoom(boardId)).fetchSockets()
      await Promise.all(sockets.map((remote) => this._leave(remote)))
    } catch (error) {
      logger.error(`[Whiteboard realtime] fermeture : ${error?.message || error}`)
    }
  }
}

module.exports = new WhiteboardRealtimeService()
