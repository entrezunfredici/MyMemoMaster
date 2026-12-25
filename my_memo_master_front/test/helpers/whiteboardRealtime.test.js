import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EventEmitter } from 'events'

const socket = vi.hoisted(() => ({ current: null }))
const refreshAccessToken = vi.hoisted(() => vi.fn())

vi.mock('socket.io-client', () => ({
  io: vi.fn((origin, options) => {
    const emitter = new EventEmitter()
    emitter.options = options
    emitter.origin = origin
    emitter.connected = true
    emitter.emit = vi.fn(emitter.emit.bind(emitter))
    emitter.volatile = { emit: vi.fn() }
    emitter.connect = vi.fn()
    emitter.disconnect = vi.fn()
    emitter.removeAllListeners = vi.fn(emitter.removeAllListeners.bind(emitter))
    socket.current = emitter
    return emitter
  }),
}))
vi.mock('@/config', () => ({ VITE_API_URL: 'https://api.exemple.fr/api/v1' }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ token: 'jeton-1' }) }))
vi.mock('@/helpers/api', () => ({ refreshAccessToken }))

import { connectWhiteboardRealtime, realtimeEndpoint } from '@/helpers/whiteboardRealtime'

const makeHandlers = () => ({
  onStatus: vi.fn(),
  onJoined: vi.fn(),
  onObjects: vi.fn(),
  onRefresh: vi.fn(),
  onClosed: vi.fn(),
  onPresence: vi.fn(),
  onCursor: vi.fn(),
  onSelection: vi.fn(),
  onActivity: vi.fn(),
})

describe('realtimeEndpoint', () => {
  it('même origine que l\'API, chemin sous le préfixe /api', () => {
    expect(realtimeEndpoint('https://api.exemple.fr/api/v1')).toEqual({ origin: 'https://api.exemple.fr', path: '/api/socket.io' })
    expect(realtimeEndpoint('http://localhost/api/v1/')).toEqual({ origin: 'http://localhost', path: '/api/socket.io' })
    expect(realtimeEndpoint('/api/v1', 'https://app.exemple.fr')).toEqual({ origin: 'https://app.exemple.fr', path: '/api/socket.io' })
    expect(realtimeEndpoint('https://hote.fr/v1')).toEqual({ origin: 'https://hote.fr', path: '/socket.io' })
  })
})

