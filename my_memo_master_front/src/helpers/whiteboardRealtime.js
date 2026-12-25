// Connexion temps réel d'un tableau (Socket.IO, WebSocket seul). Le module ne sait rien de l'état du tableau :
// il connecte, authentifie (jeton renouvelé au besoin), rejoint le tableau à chaque (re)connexion et relaie les
// événements au composable `useWhiteboardBoard`, qui garde la logique d'affichage.

import { io } from 'socket.io-client'
import { VITE_API_URL } from '@/config'
import { useAuthStore } from '@/stores/auth'
import { refreshAccessToken } from '@/helpers/api'

const CURSOR_INTERVAL_MS = 50
const AUTH_ERROR = /token|authentification|session/i

/**
 * Adresse du serveur temps réel, déduite de l'URL de l'API : même origine, chemin `<préfixe>/socket.io`
 * (`https://hôte/api/v1` → `/api/socket.io`, comme les routes REST routées par `/api`).
 *
 * @param {string} apiUrl
 * @param {string} [base] - origine de repli pour une URL relative
 * @returns {{origin: string, path: string}}
 */
export function realtimeEndpoint(apiUrl, base = (typeof window !== 'undefined' && window.location?.origin) || 'http://localhost') {
  const url = new URL(apiUrl, base)
  const prefix = url.pathname.replace(/\/v\d+\/?$/, '').replace(/\/$/, '')
  return { origin: url.origin, path: `${prefix}/socket.io` }
}

/**
 * @typedef {Object} RealtimeHandlers
 * @property {(status: 'online'|'offline') => void} onStatus - appelé AVANT la demande d'entrée dans le tableau
 * @property {(participants: {userId: number, name: string}[]) => void} onJoined - tableau rejoint (à chaque connexion)
 * @property {(message: {created: Object[], updated: Object[], deleted: string[]}) => void} onObjects
 * @property {(reason: string) => void} onRefresh - droits, zones ou état du tableau modifiés
 * @property {(reason: string) => void} onClosed - accès retiré ou tableau supprimé
 * @property {(participants: {userId: number, name: string}[]) => void} onPresence
 * @property {(cursor: {userId: number, x: number, y: number}) => void} onCursor
 * @property {(selection: {userId: number, zoneId: string, objectIds: string[]}) => void} onSelection - sélection d'un
 *   autre participant dans une zone (liste vide : plus de sélection)
 * @property {(activity: {userId: number, zoneId: string, kind: ('draw'|'move'|'erase')|null, objectIds: string[]}) => void} onActivity
 *   - ce qu'un autre participant fait dans une zone (`kind` nul : terminé)
 */

/**
 * @param {number} boardId
 * @param {RealtimeHandlers} handlers
 * @returns {{sendCursor: (x: number, y: number) => void, sendSelection: (objectIds: string[]) => void,
 *   sendActivity: (activity: {kind: string|null, zoneId?: string, objectIds?: string[]}) => void, close: () => void}}
 */
export function connectWhiteboardRealtime(boardId, handlers) {
  const authStore = useAuthStore()
  const { origin, path } = realtimeEndpoint(VITE_API_URL)
  let stopped = false
  let lastCursor = 0

  const socket = io(origin, {
    path,
    transports: ['websocket'],
    // Fonction : relue à chaque tentative, donc avec le jeton renouvelé
    auth: (done) => done({ token: authStore.token }),
    reconnectionDelayMax: 10000,
  })

  const join = () => {
    socket.emit('board:join', { boardId }, (reply) => {
      if (stopped) return
      if (reply?.ok) {
        handlers.onJoined(reply.participants ?? [])
        return
      }
      // Tableau introuvable ou plus accessible : inutile de réessayer
      if (reply?.code === 'not_found') {
        handlers.onClosed('forbidden')
        close()
      }
    })
  }

  socket.on('connect', () => {
    handlers.onStatus('online')
    join()
  })
  socket.on('disconnect', () => handlers.onStatus('offline'))
  socket.on('connect_error', async (error) => {
    handlers.onStatus('offline')
    // Un refus d'authentification n'est pas rejoué par Socket.IO : jeton renouvelé, puis nouvel essai
    if (AUTH_ERROR.test(error?.message ?? '') && (await refreshAccessToken()) === true && !stopped) socket.connect()
  })
  socket.on('objects:changed', (message) => handlers.onObjects(message))
  socket.on('board:refresh', (message) => handlers.onRefresh(message?.reason))
  socket.on('board:closed', (message) => {
    handlers.onClosed(message?.reason)
    close()
  })
  socket.on('presence:state', (message) => handlers.onPresence(message?.participants ?? []))
  socket.on('presence:update', (message) => handlers.onCursor(message))
  socket.on('selection:update', (message) => handlers.onSelection(message))
  socket.on('activity:update', (message) => handlers.onActivity(message))

  const sendCursor = (x, y) => {
    const now = Date.now()
    if (!socket.connected || now - lastCursor < CURSOR_INTERVAL_MS) return
    lastCursor = now
    // volatile : un curseur périmé ne vaut pas la peine d'être renvoyé après une coupure
    socket.volatile.emit('presence:update', { x, y })
  }

  const sendSelection = (objectIds) => {
    if (socket.connected) socket.emit('presence:selection', { objectIds })
  }

  const sendActivity = (activity) => {
    if (socket.connected) socket.emit('presence:activity', activity)
  }

  function close() {
    stopped = true
    socket.removeAllListeners()
    socket.disconnect()
  }

  return { sendCursor, sendSelection, sendActivity, close }
}
