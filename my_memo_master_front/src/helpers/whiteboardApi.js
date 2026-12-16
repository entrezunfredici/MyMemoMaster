// Points d'accès API du whiteboard (tableaux, zones, droits, objets) : une seule source pour les routes.
// Les fonctions renvoient la réponse brute de `api` (`{ data, status }`, ou `undefined` en cas d'erreur
// réseau / 204) ; les appelants décident quoi afficher.

import { api } from '@/helpers/api'

const whiteboardApi = {
  // ── Tableaux ──
  // Sans classGroupId : tableaux personnels et partagés ; avec : tableaux du groupe classe
  list: ({ archived = false, search = '', classGroupId = null } = {}) => {
    const params = new URLSearchParams()
    if (classGroupId) params.set('classGroupId', String(classGroupId))
    if (archived) params.set('archived', 'true')
    if (search) params.set('search', search)
    const query = params.toString()
    return api.get(`whiteboards${query ? `?${query}` : ''}`)
  },
  get: (boardId) => api.get(`whiteboards/${boardId}`),
  create: (body) => api.post('whiteboards', body),
  update: (boardId, body) => api.patch(`whiteboards/${boardId}`, body),
  // Tableau de groupe classe : visible ou masqué pour les élèves (enseignants du groupe)
  setVisible: (boardId, visible) => api.patch(`whiteboards/${boardId}`, { visible }),
  archive: (boardId) => api.post(`whiteboards/${boardId}/archive`),
  restore: (boardId) => api.post(`whiteboards/${boardId}/restore`),
  duplicate: (boardId) => api.post(`whiteboards/${boardId}/duplicate`),
  remove: (boardId) => api.del(`whiteboards/${boardId}`),

  // ── Zones ──
  listZones: (boardId) => api.get(`whiteboards/${boardId}/zones`),
  createZone: (boardId, body) => api.post(`whiteboards/${boardId}/zones`, body),
  updateZone: (boardId, zoneId, body) => api.patch(`whiteboards/${boardId}/zones/${zoneId}`, body),
  removeZone: (boardId, zoneId) => api.del(`whiteboards/${boardId}/zones/${zoneId}`),

  // ── Droits d'une zone (enseignant propriétaire) ──
  listPermissions: (boardId, zoneId) => api.get(`whiteboards/${boardId}/zones/${zoneId}/permissions`),
  grantPermission: (boardId, zoneId, body) => api.put(`whiteboards/${boardId}/zones/${zoneId}/permissions`, body),
  revokePermission: (boardId, zoneId, permissionId) =>
    api.del(`whiteboards/${boardId}/zones/${zoneId}/permissions/${permissionId}`),

  // ── Objets ──
  listObjects: (boardId, { zoneId } = {}) =>
    api.get(`whiteboards/${boardId}/objects${zoneId ? `?zoneId=${zoneId}` : ''}`),
  sendOperations: (boardId, operations) => api.post(`whiteboards/${boardId}/operations`, { operations }),
}

export { whiteboardApi }
