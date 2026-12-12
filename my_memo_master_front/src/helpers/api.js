import axios from 'axios'
import {
  VITE_API_URL,
  VITE_API_SECURITY_MODE,
  VITE_API_KEY_HEADER,
  VITE_API_KEY_VALUE,
  VITE_API_BEARER_HEADER,
  VITE_API_BEARER_TOKEN,
  VITE_API_GOOGLE_TOKEN_URL,
  VITE_API_GOOGLE_AUDIENCE,
  VITE_API_GOOGLE_AUTH_HEADER,
} from '@/config';
import { useAuthStore } from '@/stores/auth'
import { notif } from '@/helpers/notif'
import { announcePractice, isPracticeEndpoint } from '@/helpers/practiceEvents'
import { isCookieAuth } from '@/helpers/authMode'

const SECURITY_MODES = {
  PUBLIC: 'public',
  API_KEY: 'api-key',
  STATIC_BEARER: 'static-bearer',
  GOOGLE_IDENTITY: 'google-identity',
};

const NORMALISED_SECURITY_MODE = (VITE_API_SECURITY_MODE || '').toLowerCase();
const GOOGLE_TOKEN_REFRESH_MARGIN_MS = 60 * 1000; // refresh one minute before expiry

let cachedGoogleIdentityToken = null;
let cachedGoogleIdentityTokenExpiry = 0;

const hasAxiosHeaderInterface = (headers) =>
  headers && typeof headers.set === 'function' && typeof headers.get === 'function';

const setHeader = (headers, key, value) => {
  if (!headers || !key || !value) return;
  if (hasAxiosHeaderInterface(headers)) {
    headers.set(key, value);
  } else {
    headers[key] = value;
  }
};

const removeHeader = (headers, key) => {
  if (!headers || !key) return;
  if (hasAxiosHeaderInterface(headers) && typeof headers.delete === 'function') {
    headers.delete(key);
  } else if (Object.prototype.hasOwnProperty.call(headers, key)) {
    delete headers[key];
  }
};

const hasHeader = (headers, key) => {
  if (!headers || !key) return false;
  if (hasAxiosHeaderInterface(headers)) {
    return headers.has(key);
  }
  return Object.prototype.hasOwnProperty.call(headers, key);
};

const getHeader = (headers, key) => {
  if (!headers || !key) return undefined;
  if (hasAxiosHeaderInterface(headers)) {
    return headers.get(key);
  }
  return headers[key];
};

const computeExpiryTimestamp = (now, payload) => {
  const parseIsoDate = (value) => {
    if (!value || typeof value !== 'string') return null;
    const ts = Date.parse(value);
    return Number.isNaN(ts) ? null : ts;
  };

  const parseNumberSeconds = (value) => {
    if (value === undefined || value === null) return null;
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  };

  return (
    parseIsoDate(payload?.expiresAt) ??
    parseIsoDate(payload?.expirationTime) ??
    parseIsoDate(payload?.expiration) ??
    parseIsoDate(payload?.expiry) ??
    (() => {
      const seconds =
        parseNumberSeconds(payload?.expiresIn) ??
        parseNumberSeconds(payload?.expires_in) ??
        parseNumberSeconds(payload?.ttl);
      return seconds ? now + seconds * 1000 : null;
    })() ??
    now + 60 * 60 * 1000
  );
};

const extractTokenFromPayload = (payload) => {
  if (!payload || typeof payload !== 'object') return null;
  return (
    payload.token ||
    payload.idToken ||
    payload.accessToken ||
    payload.identityToken ||
    payload.bearer
  );
};

