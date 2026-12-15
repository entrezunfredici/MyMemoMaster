const crypto = require('crypto')
const jwt = require('jsonwebtoken')
const { OAuth2Client } = require('google-auth-library')
const bcrypt = require('bcryptjs')
const { User, UserOAuthAccount } = require('../models/index')
const userService = require('./User.service')
const logger = require('../helpers/logger')
const sanitizeLog = require('../helpers/sanitizeLog')
const getFrontUrl = require('../helpers/frontUrl')
const { PROVIDER_IDS, getProvider } = require('../config/oauth.config')

const STATE_EXPIRES_IN = '10m'
const HTTP_TIMEOUT_MS = 10000

/**
 * Erreur attendue du parcours OAuth : le statut HTTP et le message (en français) sont renvoyés tels quels.
 */
class OAuthError extends Error {
  /**
   * @param {string} message - Message affichable à l'utilisateur
   * @param {number} [status=400] - Code HTTP
   */
  constructor(message, status = 400) {
    super(message)
    this.name = 'OAuthError'
    this.status = status
  }
}

// CHOIX: secret dérivé de AUTH_JWT_SECRET pour signer le paramètre `state`, comme le jeton de défi 2FA
// RAISON: un `state` ne peut jamais être accepté comme jeton d'accès (la signature échoue dans Auth.middleware.js)
const stateSecret = () => `${process.env.AUTH_JWT_SECRET}:oauth-state`

// Clients pris en charge : `web` (front dans un navigateur) et `android` (application Capacitor)
const CLIENTS = ['web', 'android']

// CHOIX: l'application Android revient sur un chemin à part (`/oauth/callback/<fournisseur>/app`)
// RAISON: ce chemin seul est déclaré en App Link Android. Sur le chemin web, un téléphone qui a l'application
// ouvrirait l'application au retour d'une connexion faite dans Chrome, où le `state` attendu n'existe pas.
const redirectUri = (providerId, client = 'web') =>
  `${getFrontUrl()}/oauth/callback/${providerId}${client === 'android' ? '/app' : ''}`

const isEnabled = (provider) => Boolean(provider && provider.clientId && provider.clientSecret)

const requireProvider = (providerId) => {
  const provider = getProvider(providerId)
  if (!isEnabled(provider)) throw new OAuthError("Ce mode de connexion n'est pas disponible.", 404)
  return provider
}

const googleClient = (provider, client) =>
  new OAuth2Client(provider.clientId, provider.clientSecret, redirectUri(provider.id, client))

// Identifiant du tenant réservé aux comptes Microsoft personnels (MSA)
const MICROSOFT_CONSUMER_TENANT_ID = '9188040d-6c67-4c5b-b112-36a304b66dad'

/**
 * Indique si l'email transmis par Microsoft est prouvé, d'après l'`id_token` renvoyé par l'échange du code.
 * Le jeton vient directement de l'endpoint de jeton du fournisseur (TLS, échange du code avec notre secret) :
 * sa signature n'a pas à être revérifiée (OpenID Connect Core §3.1.3.7), on ne lit que ses revendications.
 *
 * Preuve acceptée :
 * - compte personnel (`tid` réservé) : l'adresse est prouvée par Microsoft ;
 * - compte Entra ID : revendication optionnelle `xms_edov` (domaine de l'email vérifié par son propriétaire), à
 *   activer sur l'`id_token` dans l'app registration, et à condition que l'email du jeton soit celui utilisé.
 *
 * @param {string|undefined} idToken - `id_token` renvoyé par l'échange du code
 * @param {string|null} email - Email retenu pour le compte
 * @returns {boolean} false si le jeton est absent ou illisible, ou si rien ne prouve l'adresse
 */
const isMicrosoftEmailVerified = (idToken, email) => {
  if (typeof idToken !== 'string') return false
  const claims = jwt.decode(idToken)
  if (!claims || typeof claims !== 'object') return false
  if (typeof claims.tid === 'string' && claims.tid.toLowerCase() === MICROSOFT_CONSUMER_TENANT_ID) return true

  const domainVerified = claims.xms_edov === true || claims.xms_edov === 1 || claims.xms_edov === '1'
  const sameEmail =
    typeof claims.email === 'string' && Boolean(email) && claims.email.trim().toLowerCase() === email.trim().toLowerCase()
  return domainVerified && sameEmail
}

