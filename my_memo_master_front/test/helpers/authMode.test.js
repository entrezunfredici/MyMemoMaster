import { describe, it, expect, afterEach } from 'vitest'
import { isNativeApp, isCookieAuth } from '@/helpers/authMode'

describe('authMode', () => {
  afterEach(() => {
    delete window.Capacitor
  })

  it('isCookieAuth - navigateur (pas de Capacitor) - session par cookie', () => {
    expect(isNativeApp()).toBe(false)
    expect(isCookieAuth()).toBe(true)
  })

  it('isCookieAuth - WebView Capacitor native - stockage local, pas de cookie', () => {
    window.Capacitor = { isNativePlatform: () => true }
    expect(isNativeApp()).toBe(true)
    expect(isCookieAuth()).toBe(false)
  })

  it('isCookieAuth - Capacitor chargé mais plateforme web - session par cookie', () => {
    window.Capacitor = { isNativePlatform: () => false }
    expect(isCookieAuth()).toBe(true)
  })
})