const ensureGoogleIdentityToken = async () => {
  const now = Date.now();
  if (
    cachedGoogleIdentityToken &&
    cachedGoogleIdentityTokenExpiry &&
    now + GOOGLE_TOKEN_REFRESH_MARGIN_MS < cachedGoogleIdentityTokenExpiry
  ) {
    return cachedGoogleIdentityToken;
  }

  if (!VITE_API_GOOGLE_TOKEN_URL) {
    throw new Error(
      'API security mode is "google-identity" but VITE_API_GOOGLE_TOKEN_URL is not defined.'
    );
  }

  if (typeof fetch !== 'function') {
    throw new Error('Fetch API is not available to retrieve the Google identity token.');
  }

  const bodyPayload = {};
  if (VITE_API_GOOGLE_AUDIENCE) bodyPayload.audience = VITE_API_GOOGLE_AUDIENCE;

  let response;
  try {
    response = await fetch(VITE_API_GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyPayload),
    });
  } catch (error) {
    console.error('Unable to reach the Google token endpoint:', error);
    throw new Error('Erreur lors de la récupération du token Google Cloud Run.');
  }

  if (!response.ok) {
    const details = await response.text();
    throw new Error(
      `Le service de token Google a renvoyé ${response.status} (${details || 'réponse vide'}).`
    );
  }

  let payload;
  try {
    payload = await response.json();
  } catch (error) {
    console.error('Invalid JSON received from Google token endpoint:', error);
    throw new Error('La réponse du service de token Google est invalide.');
  }

  const token = extractTokenFromPayload(payload);
  if (!token) {
    console.error('Token endpoint payload does not contain a usable token field:', payload);
    throw new Error("La réponse du service de token Google ne contient pas d'ID token.");
  }

  const expiresAt = computeExpiryTimestamp(now, payload);
  cachedGoogleIdentityToken = token;
  cachedGoogleIdentityTokenExpiry = expiresAt;

  return cachedGoogleIdentityToken;
};

const shouldAttachPrivateCredentials = () =>
  Boolean(NORMALISED_SECURITY_MODE && NORMALISED_SECURITY_MODE !== SECURITY_MODES.PUBLIC);

const attachPrivateCredentials = async (config) => {
  if (!shouldAttachPrivateCredentials()) return;

  if ([SECURITY_MODES.API_KEY, 'apikey', 'api_key'].includes(NORMALISED_SECURITY_MODE)) {
    if (!VITE_API_KEY_VALUE) {
      throw new Error('API security mode is "api-key" but VITE_API_KEY_VALUE is empty.');
    }
    setHeader(config.headers, VITE_API_KEY_HEADER, VITE_API_KEY_VALUE);
    return;
  }

  if (
    [SECURITY_MODES.STATIC_BEARER, 'bearer', 'static_bearer'].includes(NORMALISED_SECURITY_MODE)
  ) {
    if (!VITE_API_BEARER_TOKEN) {
      throw new Error('API security mode is "static-bearer" but VITE_API_BEARER_TOKEN is empty.');
    }
    setHeader(config.headers, VITE_API_BEARER_HEADER, `Bearer ${VITE_API_BEARER_TOKEN}`);
    return;
  }

  if (
    [
      SECURITY_MODES.GOOGLE_IDENTITY,
      'google',
      'cloud-run',
      'google_identity',
      'gcp',
    ].includes(NORMALISED_SECURITY_MODE)
  ) {
    const token = await ensureGoogleIdentityToken();
    setHeader(config.headers, VITE_API_GOOGLE_AUTH_HEADER, `Bearer ${token}`);
    return;
  }

  console.warn(`Unknown API security mode "${NORMALISED_SECURITY_MODE}". No private headers added.`);
};

// CHOIX: `withCredentials` + `X-Auth-Mode: cookie` seulement sur le web
// RAISON: le refresh token est dans un cookie httpOnly ; l'en-tête personnalisé force un preflight CORS
//         (garde CSRF côté API) et dit à l'API de ne pas renvoyer le refresh token dans le corps
const COOKIE_AUTH = isCookieAuth()

const axiosApi = axios.create({
  baseURL: VITE_API_URL,
  timeout: 10000,
  withCredentials: COOKIE_AUTH,
  headers: COOKIE_AUTH ? { 'X-Auth-Mode': 'cookie' } : {},
  validateStatus(status) {
    return status >= 200 && status < 500
  },
})

// Promesse partagée : les appels simultanés (démarrage, plusieurs 401 en rafale) attendent le même
// renouvellement, car le refresh token pivote à chaque usage et un second appel le ferait échouer.
let _refreshPromise = null

async function _doRefresh() {
  const authStore = useAuthStore()
  // Web : le cookie httpOnly part tout seul. Mobile : le refresh token est dans le store.
  if (!COOKIE_AUTH && !authStore.refreshToken) return false

  try {
    // CHOIX: `_retried: true` sur la requête de renouvellement elle-même
    // RAISON: un 401 de /refresh-token passerait sinon par l'intercepteur de réponse, qui rappellerait
    //         `refreshAccessToken` et attendrait la promesse partagée... dont il fait partie (blocage définitif)
    const resp = await axiosApi.post(
      'users/refresh-token',
      COOKIE_AUTH ? {} : { refreshToken: authStore.refreshToken },
      { _retried: true }
    )
    if (resp?.status === 200 && resp.data?.token) {
      authStore.token = resp.data.token
      if (!COOKIE_AUTH) authStore.refreshToken = resp.data.refreshToken ?? null
      return true
    }
    return false
  } catch {
    // API injoignable : on ne sait pas si la session est valide
    return null
  }
}

