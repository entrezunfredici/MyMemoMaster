const {
  COOKIE_NAME,
  isCookieMode,
  readRefreshCookie,
  setRefreshCookie,
  clearRefreshCookie,
  sendSession
} = require('../../helpers/authCookie')

const makeRes = () => {
  const res = { cookie: jest.fn(), clearCookie: jest.fn(), send: jest.fn() }
  res.status = jest.fn().mockReturnValue(res)
  return res
}

describe('authCookie', () => {
  const OLD_ENV = { ...process.env }
  afterEach(() => {
    process.env = { ...OLD_ENV }
  })

  describe('isCookieMode', () => {
    it('isCookieMode - en-tête X-Auth-Mode: cookie - retourne true', () => {
      expect(isCookieMode({ headers: { 'x-auth-mode': 'cookie' } })).toBe(true)
    })
    it('isCookieMode - en-tête absent ou autre valeur - retourne false', () => {
      expect(isCookieMode({ headers: {} })).toBe(false)
      expect(isCookieMode({ headers: { 'x-auth-mode': 'token' } })).toBe(false)
    })
  })

  describe('readRefreshCookie', () => {
    it('readRefreshCookie - cookie parmi d\'autres - retourne sa valeur', () => {
      expect(readRefreshCookie({ headers: { cookie: `a=1; ${COOKIE_NAME}=abc%20def; b=2` } })).toBe('abc def')
    })
    it('readRefreshCookie - cookie absent - retourne null', () => {
      expect(readRefreshCookie({ headers: { cookie: 'a=1' } })).toBeNull()
      expect(readRefreshCookie({ headers: {} })).toBeNull()
    })
    it('readRefreshCookie - encodage invalide - retourne null sans lever', () => {
      expect(readRefreshCookie({ headers: { cookie: `${COOKIE_NAME}=%E0%A4%A` } })).toBeNull()
    })
  })

  describe('setRefreshCookie', () => {
    it('setRefreshCookie - production - httpOnly, secure, SameSite=lax, durée de AUTH_REFRESH_TOKEN_EXPIRES_DAYS', () => {
      process.env.NODE_ENV = 'production'
      process.env.ENVIRONMENT = 'prod'
      process.env.AUTH_REFRESH_TOKEN_EXPIRES_DAYS = '2'
      delete process.env.AUTH_COOKIE_SECURE
      const res = makeRes()
      setRefreshCookie(res, 'tok')
      expect(res.cookie).toHaveBeenCalledWith(
        COOKIE_NAME,
        'tok',
        expect.objectContaining({
          httpOnly: true,
          secure: true,
          sameSite: 'lax',
          path: '/api/v1/users',
          maxAge: 2 * 24 * 60 * 60 * 1000
        })
      )
    })
    it('setRefreshCookie - ENVIRONMENT=dev - cookie non secure (http://localhost)', () => {
      process.env.NODE_ENV = 'development'
      process.env.ENVIRONMENT = 'dev'
      delete process.env.AUTH_COOKIE_SECURE
      const res = makeRes()
      setRefreshCookie(res, 'tok')
      expect(res.cookie.mock.calls[0][2].secure).toBe(false)
    })
    it('setRefreshCookie - AUTH_COOKIE_DOMAIN défini - domaine transmis', () => {
      process.env.AUTH_COOKIE_DOMAIN = '.my-memo-master.com'
      const res = makeRes()
      setRefreshCookie(res, 'tok')
      expect(res.cookie.mock.calls[0][2].domain).toBe('.my-memo-master.com')
    })
  })

  describe('clearRefreshCookie', () => {
    it('clearRefreshCookie - efface avec les mêmes attributs de chemin', () => {
      const res = makeRes()
      clearRefreshCookie(res)
      expect(res.clearCookie).toHaveBeenCalledWith(COOKIE_NAME, expect.objectContaining({ path: '/api/v1/users', httpOnly: true }))
    })
  })

  describe('sendSession', () => {
    it('sendSession - mode par défaut - corps complet, aucun cookie', () => {
      const res = makeRes()
      sendSession({ headers: {} }, res, { token: 't', refreshToken: 'r' })
      expect(res.send).toHaveBeenCalledWith({ token: 't', refreshToken: 'r' })
      expect(res.cookie).not.toHaveBeenCalled()
    })
    it('sendSession - mode cookie - refresh token dans le cookie, hors du corps', () => {
      const res = makeRes()
      sendSession({ headers: { 'x-auth-mode': 'cookie' } }, res, { token: 't', refreshToken: 'r' })
      expect(res.cookie).toHaveBeenCalledWith(COOKIE_NAME, 'r', expect.any(Object))
      expect(res.send).toHaveBeenCalledWith({ token: 't' })
    })
  })
})
