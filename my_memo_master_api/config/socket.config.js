const Redis = require('ioredis')
const { createAdapter } = require('@socket.io/redis-adapter')
const redisConfig = require('./redis.config')
const logger = require('../helpers/logger')

// Mêmes origines que le CORS de l'API REST (app.js)
const corsOrigins = (process.env.CORS_ORIGIN || process.env.VITE_FRONT_URL || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

/**
 * Adaptateur Redis de Socket.IO : les salons et les diffusions sont partagés entre toutes les instances de
 * l'API (replicas Kubernetes). Désactivable avec SOCKETIO_REDIS_ADAPTER=false (instance unique, sans Redis).
 *
 * @returns {Function|undefined} adaptateur à passer à Socket.IO, ou undefined s'il est désactivé
 */
function createRedisAdapter() {
  if (process.env.SOCKETIO_REDIS_ADAPTER === 'false') {
    logger.info('[Socket.IO] Adaptateur Redis désactivé (SOCKETIO_REDIS_ADAPTER=false) : une seule instance de l\'API.')
    return undefined
  }
  const pub = new Redis(redisConfig)
  const sub = pub.duplicate()
  for (const client of [pub, sub]) {
    client.on('error', (error) => logger.warn(`[Socket.IO] Erreur Redis : ${error?.message || error}`))
  }
  return createAdapter(pub, sub)
}

module.exports = { corsOrigins, createRedisAdapter }