/**
 * Renouvelle le jeton d'accès (cookie httpOnly sur le web, refresh token du store sur mobile).
 *
 * @returns {Promise<boolean|null>} true si renouvelé, false si la session est refusée, null si l'API est injoignable
 */
export function refreshAccessToken() {
  if (!_refreshPromise) {
    _refreshPromise = _doRefresh().finally(() => {
      _refreshPromise = null
    })
  }
  return _refreshPromise
}

async function _tryRefreshToken() {
  // Pas de session ouverte (ex. mauvais mot de passe → 401) : rien à renouveler
  if (!useAuthStore().authenticated) return false
  return (await refreshAccessToken()) === true
}

axiosApi.interceptors.request.use(async (config) => {
  config.headers = config.headers || {};
  const headers = config.headers;

  if (config.data instanceof FormData) {
    removeHeader(headers, 'Content-Type');
  } else if (!hasHeader(headers, 'Content-Type')) {
    setHeader(headers, 'Content-Type', 'application/json');
  }

  await attachPrivateCredentials(config);

  const authStore = useAuthStore()

  if (authStore.authenticated) {
    const token = authStore.token || authStore.user.connectionToken || null
    if (token) {
      const existingAuthHeader = getHeader(headers, 'Authorization');
      if (!existingAuthHeader) {
        setHeader(headers, 'Authorization', `Bearer ${token}`);
      } else if (
        existingAuthHeader !== `Bearer ${token}` &&
        !hasHeader(headers, 'X-User-Authorization')
      ) {
        setHeader(headers, 'X-User-Authorization', `Bearer ${token}`);
      }
    }
  }

  config.headers = headers;

  return config;
});

axiosApi.interceptors.response.use(async (response) => {
  if (response.status === 401 && !response.config._retried) {
    const refreshed = await _tryRefreshToken()
    if (refreshed) {
      response.config._retried = true
      removeHeader(response.config.headers, 'Authorization')
      return axiosApi(response.config)
    }
  }
  return response
})

function handleSpecialStatus(status) {
  if (status === 401) {
    useAuthStore().logout()
    return true
  }
  return false
}

// CHOIX: normaliser data.message depuis data.errors[0].msg (forme express-validator,
// { errors: [...] }, posée par validate.middleware.js) plutôt que de faire porter ce
// correctif par chacun des ~160 appelants qui lisent resp.data.message.
// RAISON: validate.middleware.js ne renvoie jamais { message } sur un 400 de
// validation — seulement { errors: [...] } — donc tout appelant qui fait
// `resp.data.message || 'message générique'` retombait silencieusement sur son
// message générique, quelle que soit la vraie raison du rejet (bug trouvé sur la
// création de séance de révision, mais partagé par tous les formulaires du site).
function toResponse(response) {
  const data = response.data
  if (data && !data.message && Array.isArray(data.errors) && data.errors.length) {
    return { data: { ...data, message: data.errors[0].msg }, status: response.status }
  }
  return { data, status: response.status }
}

const NETWORK_ERROR_MESSAGE = 'Impossible de joindre le serveur. Vérifiez votre connexion.'
const NETWORK_ERROR_COOLDOWN_MS = 5000
const GATEWAY_ERROR_STATUSES = [502, 503, 504]
let lastNetworkErrorNotifAt = 0

// CHOIX: un seul toast « serveur injoignable » (délai anti-doublon) en plus du retour undefined
// RAISON: contrat conservé — ~36 appelants testent `!resp`, ~89 lisent `resp.status` ; renvoyer une
// réponse factice casserait les premiers (et une suppression hors-ligne passerait pour réussie dans
// MindmapsListView). Sans ce message, une API coupée n'affichait que des TypeError empilés.
/**
 * Journalise une erreur d'appel API et, s'il s'agit d'une coupure réseau, prévient l'utilisateur une seule fois.
 *
 * @param {Error} error - Erreur interceptée (Axios ou autre)
 * @param {string} [label] - Préfixe de log
 * @returns {void}
 */
