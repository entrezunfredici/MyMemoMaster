/**
 * Connexion OAuth (Google, GitHub, Microsoft) dans l'application Android.
 *
 * CHOIX: la page du fournisseur s'ouvre dans un onglet Chrome intégré (Custom Tab, `@capacitor/browser`) et revient
 *        dans l'application par un App Link (`/oauth/callback/<fournisseur>/app`, voir AndroidManifest.xml et
 *        `public/.well-known/assetlinks.json`), reçu par `@capacitor/app`.
 * RAISON: Google refuse la connexion dans une WebView, et une redirection laissée à Chrome terminait la connexion
 *         dans Chrome, sans le `state` gardé par l'application (« La demande de connexion est invalide ou a expiré »).
 */
import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { isNativeApp } from '@/helpers/authMode'

const STATE_KEY = 'oauthState'
const APP_RETURN_PATH = /^\/oauth\/callback\/([a-z]+)\/app\/?$/

// CHOIX: localStorage dans l'application, sessionStorage sur le web
// RAISON: Android peut arrêter l'application pendant que la personne se connecte dans l'onglet Chrome ;
//         au retour, la WebView repart de zéro et le sessionStorage est perdu.
const stateStorage = () => (isNativeApp() ? window.localStorage : window.sessionStorage)

/**
 * Garde le `state` d'une connexion OAuth pour le comparer au retour du fournisseur.
 *
 * @param {string} state - Jeton `state` renvoyé par l'API
 * @throws {Error} Si le navigateur bloque le stockage
 */
export const saveOAuthState = (state) => {
  stateStorage().setItem(STATE_KEY, state)
}

/**
 * Lit puis efface le `state` gardé (usage unique).
 *
 * @returns {string|null} Le state gardé, ou null s'il n'y en a pas ou si le stockage est bloqué
 */
export const takeOAuthState = () => {
  try {
    const storage = stateStorage()
    const state = storage.getItem(STATE_KEY)
    storage.removeItem(STATE_KEY)
    return state
  } catch {
    // Stockage bloqué : aucun state lisible, la connexion sera refusée par l'appelant
    return null
  }
}

/**
 * Ouvre la page d'autorisation du fournisseur : onglet Chrome intégré dans l'application, page courante sur le web.
 *
 * @param {string} url - URL d'autorisation renvoyée par l'API
 * @returns {Promise<void>}
 */
export const openOAuthPage = async (url) => {
  if (isNativeApp()) {
    await Browser.open({ url })
    return
  }
  window.location.assign(url)
}

/**
 * Reconnaît une adresse de retour OAuth de l'application et en extrait la route à ouvrir.
 *
 * @param {string} url - Adresse reçue par l'application (App Link)
 * @returns {{ path: string, query: object }|null} null si l'adresse n'est pas un retour OAuth
 */
export const parseOAuthReturnUrl = (url) => {
  let parsed
  try {
    parsed = new URL(url)
  } catch {
    // Adresse illisible : ce n'est pas un retour OAuth
    return null
  }
  if (parsed.protocol !== 'https:') return null
  const match = APP_RETURN_PATH.exec(parsed.pathname)
  if (!match) return null

  const query = {}
  for (const key of ['code', 'state', 'error']) {
    const value = parsed.searchParams.get(key)
    if (value !== null) query[key] = value
  }
  return { path: `/oauth/callback/${match[1]}/app`, query }
}

/**
 * Dans l'application, écoute les retours OAuth (App Link) et ouvre la page qui termine la connexion.
 * Couvre l'application déjà ouverte (`appUrlOpen`) et celle relancée par le retour (`getLaunchUrl`).
 * Sans effet sur le web.
 *
 * @param {import('vue-router').Router} router - Routeur de l'application
 * @returns {Promise<void>}
 */
export const listenForOAuthReturn = async (router) => {
  if (!isNativeApp()) return

  // CHOIX: un même retour n'est traité qu'une fois
  // RAISON: quand Android relance l'application par l'App Link, la même adresse arrive par `getLaunchUrl` ET par
  //         `appUrlOpen` ; le second traitement trouvait le `state` déjà consommé par le premier (connexion réussie)
  //         et affichait « La demande de connexion est invalide ou a expiré ».
  let lastHandledUrl = null
  const openReturn = (url) => {
    if (url === lastHandledUrl) return
    const target = parseOAuthReturnUrl(url)
    if (!target) return
    lastHandledUrl = url
    router.replace(target)
  }

  await App.addListener('appUrlOpen', ({ url }) => openReturn(url))
  const launch = await App.getLaunchUrl()
  if (launch?.url) openReturn(launch.url)
}
