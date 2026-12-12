/**
 * Mode de session du client.
 *
 * CHOIX: sur le web, le refresh token vit dans un cookie `httpOnly` posé par l'API et le jeton d'accès
 *        reste en mémoire ; dans l'application Android (WebView Capacitor), on garde le stockage local
 *        RAISON: la WebView est sur `https://localhost`, cross-site avec l'API : un cookie y serait traité
 *        comme tiers et bloqué (voir DECISIONS 2026-12-12).
 */

/**
 * Indique si l'application tourne dans l'application native (Capacitor).
 *
 * @returns {boolean} true dans la WebView Android
 */
export const isNativeApp = () => window.Capacitor?.isNativePlatform?.() === true

/**
 * Indique si la session passe par le cookie httpOnly (front web uniquement).
 *
 * @returns {boolean} true sur le web, false dans l'application native
 */
export const isCookieAuth = () => !isNativeApp()
