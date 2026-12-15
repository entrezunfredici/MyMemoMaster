import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const { mockRoute, mockCompleteOAuth } = vi.hoisted(() => ({
  mockRoute: { params: {}, query: {}, meta: {} },
  mockCompleteOAuth: vi.fn(),
}))

vi.mock('vue-router', () => ({ useRoute: () => mockRoute }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ completeOAuth: mockCompleteOAuth }) }))

import OAuthCallbackPage from '@/pages/login/OAuthCallbackPage.vue'

const mountPage = () =>
  mount(OAuthCallbackPage, {
    global: { stubs: { AuthFormLayout: { template: '<div><slot /></div>' }, RouterLink: { template: '<a><slot /></a>' } } },
  })

describe('OAuthCallbackPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockRoute.params = { provider: 'google' }
    mockRoute.query = { code: 'c', state: 's' }
    mockRoute.meta = {}
  })

  afterEach(() => {
    delete window.Capacitor
  })

  it('retour web - termine la connexion', async () => {
    mockCompleteOAuth.mockResolvedValue(true)
    mountPage()
    await flushPromises()
    expect(mockCompleteOAuth).toHaveBeenCalledWith('google', 'c', 's', '/')
  })

  it('retour de l’application ouvert dans un navigateur - explique quoi faire sans consommer le code', async () => {
    mockRoute.meta = { appReturn: true }
    const wrapper = mountPage()
    await flushPromises()
    expect(mockCompleteOAuth).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain("Revenez dans l'application et relancez la connexion.")
  })

  it('retour de l’application reçu par l’application - termine la connexion', async () => {
    window.Capacitor = { isNativePlatform: () => true }
    mockRoute.meta = { appReturn: true }
    mockCompleteOAuth.mockResolvedValue(true)
    mountPage()
    await flushPromises()
    expect(mockCompleteOAuth).toHaveBeenCalledWith('google', 'c', 's', '/')
  })

  it('échec de l’échange - affiche le message d’erreur', async () => {
    mockCompleteOAuth.mockResolvedValue(false)
    const wrapper = mountPage()
    await flushPromises()
    expect(wrapper.text()).toContain('La connexion a échoué. Veuillez réessayer.')
  })
})
