/**
 * Cookie de session (refresh token) du front web.
 *
 * CHOIX: cookie `httpOnly` réservé aux clients qui le demandent (en-tête `X-Auth-Mode: cookie`),
 *        le jeton dans le corps de la réponse restant le comportement par défaut
 * RAISON: le jeton de rafraîchissement n'est ainsi plus lisible par le JavaScript de la page (une faille
 *         XSS ne peut plus le voler), sans casser l'application Android déjà publiée : sa WebView est sur
 *         `https://localhost`, donc cross-site avec l'API, et refuserait ce cookie (voir DECISIONS 2026-12-12).
 *
 * L'en-tête personnalisé sert aussi de garde CSRF : il force une requête preflight, donc un site tiers
 * ne peut pas déclencher /refresh-token ni /logout avec le cookie du navigateur.
 */

const COOKIE_NAME = 'mmm_refresh'
const COOKIE_PATH = '/api/v1/users'
const MODE_HEADER = 'x-auth-mode'

/**
 * Indique si le client demande la session par cookie.
 *
 * @param {import('express').Request} req - Requête entrante
 * @returns {boolean} true si l'en-tête `X-Auth-Mode: cookie` est présent
 */
const isCookieMode = (req) => String(req.headers?.[MODE_HEADER] || '').toLowerCase() === 'cookie'

/**
 * Lit le refresh token dans l'en-tête `Cookie` (sans cookie-parser : aucune dépendance ajoutée).
 *
 * @param {import('express').Request} req - Requête entrante
 * @returns {string|null} Valeur du cookie, ou null s'il est absent
 */
const readRefreshCookie = (req) => {
  const header = req.headers?.cookie
  if (!header) return null
  for (const part of header.split(';')) {
    const index = part.indexOf('=')
    if (index === -1) continue
    if (part.slice(0, index).trim() === COOKIE_NAME) {
      const value = part.slice(index + 1).trim()
      try {
        return decodeURIComponent(value) || null
      } catch {
        return null
      }
    }
  }
  return null
}

/**
 * Options communes d'écriture et d'effacement du cookie (l'effacement exige les mêmes attributs).
 *
 * @returns {object} Options pour `res.cookie` / `res.clearCookie`
 */
const baseOptions = () => {
  const env = (process.env.ENVIRONMENT || '').trim().toLowerCase()
  const secureDefault = process.env.NODE_ENV !== 'test' && env !== 'dev'
  const secure = process.env.AUTH_COOKIE_SECURE ? process.env.AUTH_COOKIE_SECURE === 'true' : secureDefault
  const options = {
    httpOnly: true,
    secure,
    // Lax : le front (app.…) et l'API (api.…) sont sur le même site, donc le cookie part avec les appels XHR
    sameSite: process.env.AUTH_COOKIE_SAMESITE || 'lax',
    path: COOKIE_PATH
  }
  if (process.env.AUTH_COOKIE_DOMAIN) options.domain = process.env.AUTH_COOKIE_DOMAIN
  return options
}

/**
 * Pose le refresh token dans le cookie de session.
 *
 * @param {import('express').Response} res - Réponse Express
 * @param {string} refreshToken - Refresh token brut
 * @returns {void}
 */
const setRefreshCookie = (res, refreshToken) => {
  const days = parseInt(process.env.AUTH_REFRESH_TOKEN_EXPIRES_DAYS || '7', 10)
  res.cookie(COOKIE_NAME, refreshToken, { ...baseOptions(), maxAge: days * 24 * 60 * 60 * 1000 })
}

/**
 * Supprime le cookie de session.
 *
 * @param {import('express').Response} res - Réponse Express
 * @returns {void}
 */
const clearRefreshCookie = (res) => {
  res.clearCookie(COOKIE_NAME, baseOptions())
}

/**
 * Envoie la session ouverte : en mode cookie le refresh token part dans le cookie et disparaît du corps.
 *
 * @param {import('express').Request} req - Requête entrante
 * @param {import('express').Response} res - Réponse Express
 * @param {{ token: string, refreshToken: string }} session - Session issue de `issueSession`
 * @returns {void}
 */
const sendSession = (req, res, session) => {
  if (!isCookieMode(req)) {
    res.status(200).send(session)
    return
  }
  setRefreshCookie(res, session.refreshToken)
  res.status(200).send({ token: session.token })
}

module.exports = {
  COOKIE_NAME,
  COOKIE_PATH,
  isCookieMode,
  readRefreshCookie,
  setRefreshCookie,
  clearRefreshCookie,
  sendSession
}
