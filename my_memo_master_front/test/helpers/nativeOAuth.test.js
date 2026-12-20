import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const { mockAddListener, mockGetLaunchUrl, mockBrowserOpen } = vi.hoisted(() => ({
  mockAddListener: vi.fn(),
  mockGetLaunchUrl: vi.fn(),
  mockBrowserOpen: vi.fn(),
}))

vi.mock('@capacitor/app', () => ({ App: { addListener: mockAddListener, getLaunchUrl: mockGetLaunchUrl } }))
vi.mock('@capacitor/browser', () => ({ Browser: { open: mockBrowserOpen } }))

import {
  saveOAuthState,
  takeOAuthState,
  openOAuthPage,
  parseOAuthReturnUrl,
  listenForOAuthReturn,
} from '@/helpers/nativeOAuth'

const RETURN_URL = 'https://app.my-memo-master.com/oauth/callback/google/app?code=c1&state=s1&scope=email'

const setNative = (native) => {
  window.Capacitor = native ? { isNativePlatform: () => true } : undefined
}

describe('nativeOAuth', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    localStorage.clear()
    setNative(false)
  })

  afterEach(() => {
    delete window.Capacitor
  })

  describe('saveOAuthState / takeOAuthState', () => {
    it('web - garde le state en sessionStorage', () => {
      saveOAuthState('st')
      expect(sessionStorage.getItem('oauthState')).toBe('st')
      expect(localStorage.getItem('oauthState')).toBeNull()
    })

    it('application - garde le state en localStorage (survit à un redémarrage de la WebView)', () => {
      setNative(true)
      saveOAuthState('st')
      expect(localStorage.getItem('oauthState')).toBe('st')
      expect(sessionStorage.getItem('oauthState')).toBeNull()
    })

    it('takeOAuthState - usage unique - le second appel retourne null', () => {
      setNative(true)
      saveOAuthState('st')
      expect(takeOAuthState()).toBe('st')
      expect(takeOAuthState()).toBeNull()
    })

    it('takeOAuthState - rien de gardé - retourne null', () => {
      expect(takeOAuthState()).toBeNull()
    })
  })

  describe('openOAuthPage', () => {
    it('application - ouvre un onglet Chrome intégré', async () => {
      setNative(true)
      await openOAuthPage('https://idp.test/auth')
      expect(mockBrowserOpen).toHaveBeenCalledWith({ url: 'https://idp.test/auth' })
    })

    it('web - redirige la page courante', async () => {
      const originalLocation = window.location
      const assign = vi.fn()
      Object.defineProperty(window, 'location', { configurable: true, value: { assign } })
      try {
        await openOAuthPage('https://idp.test/auth')
      } finally {
        Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
      }
      expect(assign).toHaveBeenCalledWith('https://idp.test/auth')
      expect(mockBrowserOpen).not.toHaveBeenCalled()
    })
  })

  describe('parseOAuthReturnUrl', () => {
    it('retour valide - route de l’application avec code et state seulement', () => {
      expect(parseOAuthReturnUrl(RETURN_URL)).toEqual({
        path: '/oauth/callback/google/app',
        query: { code: 'c1', state: 's1' },
      })
    })

    it('refus du fournisseur - garde le paramètre error', () => {
      expect(parseOAuthReturnUrl('https://app.my-memo-master.com/oauth/callback/github/app?error=access_denied')).toEqual({
        path: '/oauth/callback/github/app',
        query: { error: 'access_denied' },
      })
    })

    it('retour web (sans /app) - ignoré', () => {
      expect(parseOAuthReturnUrl('https://app.my-memo-master.com/oauth/callback/google?code=c')).toBeNull()
    })

    it('autre schéma que https - ignoré', () => {
      expect(parseOAuthReturnUrl('mymemomaster://oauth/callback/google/app?code=c')).toBeNull()
    })

    it('adresse illisible - ignorée', () => {
      expect(parseOAuthReturnUrl('pas une url')).toBeNull()
    })
  })

  describe('listenForOAuthReturn', () => {
    it('web - n’écoute rien', async () => {
      const router = { replace: vi.fn() }
      await listenForOAuthReturn(router)
      expect(mockAddListener).not.toHaveBeenCalled()
    })

    it('application ouverte - le retour reçu ouvre la page de fin de connexion', async () => {
      setNative(true)
      mockGetLaunchUrl.mockResolvedValue(undefined)
      const router = { replace: vi.fn() }
      await listenForOAuthReturn(router)

      const [event, handler] = mockAddListener.mock.calls[0]
      expect(event).toBe('appUrlOpen')
      handler({ url: RETURN_URL })
      expect(router.replace).toHaveBeenCalledWith({
        path: '/oauth/callback/google/app',
        query: { code: 'c1', state: 's1' },
      })
    })

    it('application relancée par le retour - utilise l’adresse de lancement', async () => {
      setNative(true)
      mockGetLaunchUrl.mockResolvedValue({ url: RETURN_URL })
      const router = { replace: vi.fn() }
      await listenForOAuthReturn(router)
      expect(router.replace).toHaveBeenCalledTimes(1)
    })

    it('même retour reçu par le lancement ET par appUrlOpen - traité une seule fois', async () => {
      setNative(true)
      mockGetLaunchUrl.mockResolvedValue({ url: RETURN_URL })
      const router = { replace: vi.fn() }
      await listenForOAuthReturn(router)
      mockAddListener.mock.calls[0][1]({ url: RETURN_URL })
      expect(router.replace).toHaveBeenCalledTimes(1)
    })

    it('nouveau retour (autre code) - traité', async () => {
      setNative(true)
      mockGetLaunchUrl.mockResolvedValue({ url: RETURN_URL })
      const router = { replace: vi.fn() }
      await listenForOAuthReturn(router)
      mockAddListener.mock.calls[0][1]({ url: RETURN_URL.replace('code=c1', 'code=c2') })
      expect(router.replace).toHaveBeenCalledTimes(2)
    })

    it('adresse sans rapport - aucune navigation', async () => {
      setNative(true)
      mockGetLaunchUrl.mockResolvedValue({ url: 'https://app.my-memo-master.com/flashcards' })
      const router = { replace: vi.fn() }
      await listenForOAuthReturn(router)
      mockAddListener.mock.calls[0][1]({ url: 'https://autre.test/' })
      expect(router.replace).not.toHaveBeenCalled()
    })
  })
})