describe('connectWhiteboardRealtime', () => {
  beforeEach(() => vi.clearAllMocks())

  it('utilise WebSocket seul et présente le jeton courant à chaque tentative', () => {
    connectWhiteboardRealtime(5, makeHandlers())
    const { options } = socket.current
    const done = vi.fn()
    options.auth(done)

    expect(options.transports).toEqual(['websocket'])
    expect(options.path).toBe('/api/socket.io')
    expect(done).toHaveBeenCalledWith({ token: 'jeton-1' })
  })

  it('à la connexion : statut puis entrée dans le tableau ; la réponse est transmise', () => {
    const handlers = makeHandlers()
    connectWhiteboardRealtime(5, handlers)

    socket.current.emit('connect')
    expect(handlers.onStatus).toHaveBeenCalledWith('online')
    const joinCall = socket.current.emit.mock.calls.find(([event]) => event === 'board:join')
    expect(joinCall[1]).toEqual({ boardId: 5 })
    joinCall[2]({ ok: true, participants: [{ userId: 1, name: 'A' }] })

    expect(handlers.onJoined).toHaveBeenCalledWith([{ userId: 1, name: 'A' }])
  })

  it('tableau introuvable à l\'entrée : prévient et ne réessaie pas', () => {
    const handlers = makeHandlers()
    connectWhiteboardRealtime(5, handlers)
    socket.current.emit('connect')
    const joinCall = socket.current.emit.mock.calls.find(([event]) => event === 'board:join')

    joinCall[2]({ ok: false, code: 'not_found' })

    expect(handlers.onClosed).toHaveBeenCalledWith('forbidden')
    expect(socket.current.disconnect).toHaveBeenCalled()
  })

  it('jeton refusé : le jeton est renouvelé puis la connexion retentée ; autre erreur : pas de renouvellement', async () => {
    refreshAccessToken.mockResolvedValue(true)
    connectWhiteboardRealtime(5, makeHandlers())

    socket.current.emit('connect_error', new Error('Token invalide ou expiré.'))
    await vi.waitFor(() => expect(socket.current.connect).toHaveBeenCalledTimes(1))

    socket.current.emit('connect_error', new Error('xhr poll error'))
    await Promise.resolve()
    expect(refreshAccessToken).toHaveBeenCalledTimes(1)
  })

  it('jeton non renouvelable : pas de nouvel essai', async () => {
    refreshAccessToken.mockResolvedValue(false)
    connectWhiteboardRealtime(5, makeHandlers())

    socket.current.emit('connect_error', new Error('Session révoquée.'))
    await vi.waitFor(() => expect(refreshAccessToken).toHaveBeenCalled())

    expect(socket.current.connect).not.toHaveBeenCalled()
  })

  it('relaie objets, rafraîchissement, présence, curseurs et fermeture', () => {
    const handlers = makeHandlers()
    connectWhiteboardRealtime(5, handlers)

    socket.current.emit('objects:changed', { created: [], updated: [], deleted: ['a'] })
    socket.current.emit('board:refresh', { reason: 'permissions' })
    socket.current.emit('presence:state', { participants: [{ userId: 2, name: 'B' }] })
    socket.current.emit('presence:update', { userId: 2, x: 1, y: 2 })
    socket.current.emit('board:closed', { reason: 'deleted' })

    expect(handlers.onObjects).toHaveBeenCalledWith({ created: [], updated: [], deleted: ['a'] })
    expect(handlers.onRefresh).toHaveBeenCalledWith('permissions')
    expect(handlers.onPresence).toHaveBeenCalledWith([{ userId: 2, name: 'B' }])
    expect(handlers.onCursor).toHaveBeenCalledWith({ userId: 2, x: 1, y: 2 })
    expect(handlers.onClosed).toHaveBeenCalledWith('deleted')
    expect(socket.current.disconnect).toHaveBeenCalled()
  })

  it('relaie la sélection et l\'activité des autres, et envoie les nôtres seulement une fois connecté', () => {
    const handlers = makeHandlers()
    const { sendSelection, sendActivity } = connectWhiteboardRealtime(5, handlers)

    socket.current.emit('selection:update', { userId: 2, zoneId: 'z', objectIds: ['a'] })
    socket.current.emit('activity:update', { userId: 2, zoneId: 'z', kind: 'draw', objectIds: [] })
    expect(handlers.onSelection).toHaveBeenCalledWith({ userId: 2, zoneId: 'z', objectIds: ['a'] })
    expect(handlers.onActivity).toHaveBeenCalledWith({ userId: 2, zoneId: 'z', kind: 'draw', objectIds: [] })

    sendSelection(['a'])
    sendActivity({ kind: 'move', zoneId: 'z', objectIds: ['a'] })
    socket.current.connected = false
    sendSelection(['b'])
    sendActivity({ kind: null })

    const sent = socket.current.emit.mock.calls.filter(([event]) => event.startsWith('presence:'))
    expect(sent).toEqual([
      ['presence:selection', { objectIds: ['a'] }],
      ['presence:activity', { kind: 'move', zoneId: 'z', objectIds: ['a'] }],
    ])
  })

  it('curseur : au plus un envoi toutes les 50 ms, en volatile, et rien hors connexion', () => {
    vi.useFakeTimers()
    const { sendCursor } = connectWhiteboardRealtime(5, makeHandlers())

    sendCursor(1, 1)
    sendCursor(2, 2)
    vi.advanceTimersByTime(60)
    sendCursor(3, 3)
    socket.current.connected = false
    vi.advanceTimersByTime(60)
    sendCursor(4, 4)
    vi.useRealTimers()

    expect(socket.current.volatile.emit.mock.calls).toEqual([
      ['presence:update', { x: 1, y: 1 }],
      ['presence:update', { x: 3, y: 3 }],
    ])
  })
})