function reportApiError(error, label = 'Error during API call using api.js:') {
  console.error(label, error?.stack)
  if (error?.code === 'ERR_CANCELED') return
  // Une vraie réponse applicative (4xx, 500…) n'est pas une coupure ; 502/503/504 = API injoignable derrière le proxy
  const status = error?.response?.status
  if (error?.response && !GATEWAY_ERROR_STATUSES.includes(status)) return
  const now = Date.now()
  if (now - lastNetworkErrorNotifAt < NETWORK_ERROR_COOLDOWN_MS) return
  lastNetworkErrorNotifAt = now
  notif.notify(NETWORK_ERROR_MESSAGE, 'error')
}

/**
 * Effectue une requête GET vers l'API.
 *
 * @param {string} endpoint - Chemin de l'endpoint (ex: "users/1")
 * @param {object} [params={}] - Paramètres de query string
 * @returns {Promise<{data: *, status: number}|undefined>} Réponse API ou undefined si 204 / 401 / erreur réseau
 * @throws {Error} Si l'endpoint est absent ou n'est pas une chaîne
 */
async function get(endpoint, params = {}) {
  if (!endpoint) throw new Error("Un endpoint est requis pour l'appel API")
  if (typeof endpoint !== 'string') throw new Error("L'endpoint doit être une chaîne de caractères")
  if (typeof params !== 'object') throw new Error('Les paramètres doivent être un objet')

  try {
    const response = await axiosApi.get(endpoint, { params })
    if (response?.status === 204) return undefined
    if (handleSpecialStatus(response?.status)) return undefined
    return toResponse(response)
  } catch (error) {
    // CHOIX: ne plus rediriger toute l'app vers /error-server ici — un vrai 500 sur
    // un appel secondaire (ex: 2ᵉ question d'une série, après le test déjà créé avec
    // succès) faisait perdre tout le contexte en cours pour une erreur non fatale.
    // RAISON: chaque appelant gère déjà ce cas (resp undefined → notif.notify dans le
    // try/catch englobant, ou garde explicite `if (!resp) …`) ; retourner undefined
    // suffit, la redirection globale était un effet de bord disproportionné (bug
    // trouvé le 2026-09-01 sur la création de série d'exercices).
    reportApiError(error)
  }
}

/**
 * Effectue une requête POST vers l'API.
 *
 * @param {string} endpoint - Chemin de l'endpoint
 * @param {object|FormData} [data={}] - Corps de la requête
 * @param {object} [config={}] - Configuration Axios additionnelle
 * @returns {Promise<{data: *, status: number}|undefined>} Réponse API ou undefined si 204 / 401 / erreur réseau
 * @throws {Error} Si l'endpoint est absent ou invalide
 */
async function post(endpoint, data = {}, config = {}) {
  if (!endpoint) throw new Error("Un endpoint est requis pour l'appel API")
  if (typeof endpoint !== 'string') throw new Error("L'endpoint doit être une chaîne de caractères")
  if (typeof data !== 'object') throw new Error('Les données doivent être un objet')
  if (typeof config !== 'object') throw new Error('La configuration doit être un objet')

  try {
    const response = await axiosApi.post(endpoint, data, config)
    if (response?.status === 204) return undefined
    if (handleSpecialStatus(response?.status)) return undefined
    if (response?.status >= 200 && response?.status < 300 && isPracticeEndpoint(endpoint)) announcePractice()
    return toResponse(response)
  } catch (error) {
    // Voir le choix documenté dans get() ci-dessus — plus de redirection globale.
    reportApiError(error)
  }
}

/**
 * Effectue une requête PUT vers l'API.
 *
 * @param {string} endpoint - Chemin de l'endpoint
 * @param {object} [data={}] - Corps de la requête
 * @param {object} [config={}] - Configuration Axios additionnelle
 * @returns {Promise<{data: *, status: number}|undefined>} Réponse API ou undefined si 204 / 401 / erreur réseau
 * @throws {Error} Si l'endpoint est absent ou invalide
 */
async function put(endpoint, data = {}, config = {}) {
  if (!endpoint) throw new Error("Un endpoint est requis pour l'appel API")
  if (typeof endpoint !== 'string') throw new Error("L'endpoint doit être une chaîne de caractères")
  if (typeof data !== 'object') throw new Error('Les données doivent être un objet')
  if (typeof config !== 'object') throw new Error('La configuration doit être un objet')

  try {
    const response = await axiosApi.put(endpoint, data, config)
    if (response?.status === 204) return undefined
    if (handleSpecialStatus(response?.status)) return undefined
    return toResponse(response)
  } catch (error) {
    // Voir le choix documenté dans get() ci-dessus — plus de redirection globale.
    reportApiError(error)
  }
}