/**
 * Requête HTTP JSON vers un fournisseur, avec délai maximal ; toute réponse non 2xx lève une erreur.
 *
 * @param {string} url - URL appelée
 * @param {object} options - Options de fetch
 * @returns {Promise<object>} Corps JSON de la réponse
 * @throws {OAuthError} 502 si le fournisseur est injoignable ou répond en erreur
 */
const fetchJson = async (url, options = {}) => {
  let response
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) })
  } catch (error) {
    logger.error(`OAuth — fournisseur injoignable (${new URL(url).host}) : ${error.message}`)
    throw new OAuthError('Le fournisseur de connexion est injoignable.', 502)
  }
  if (!response.ok) {
    logger.warn(`OAuth — réponse ${response.status} de ${new URL(url).host}`)
    throw new OAuthError('Connexion refusée par le fournisseur.', 401)
  }
  return response.json()
}

class OAuthService {
  /**
   * Liste les fournisseurs activés (identifiant et secret configurés).
   *
   * @returns {{ id: string, label: string }[]} Fournisseurs à proposer sur l'écran de connexion
   */
  getEnabledProviders() {
    return PROVIDER_IDS.map(getProvider)
      .filter(isEnabled)
      .map(({ id, label }) => ({ id, label }))
  }

  /**
   * Prépare la redirection vers le fournisseur : URL d'autorisation et jeton `state` signé.
   * Le front garde `state` en sessionStorage et le compare au retour (protection CSRF) ; le serveur
   * vérifie en plus sa signature et le fournisseur visé lors de l'échange du code.
   * Le client (web ou android) est inscrit dans le `state` signé : l'échange du code reprend la même
   * adresse de retour sans que le front ait à la renvoyer.
   *
   * @param {string} providerId - google, github ou microsoft
   * @param {string} [client='web'] - web ou android (adresse de retour de l'application)
   * @returns {{ url: string, state: string }}
   * @throws {OAuthError} 404 si le fournisseur est inconnu ou non configuré
   */
  buildAuthorizeUrl(providerId, client = 'web') {
    const provider = requireProvider(providerId)
    const targetClient = CLIENTS.includes(client) ? client : 'web'
    const state = jwt.sign(
      { provider: provider.id, client: targetClient, nonce: crypto.randomBytes(16).toString('hex') },
      stateSecret(),
      { expiresIn: STATE_EXPIRES_IN }
    )

    if (provider.id === 'google') {
      const url = googleClient(provider, targetClient).generateAuthUrl({
        scope: ['openid', 'email', 'profile'],
        state,
        prompt: 'select_account'
      })
      return { url, state }
    }

    const params = new URLSearchParams({
      client_id: provider.clientId,
      redirect_uri: redirectUri(provider.id, targetClient),
      response_type: 'code',
      scope: provider.scope,
      state
    })
    return { url: `${provider.authorizeUrl}?${params.toString()}`, state }
  }

  /**
   * Vérifie le `state` reçu au retour du fournisseur.
   *
   * @param {string} state - Jeton `state`
   * @param {string} providerId - Fournisseur attendu
   * @returns {string} Client pour lequel le state a été émis (web ou android ; web pour un state sans client)
   * @throws {OAuthError} 400 si le state est invalide, expiré ou émis pour un autre fournisseur
   */
  verifyState(state, providerId) {
    try {
      const decoded = jwt.verify(state, stateSecret())
      if (decoded.provider === providerId) return CLIENTS.includes(decoded.client) ? decoded.client : 'web'
    } catch {
      // jeton invalide ou expiré : traité comme un state refusé ci-dessous
    }
    throw new OAuthError('La demande de connexion a expiré. Veuillez réessayer.', 400)
  }

  /**
   * Échange le code d'autorisation contre l'identité vérifiée de l'utilisateur chez le fournisseur.
   *
   * @param {string} providerId - google, github ou microsoft
   * @param {string} code - Code d'autorisation reçu en retour de redirection
   * @param {string} [client='web'] - Client de la demande : l'échange doit reprendre la même adresse de retour
   * @returns {Promise<{ providerUserId: string, email: string|null, emailVerified: boolean, name: string|null }>}
   * @throws {OAuthError} Si l'échange échoue ou si le fournisseur ne fournit aucune adresse email
   */
  async fetchProfile(providerId, code, client = 'web') {
    const provider = requireProvider(providerId)
    if (provider.id === 'google') return this._fetchGoogleProfile(provider, code, client)
    if (provider.id === 'github') return this._fetchGithubProfile(provider, code, client)
    return this._fetchMicrosoftProfile(provider, code, client)
  }

