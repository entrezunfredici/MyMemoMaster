// Points d'accès API du parcours de révision adaptative (C-07.05) : une seule source pour les routes, plutôt que des
// chaînes dispersées dans les pages. Les fonctions renvoient la réponse brute de `api` (statut et données) :
// api.js ne lève pas d'exception pour un 4xx (400, 404, 409), chaque appelant lit le statut et le message.

import { api } from '@/helpers/api'

// La correction d'un exercice ou d'un bloc peut être longue au premier appel : même timeout étendu que
// leitnercards/response, pour les événements d'étape qui déclenchent la décision suivante.
const EVENT_TIMEOUT_MS = 30000

export const adaptiveRevisionApi = {
  start: (body) => api.post('adaptive-revisions', body),
  // Révision sans séance planifiée : le serveur choisit le système et crée la séance du jour.
  startNow: (body = {}) => api.post('adaptive-revisions/now', body),
  // Parcours actifs ou en pause de l'utilisateur : « Reprendre ma révision » sur les séances qui en ont déjà un.
  listOpen: () => api.get('adaptive-revisions/open'),
  get: (runId) => api.get(`adaptive-revisions/${runId}`),
  summary: (runId) => api.get(`adaptive-revisions/${runId}/summary`),
  sendStepEvent: (runId, stepId, body) =>
    api.post(`adaptive-revisions/${runId}/steps/${stepId}/events`, body, { timeout: EVENT_TIMEOUT_MS }),
  // Signe de vie d'un écran de parcours ouvert : repousse la pause automatique pour inactivité (sans changer la version).
  heartbeat: (runId) => api.post(`adaptive-revisions/${runId}/heartbeat`, {}),
  pause: (runId, body = {}) => api.post(`adaptive-revisions/${runId}/pause`, body),
  resume: (runId, body = {}) => api.post(`adaptive-revisions/${runId}/resume`, body),
  finish: (runId, body = {}) => api.post(`adaptive-revisions/${runId}/finish`, body),
  abandon: (runId, body = {}) => api.post(`adaptive-revisions/${runId}/abandon`, body),
}