/**
 * Effectue une requête DELETE vers l'API.
 *
 * @param {string} endpoint - Chemin de l'endpoint
 * @param {object} [data={}] - Corps optionnel de la requête
 * @returns {Promise<{data: *, status: number}|undefined>} Réponse API ou undefined si 204 / 401 / erreur réseau
 * @throws {Error} Si l'endpoint est absent ou invalide
 */
async function del(endpoint, data = {}) {
  if (!endpoint) throw new Error("Un endpoint est requis pour l'appel API")
  if (typeof endpoint !== 'string') throw new Error("L'endpoint doit être une chaîne de caractères")
  if (typeof data !== 'object') throw new Error('Les données doivent être un objet')

  try {
    const response = await axiosApi.delete(endpoint, { data })
    if (response?.status === 204) return undefined
    if (handleSpecialStatus(response?.status)) return undefined
    return toResponse(response)
  } catch (error) {
    // Voir le choix documenté dans get() ci-dessus — plus de redirection globale.
    reportApiError(error)
  }
}

/**
 * Effectue une requête PATCH vers l'API.
 *
 * @param {string} endpoint - Chemin de l'endpoint
 * @param {object} [data={}] - Corps de la requête
 * @returns {Promise<{data: *, status: number}|undefined>}
 */
async function patch(endpoint, data = {}) {
  if (!endpoint) throw new Error("Un endpoint est requis pour l'appel API")
  if (typeof endpoint !== 'string') throw new Error("L'endpoint doit être une chaîne de caractères")
  try {
    const response = await axiosApi.patch(endpoint, data)
    if (response?.status === 204) return undefined
    if (handleSpecialStatus(response?.status)) return undefined
    return toResponse(response)
  } catch (error) {
    // Voir le choix documenté dans get() ci-dessus — plus de redirection globale.
    reportApiError(error)
  }
}

/**
 * Requête POST "best-effort" conçue pour survivre à la fermeture de l'onglet/du
 * navigateur — utilise `fetch` avec `keepalive: true` plutôt qu'Axios : les
 * requêtes XHR d'Axios sont annulées par le navigateur pendant le déchargement
 * de la page, ce qui perdait silencieusement tout journal envoyé depuis un
 * handler `pagehide` (ex: durée de consultation d'une carte mentale, voir
 * stores/mindmapViewSessions.js). `fetch(..., { keepalive: true })` supporte
 * les en-têtes personnalisés (contrairement à `navigator.sendBeacon`, qui ne
 * permet pas d'envoyer l'en-tête `Authorization` exigé par `Auth.middleware.js`).
 * Ne suit pas le cycle normal de `post()` (pas de retry sur 401, pas de log
 * d'erreur réseau, pas de valeur de retour) : la page se ferme, l'appelant ne
 * peut de toute façon plus réagir à la réponse.
 *
 * @param {string} endpoint - Chemin de l'endpoint (ex: "mindmap-view-sessions")
 * @param {object} [data={}] - Corps de la requête
 */
function postBeacon(endpoint, data = {}) {
  if (!endpoint || typeof fetch !== 'function') return

  const authStore = useAuthStore()
  const token = authStore.authenticated ? authStore.token || authStore.user?.connectionToken : null
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`

  try {
    fetch(`${VITE_API_URL}/${endpoint}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(data),
      keepalive: true,
    })
  } catch {
    // best-effort — la page est en train de se fermer, aucune récupération possible
  }
}

/**
 * Télécharge un fichier depuis l'API avec authentification — retourne un Blob.
 *
 * @param {string} endpoint - Chemin de l'endpoint (ex: "storage/stream?key=...")
 * @returns {Promise<{data: Blob, status: number}|undefined>}
 */
async function getBlob(endpoint) {
  if (!endpoint) throw new Error("Un endpoint est requis pour l'appel API")
  try {
    const response = await axiosApi.get(endpoint, { responseType: 'blob' })
    if (handleSpecialStatus(response?.status)) return undefined
    return { data: response.data, status: response.status }
  } catch (error) {
    reportApiError(error, 'Error during blob API call using api.js:')
  }
}

export const api = {
  get,
  post,
  put,
  patch,
  del,
  getBlob,
  postBeacon,
}
