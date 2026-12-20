import { defineStore } from 'pinia'
import { notif } from '@/helpers/notif.js'
import router from '@/router'
import { api, refreshAccessToken } from '@/helpers/api'
import { isCookieAuth, isNativeApp } from '@/helpers/authMode'
import { openOAuthPage, saveOAuthState, takeOAuthState } from '@/helpers/nativeOAuth'
import { isValidEmail } from '@/helpers/functions.js'
import { missingsElementsPassword } from '@/helpers/functions.js'
import { useGuidedTourStore } from '@/stores/guidedTour'
import { useBadgesStore } from '@/stores/badges'

// Échange OAuth en cours ou terminé, par store : { code, promise } (voir `completeOAuth`)
const oauthCompletions = new WeakMap()

const decodeJwtPayload = (token) => {
  try {
    return JSON.parse(atob(token.split('.')[1]))
  } catch {
    return null
  }
}

const extractApiError = (resp, fallback = 'Une erreur est survenue.') => {
  if (!resp) return fallback
  if (resp.data?.message) return resp.data.message
  if (Array.isArray(resp.data?.errors) && resp.data.errors.length > 0) {
    return resp.data.errors.map(e => e.msg).join(' · ')
  }
  return fallback
}

export const useAuthStore = defineStore('auth', {
  persist: {
    // Seules les données d'authentification sont persistées — pas les champs de formulaire.
    // CHOIX: sur le web, ni le jeton d'accès ni le refresh token ne sont écrits dans le localStorage
    // RAISON: un script injecté (XSS) pourrait les lire ; le refresh token est dans un cookie httpOnly
    //         et le jeton d'accès est récupéré au démarrage par `restoreToken`. L'application Android
    //         garde le stockage local (cookie tiers bloqué par la WebView).
    paths: isCookieAuth() ? ['user', 'authenticated'] : ['token', 'refreshToken', 'user', 'authenticated'],
  },
  state: () => ({
    authentication: {
      tab: 'login',
      tabs: {
        login: {
          fields: { email: '', password: '' },
          default: { email: '', password: '' }
        },
        register: {
          fields: { name: '', email: '', password: '', confirmPassword: '', acceptTerms: false },
          default: { name: '', email: '', password: '', confirmPassword: '', acceptTerms: false }
        },
        forgotPassword: {
          fields: { email: '' },
          default: { email: '' }
        },
        resetPassword: {
          fields: { code: null, password: '', confirmPassword: '' },
          default: { code: null, password: '', confirmPassword: '' }
        }
      }
    },
    authenticated: false,
    token: null,
    refreshToken: null,
    user: {},
    // Jeton remis après un mot de passe valide quand une 2FA est exigée ; non persisté (voir `persist.paths`)
    twoFactorChallenge: null,
    // Fournisseurs OAuth activés côté API (Google, GitHub, Microsoft) ; non persisté
    oauthProviders: [],
  }),

  actions: {
    setAuthenticationTab(t = 'login') {
      this.authentication.tab = t
    },

    clearTabFields(tab) {
      const defaults = this.authentication.tabs[tab].default
      this.authentication.tabs[tab].fields = { ...defaults }
    },

    async fetchUserInfos() {
      const resp = await api.get(`users/${this.user.userId}`)
      if (!resp) return false

      if (resp.status !== 200) {
        notif.notify(resp.data?.message || 'Erreur lors du chargement du profil.', 'error')
        return false
      }

      this.user = resp.data
      return true
    },

    // CHOIX: contrôle de session au démarrage — la session persistée (token + authenticated) est
    // revérifiée auprès de l'API, car le guard du router ne regarde que ces valeurs locales.
    // RAISON: après une base recréée ou un compte supprimé, le JWT reste valide jusqu'à son expiration
    // et l'utilisateur voyait un profil vide. Une coupure réseau ne déconnecte pas (session conservée).
    /**
     * Vérifie que la session persistée correspond à un compte existant ; sinon déconnecte.
     *
     * @returns {Promise<boolean>} true si la session est valide (ou invérifiable car hors-ligne), false si elle a été fermée
     */
    async checkSession() {
      if (!this.authenticated && !this.token) return false

      // Web : le jeton d'accès n'est pas persisté, on le redemande au cookie avant de contrôler le compte
      if (!(await this.restoreToken())) return this.authenticated

      const userId = this.user?.userId ?? decodeJwtPayload(this.token)?.id
      if (!this.token || !userId) {
        this.logout(false)
        return false
      }

      const resp = await api.get(`users/${userId}`)

      // 401 : api.js a déjà fermé la session. Sinon undefined = API injoignable, on garde la session.
      if (!resp) return this.authenticated

      if (resp.status === 200) {
        this.user = resp.data
        return true
      }

      if ([403, 404].includes(resp.status)) {
        this.logout(false)
        notif.notify('Votre session n’est plus valide, veuillez vous reconnecter.', 'info')
        return false
      }

      return true
    },

    /**
     * Redonne un jeton d'accès à une session ouverte après un rechargement de page (web : via le cookie httpOnly).
     *
     * @returns {Promise<boolean>} true si un jeton est disponible, false sinon (session fermée si elle est refusée,
     *   conservée si l'API est injoignable)
     */
    async restoreToken() {
      if (this.token) return true
      if (!this.authenticated) return false

      const refreshed = await refreshAccessToken()
      if (refreshed === true) return true
      if (refreshed === false) {
        this.logout(false)
        notif.notify('Votre session a expiré, veuillez vous reconnecter.', 'info')
      }
      return false
    },

    async updateUserInfos() {
      const { name, email } = this.user
      const resp = await api.put(`users/${this.user.userId}`, { name, email })
      if (!resp) return false

      if (resp.status !== 200) {
        notif.notify(resp.data?.message || 'Erreur lors de la mise à jour.', 'error')
        return false
      }

      this.user = resp.data
      return true
    },

    async deleteAccount() {
      const resp = await api.del(`users/${this.user.userId}`)
      if (!resp) return false

      if (resp.status !== 200) {
        notif.notify(resp.data?.message || 'Erreur lors de la suppression.', 'error')
        return false
      }

      this.logout()
      return true
    },

    async register(user, redirect = null) {
      this.logout(false, null)

      try {
        const resp = await api.post('users/register', user)

        if (!resp || resp.status !== 201) {
          const message = extractApiError(resp, "Erreur lors de l'inscription.")
          throw new Error(message)
        }

        notif.notify('Inscription réussie ! Vérifiez votre email pour activer votre compte.', 'success')

        const target = redirect || { path: '/verify-email', query: { email: user.email } }
        router.push(target)

        return true
      } catch (error) {
        const message = error?.message || "Erreur lors de l'inscription."
        notif.notify(message, 'error')
        throw new Error(message)
      }
    },

    async login(email, password, redirect) {
      const resp = await api.post('users/login', { email, password })

      if (!resp || resp.status !== 200) {
        if (resp?.status === 403 && resp?.data?.message?.includes('vérifier votre adresse email')) {
          router.push({ path: '/verify-email', query: { email, expired: '1' } })
          return 'redirect'
        }
        const message = extractApiError(resp, 'Email ou mot de passe incorrect.')
        notif.notify(message, 'error')
        return false
      }

      // Mot de passe valide mais un code reçu par email reste à saisir : aucune session n'est ouverte
      if (resp.data?.twoFactorRequired) {
        this.twoFactorChallenge = resp.data.challengeToken
        notif.notify(resp.data.message || 'Un code de vérification vous a été envoyé par email.', 'info')
        return 'twoFactor'
      }

      await this.startSession(resp.data, redirect)
      return true
    },

    async startSession({ token, refreshToken }, redirect) {
      this.twoFactorChallenge = null
      this.token = token
      this.refreshToken = refreshToken ?? null
      this.authenticated = true

      // Décoder le JWT pour récupérer l'userId, puis charger le profil complet
      const payload = decodeJwtPayload(this.token)
      if (payload?.id) {
        this.user = { userId: payload.id }
        await this.fetchUserInfos()
      }

      notif.notify('Connexion réussie.', 'success')

      if (redirect) {
        router.push(redirect)
      }
    },

    // ── Connexion OAuth (Google, GitHub, Microsoft) ──────────────────────────────────────────────
    /**
     * Charge les fournisseurs OAuth activés. Un échec laisse simplement la liste vide :
     * la connexion par mot de passe reste disponible.
     */
    async loadOAuthProviders() {
      const resp = await api.get('users/oauth/providers')
      const providers = resp?.data?.providers
      this.oauthProviders = resp?.status === 200 && Array.isArray(providers) ? providers : []
    },

    /**
     * Redirige le navigateur vers le fournisseur. Le `state` signé par l'API est gardé
     * (sessionStorage sur le web, localStorage dans l'application) pour être comparé au retour (protection CSRF).
     * Dans l'application Android, la page du fournisseur s'ouvre dans un onglet Chrome intégré et revient
     * dans l'application (voir helpers/nativeOAuth.js).
     *
     * @param {string} provider - google, github ou microsoft
     * @returns {Promise<boolean>} false si la redirection n'a pas pu démarrer
     */
    async startOAuth(provider) {
      const resp = isNativeApp()
        ? await api.get(`users/oauth/${provider}/authorize-url`, { client: 'android' })
        : await api.get(`users/oauth/${provider}/authorize-url`)
      if (!resp || resp.status !== 200 || !resp.data?.url || !resp.data?.state) {
        notif.notify(extractApiError(resp, 'Connexion indisponible pour le moment.'), 'error')
        return false
      }
      try {
        saveOAuthState(resp.data.state)
      } catch {
        notif.notify('Votre navigateur bloque le stockage nécessaire à cette connexion.', 'error')
        return false
      }
      try {
        await openOAuthPage(resp.data.url)
      } catch (error) {
        console.error('Ouverture de la page du fournisseur impossible', error)
        notif.notify('Impossible d\'ouvrir la page de connexion. Veuillez réessayer.', 'error')
        return false
      }
      return true
    },

    /**
     * Termine la connexion au retour du fournisseur : contrôle le `state`, échange le code via l'API
     * puis ouvre la session (ou démarre la double authentification pour les administrateurs).
     *
     * @param {string} provider - google, github ou microsoft
     * @param {string} code - Code d'autorisation reçu dans l'URL de retour
     * @param {string} state - `state` reçu dans l'URL de retour
     * @param {string} [redirect] - Destination après connexion
     * @returns {Promise<true|false|'twoFactor'>}
     */
    async completeOAuth(provider, code, state, redirect) {
      // CHOIX: un même code n'est échangé qu'une fois ; un second appel reçoit le résultat du premier
      // RAISON: dans l'application, la page de retour peut se monter deux fois (App Link reçu deux fois, changement
      //         de mise en page pendant l'échange). Le second appel trouvait le `state` déjà consommé et affichait
      //         « invalide ou a expiré » alors que le premier avait ouvert la session.
      const previous = oauthCompletions.get(this)
      if (code && previous?.code === code) return previous.promise
      const promise = this._finishOAuth(provider, code, state, redirect)
      oauthCompletions.set(this, { code, promise })
      return promise
    },

    async _finishOAuth(provider, code, state, redirect) {
      const expectedState = takeOAuthState()
      if (!code || !state || !expectedState || state !== expectedState) {
        notif.notify('La demande de connexion est invalide ou a expiré. Veuillez réessayer.', 'error')
        return false
      }

      const resp = await api.post(`users/oauth/${provider}/login`, { code, state })
      if (!resp || resp.status !== 200) {
        notif.notify(extractApiError(resp, 'Erreur lors de la connexion.'), 'error')
        return false
      }

      if (resp.data?.twoFactorRequired) {
        this.twoFactorChallenge = resp.data.challengeToken
        notif.notify(resp.data.message || 'Un code de vérification vous a été envoyé par email.', 'info')
        router.push('/auth')
        return 'twoFactor'
      }

      await this.startSession(resp.data, redirect)
      return true
    },

    // ── Double authentification par email ────────────────────────────────────────────────────────
    /**
     * Termine la connexion avec le code reçu par email.
     *
     * @returns {Promise<true|false|'expired'>} 'expired' : le défi n'est plus valable, il faut se reconnecter
     */
    async verifyTwoFactor(code, redirect) {
      const resp = await api.post('users/login/2fa', { challengeToken: this.twoFactorChallenge, code })

      if (!resp || resp.status !== 200) {
        if (resp?.data?.challengeExpired) {
          this.twoFactorChallenge = null
          notif.notify(extractApiError(resp), 'error')
          return 'expired'
        }
        notif.notify(extractApiError(resp, 'Code invalide ou expiré.'), 'error')
        return false
      }

      await this.startSession(resp.data, redirect)
      return true
    },

    async resendTwoFactorCode() {
      const resp = await api.post('users/login/2fa/resend', { challengeToken: this.twoFactorChallenge })
      if (!resp || resp.status !== 200) {
        if (resp?.data?.challengeExpired) this.twoFactorChallenge = null
        notif.notify(extractApiError(resp, "Erreur lors de l'envoi du code."), 'error')
        return false
      }
      notif.notify(resp.data?.message || 'Un nouveau code vous a été envoyé par email.', 'success')
      return true
    },

    cancelTwoFactor() {
      this.twoFactorChallenge = null
    },

    async setTwoFactorEnabled({ enabled, password }) {
      const resp = await api.put('users/two-factor', { enabled, password })
      if (!resp || resp.status !== 200) {
        notif.notify(extractApiError(resp, 'Erreur lors de la modification de la double authentification.'), 'error')
        return false
      }
      this.user = { ...this.user, twoFactorEnabled: resp.data.twoFactorEnabled }
      notif.notify(resp.data.message, 'success')
      return true
    },

    /**
     * Télécharge toutes les données de l'utilisateur dans un fichier JSON.
     *
     * @returns {Promise<boolean>} true si le fichier a été généré
     */
    async exportMyData() {
      const resp = await api.getBlob('users/me/export')
      if (!resp || resp.status !== 200) {
        notif.notify("Erreur lors de l'export des données.", 'error')
        return false
      }
      const url = URL.createObjectURL(resp.data)
      const link = document.createElement('a')
      link.href = url
      link.download = `mymemomaster-export-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
      notif.notify('Export téléchargé.', 'success')
      return true
    },

    /**
     * Importe un fichier d'export MyMemoMaster dans le compte.
     *
     * @param {File} file - Fichier .json produit par exportMyData
     * @returns {Promise<object|false>} Bilan de l'import, ou false en cas d'échec
     */
    async importMyData(file) {
      let payload
      try {
        payload = JSON.parse(await file.text())
      } catch {
        notif.notify("Ce fichier n'est pas un JSON valide.", 'error')
        return false
      }
      const resp = await api.post('users/me/import', payload)
      if (!resp || resp.status !== 201) {
        notif.notify(extractApiError(resp, "Erreur lors de l'import des données."), 'error')
        return false
      }
      notif.notify(resp.data.message, 'success')
      return resp.data.data
    },

    async updateUser(notify = false) {
      const name = this.user.name?.trim() || null

      if (!name || name.length === 0) {
        notif.notify('Veuillez saisir votre nom.', 'error')
        return false
      }

      const resp = await api.put(`users/${this.user.userId}`, { name })

      if (!resp || resp.status !== 200) {
        notif.notify(resp?.data?.message || 'Erreur lors de la mise à jour.', 'error')
        return false
      }

      this.user = { ...this.user, ...resp.data }

      if (notify) {
        notif.notify('Vos informations ont été mises à jour.', 'success')
      }

      return true
    },

    // ── Pages « mot de passe oublié » / « nouveau mot de passe » / profil ──────────────────────────
    // Ces trois pages appelaient `api` directement. Les actions ci-dessous portent la requête et renvoient
    // un résultat exploitable ({ ok, message }) : ces pages affichent l'erreur dans le formulaire, pas dans
    // une notification, donc le store ne notifie pas pour elles.
    async requestPasswordReset(email) {
      try {
        const resp = await api.post('users/forgot-password', { email })
        if (!resp || resp.status !== 200) {
          return { ok: false, message: resp?.data?.message || "Erreur lors de l'envoi." }
        }
        return { ok: true }
      } catch {
        return { ok: false, message: 'Impossible de contacter le serveur. Réessayez dans un instant.' }
      }
    },

    async resetPasswordWithCode({ email, code, newPassword }) {
      try {
        const resp = await api.post('users/reset-password', { email, code, newPassword })
        if (!resp || resp.status !== 201) {
          return { ok: false, message: resp?.data?.message || 'Code invalide ou expiré.' }
        }
        return { ok: true }
      } catch {
        return { ok: false, message: 'Impossible de contacter le serveur. Réessayez dans un instant.' }
      }
    },

    async updateProfile({ name, email }) {
      const resp = await api.put(`users/${this.user.userId}`, { name, email })
      if (!resp || resp.status !== 200) {
        notif.notify(resp?.data?.message || 'Erreur lors de la mise à jour.', 'error')
        return false
      }
      this.user = { ...this.user, ...resp.data }
      notif.notify('Profil mis à jour avec succès.', 'success')
      return true
    },

    async changePassword({ oldPassword, newPassword }) {
      const resp = await api.put(`users/${this.user.userId}/change-password`, {
        id: this.user.userId,
        oldPassword,
        newPassword,
      })
      if (!resp || resp.status !== 200) {
        notif.notify(resp?.data?.message || 'Erreur lors du changement de mot de passe.', 'error')
        return false
      }
      notif.notify('Mot de passe modifié avec succès.', 'success')
      return true
    },

    async resendVerificationEmail(email) {
      const resp = await api.post('users/resend-verification', { email })
      if (!resp || resp.status !== 200) {
        notif.notify(resp?.data?.message || "Erreur lors de l'envoi du code.", 'error')
        return false
      }
      notif.notify('Un nouveau code de vérification vous a été envoyé par email.', 'success')
      return true
    },

    async verifyEmail(email, code, notify = true) {
      let error = null

      if (!error && (!code || String(code).length === 0)) error = 'Veuillez saisir le code reçu.'
      if (!error && (!email || email.length === 0)) error = 'Veuillez saisir votre adresse email.'
      if (!error && !isValidEmail(email)) error = "L'adresse email n'est pas valide."

      if (error) {
        notif.notify(error, 'error')
        return false
      }

      const resp = await api.post('users/verify-email', { email, code })

      if (!resp || resp.status !== 201) {
        notif.notify(resp?.data?.message || 'Erreur lors de la vérification.', 'error')
        return false
      }

      if (notify) {
        notif.notify('Votre adresse email a été vérifiée.', 'success')
      }

      return true
    },

    async forgotPassword() {
      const email = this.authentication.tabs.forgotPassword.fields.email.trim() || null

      if (!email) {
        notif.notify('Veuillez saisir votre adresse email.', 'error')
        return false
      }
      if (!isValidEmail(email)) {
        notif.notify("L'adresse email n'est pas valide.", 'error')
        return false
      }

      const resp = await api.post('users/forgot-password', { email })

      if (!resp || resp.status !== 201) {
        notif.notify(resp?.data?.message || 'Erreur lors de la demande.', 'error')
        return false
      }

      notif.notify('Un email avec votre token de réinitialisation a été envoyé. Copiez-collez le token reçu dans le formulaire.', 'success')
      this.setAuthenticationTab('resetPassword')

      return true
    },

    async resetPassword() {
      const code = this.authentication.tabs.resetPassword.fields.code || null
      const newPassword = this.authentication.tabs.resetPassword.fields.password.trim() || null

      let error = null

      if (!error && !code) error = 'Veuillez coller le token de réinitialisation reçu par email.'
      if (!error && !newPassword) error = 'Veuillez saisir votre nouveau mot de passe.'
      if (!error && missingsElementsPassword(newPassword).length > 0) {
        error = `Le mot de passe doit contenir au minimum : ${missingsElementsPassword(newPassword).join(', ')}`
      }

      if (error) {
        notif.notify(error, 'error')
        return false
      }

      const email = this.authentication.tabs.forgotPassword.fields.email.trim() || null

      const resp = await api.post('users/reset-password', { email, code, newPassword })

      if (!resp || resp.status !== 201) {
        notif.notify(resp?.data?.message || 'Erreur lors de la réinitialisation.', 'error')
        return false
      }

      notif.notify('Votre mot de passe a été réinitialisé.', 'success')

      this.clearTabFields('forgotPassword')
      this.clearTabFields('resetPassword')
      this.setAuthenticationTab('login')

      return true
    },

    logout(notify = true, redirect = '/auth') {
      const rt = this.refreshToken
      const wasAuthenticated = this.authenticated

      this.authenticated = false
      this.user = {}
      this.token = null
      this.refreshToken = null
      this.twoFactorChallenge = null

      // Le parcours guidé ne doit pas survivre à un changement d'utilisateur
      useGuidedTourStore().reset()
      // Le cache des badges est propre au compte : un autre utilisateur ne doit pas voir celui-ci
      useBadgesStore().reset()

      // Révocation côté serveur — best effort, fire and forget
      // Web : l'API lit et efface le cookie ; mobile : on envoie le refresh token
      if (isCookieAuth() ? wasAuthenticated : rt) {
        api.post('users/logout', isCookieAuth() ? {} : { refreshToken: rt }).catch(() => {})
      }

      if (redirect) {
        router.push(redirect)
      }

      if (notify) {
        notif.clear()
        notif.notify('Vous avez été déconnecté.', 'info')
      }
    },
  },
})