  async _fetchGoogleProfile(provider, code, targetClient) {
    const client = googleClient(provider, targetClient)
    let payload
    try {
      const { tokens } = await client.getToken(code)
      const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: provider.clientId })
      payload = ticket.getPayload()
    } catch (error) {
      logger.warn(`OAuth Google — échange du code refusé : ${error.message}`)
      throw new OAuthError('Connexion refusée par Google.', 401)
    }
    return {
      providerUserId: String(payload.sub),
      email: payload.email || null,
      emailVerified: payload.email_verified === true,
      name: payload.name || null
    }
  }

  async _fetchGithubProfile(provider, code, client) {
    const token = await fetchJson(provider.tokenUrl, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: provider.clientId,
        client_secret: provider.clientSecret,
        code,
        redirect_uri: redirectUri(provider.id, client)
      })
    })
    // GitHub répond 200 avec { error } quand le code est invalide
    if (!token.access_token) throw new OAuthError('Connexion refusée par GitHub.', 401)

    const headers = { Authorization: `Bearer ${token.access_token}`, Accept: 'application/vnd.github+json' }
    const profile = await fetchJson('https://api.github.com/user', { headers })
    const emails = await fetchJson('https://api.github.com/user/emails', { headers })
    // CHOIX: seule l'adresse principale ET vérifiée est retenue (l'email public du profil n'est pas fiable)
    const primary = Array.isArray(emails) ? emails.find((e) => e.primary && e.verified) : null
    return {
      providerUserId: String(profile.id),
      email: primary ? primary.email : null,
      emailVerified: Boolean(primary),
      name: profile.name || profile.login || null
    }
  }

  async _fetchMicrosoftProfile(provider, code, client) {
    const token = await fetchJson(provider.tokenUrl, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: provider.clientId,
        client_secret: provider.clientSecret,
        code,
        redirect_uri: redirectUri(provider.id, client),
        grant_type: 'authorization_code',
        scope: provider.scope
      }).toString()
    })
    if (!token.access_token) throw new OAuthError('Connexion refusée par Microsoft.', 401)

    const profile = await fetchJson('https://graph.microsoft.com/oidc/userinfo', {
      headers: { Authorization: `Bearer ${token.access_token}` }
    })
    // CHOIX: l'email Microsoft n'est vérifié que pour un compte personnel ou avec la revendication `xms_edov`
    // RAISON: sur un tenant Entra ID, l'attribut email est modifiable par l'administrateur du tenant sans preuve
    // de possession (faille « nOAuth ») : sans preuve, il ne doit ni reprendre un compte existant ni en créer un.
    return {
      providerUserId: String(profile.sub),
      email: profile.email || null,
      emailVerified: isMicrosoftEmailVerified(token.id_token, profile.email || null),
      name: profile.name || null
    }
  }

  /**
   * Termine une connexion OAuth : vérifie le state, récupère l'identité, puis retrouve, lie ou crée le compte.
   *
   * @param {string} providerId - google, github ou microsoft
   * @param {string} code - Code d'autorisation
   * @param {string} state - Jeton `state` émis par buildAuthorizeUrl
   * @returns {Promise<object>} Le compte (sans mot de passe) à connecter
   * @throws {OAuthError} 400/401/403/404/409/502 selon la cause (message en français)
   */
  async login(providerId, code, state) {
    requireProvider(providerId)
    const client = this.verifyState(state, providerId)
    const profile = await this.fetchProfile(providerId, code, client)
    return this.findOrCreateUser(providerId, profile)
  }

  /**
   * Retrouve le compte lié à une identité OAuth, sinon le relie à un compte de même email, sinon le crée.
   *
   * @param {string} providerId - Fournisseur de l'identité
   * @param {{ providerUserId: string, email: string|null, emailVerified: boolean, name: string|null }} profile
   * @returns {Promise<object>} Le compte (sans mot de passe)
   * @throws {OAuthError} 400 sans email, 403 compte désactivé, inscriptions fermées ou email non prouvé (création refusée),
   *   409 email déjà pris par un compte que le fournisseur ne permet pas de prouver
   */
  async findOrCreateUser(providerId, profile) {
    const linked = await UserOAuthAccount.findOne({
      where: { provider: providerId, providerUserId: profile.providerUserId }
    })

    let user = null
    if (linked) {
      user = await User.findByPk(linked.userId)
    } else {
      user = await this._linkOrCreate(providerId, profile)
    }

    if (!user) throw new OAuthError('Compte introuvable.', 404)
    if (user.isActive === false) {
      logger.warn(`Connexion OAuth refusée — compte désactivé : ${user.userId}`)
      throw new OAuthError('Votre compte a été désactivé. Contactez un administrateur.', 403)
    }

    await userService.updateLoginDate(user.userId)
    // eslint-disable-next-line no-unused-vars
    const { password, ...userWithoutPassword } = user.dataValues || user
    return userWithoutPassword
  }

  async _linkOrCreate(providerId, profile) {
    const email = (profile.email || '').trim().toLowerCase()
    if (!email) {
      throw new OAuthError("Le fournisseur n'a transmis aucune adresse email vérifiée.", 400)
    }

    const existing = await User.findOne({ where: { email } })
    if (existing) {
      if (!profile.emailVerified) {
        logger.warn(
          `Connexion OAuth ${sanitizeLog(providerId)} refusée — email non prouvé pour un compte existant : ${sanitizeLog(email)}`
        )
        throw new OAuthError(
          'Un compte existe déjà avec cette adresse email. Connectez-vous avec votre mot de passe.',
          409
        )
      }
      if (!existing.hasValidatedEmail) await this._claimUnverifiedAccount(existing)
      await UserOAuthAccount.create({ userId: existing.userId, provider: providerId, providerUserId: profile.providerUserId, email })
      return existing
    }

    // CHOIX: pas de création de compte sans email prouvé par le fournisseur (Microsoft sans compte personnel ni `xms_edov`)
    // RAISON: sinon un tenant Entra déclarant l'adresse d'un tiers obtiendrait une session et pourrait
    // consommer les invitations de classe destinées à cette adresse.
    if (!profile.emailVerified) {
      logger.warn(
        `Inscription OAuth ${sanitizeLog(providerId)} refusée — email non prouvé : ${sanitizeLog(email)}`
      )
      throw new OAuthError(
        "Votre fournisseur ne prouve pas cette adresse email. Créez un compte avec votre email et un mot de passe.",
        403
      )
    }

    const name = (profile.name || email.split('@')[0]).trim().slice(0, 50).padEnd(2, '_')
    let created
    try {
      created = await userService.create({
        name,
        email,
        // CHOIX: mot de passe aléatoire inutilisable plutôt que colonne `password` nullable
        // RAISON: évite de modifier le schéma de User ; l'utilisateur peut en définir un via « mot de passe oublié ».
        password: crypto.randomBytes(32).toString('hex'),
        hasValidatedEmail: profile.emailVerified
      })
    } catch (error) {
      if (error?.message === "Limite d'utilisateurs atteinte") {
        throw new OAuthError("Le nombre maximal d'utilisateurs a été atteint. Les inscriptions sont temporairement fermées.", 403)
      }
      throw error
    }
    await UserOAuthAccount.create({ userId: created.userId, provider: providerId, providerUserId: profile.providerUserId, email })
    return User.findByPk(created.userId)
  }

  /**
   * Reprend un compte créé avec un email jamais vérifié : son mot de passe est remplacé par une valeur
   * aléatoire et ses sessions sont révoquées, pour qu'une personne ayant pré-enregistré l'adresse d'un tiers
   * (pré-détournement) ne garde aucun accès une fois le vrai propriétaire connecté via OAuth.
   *
   * Les identités OAuth déjà reliées au compte sont supprimées : sinon la personne qui l'avait pré-créé
   * via un autre fournisseur pourrait s'y reconnecter ensuite.
   *
   * @param {object} user - Instance Sequelize du compte
   */
  async _claimUnverifiedAccount(user) {
    await UserOAuthAccount.destroy({ where: { userId: user.userId } })
    user.password = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)
    user.hasValidatedEmail = true
    user.validEmailCode = null
    user.validEmailCodeExpiresAt = null
    user.refreshToken = null
    user.refreshTokenExpiresAt = null
    await user.save()
  }
}

module.exports = new OAuthService()
module.exports.OAuthError = OAuthError
