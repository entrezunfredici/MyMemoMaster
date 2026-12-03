// Contrat entre la navigation du parcours de révision adaptative et le routeur (C-07.08) : chaque destination calculée par
// routeForActivity doit correspondre à une route enregistrée, avec les paramètres que la route attend.
import { describe, it, expect, vi } from 'vitest'

// routes.js importe l'API : mêmes neutralisations que router.guard.test.js
vi.mock('@/helpers/api', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() } }))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn(), clear: vi.fn() } }))
vi.mock('@/config', () => ({ VITE_APP_NAME: 'Test' }))

import routes from '@/router/routes'
import { routeForActivity, GUIDED_SUMMARY_ROUTE } from '@/helpers/adaptiveRevisionRoutes'

const byName = (name) => routes.find((route) => route.name === name)
const paramsOf = (path) => [...path.matchAll(/:(\w+)/g)].map((match) => match[1])

describe('routes du parcours de révision adaptative', () => {
  it.each(['guided-revision-start', 'guided-revision'])('%s - enregistrée, privée, avec un titre', (name) => {
    const route = byName(name)
    expect(route).toBeDefined()
    expect(route.meta.private).toBe(true)
    expect(route.meta.title).toBeTruthy()
    expect(typeof route.component).toBe('function')
  })

  it('le bilan pointe vers la route enregistrée (plus de repli sur la liste des tâches)', () => {
    expect(GUIDED_SUMMARY_ROUTE).toBe('guided-revision')
    expect(byName(GUIDED_SUMMARY_ROUTE).path).toBe('/guided-revision/:runId')
  })

  it('la préparation est déclarée avant l’accueil du parcours (« start » ne doit pas être lu comme un identifiant)', () => {
    const names = routes.map((route) => route.name)
    expect(names.indexOf('guided-revision-start')).toBeLessThan(names.indexOf('guided-revision'))
  })

  it.each([
    [{ type: 'LEITNER', stepId: 4, resourceId: 9 }],
    [{ type: 'TARGETED_RECALL', stepId: 4, resourceId: 9 }],
    [{ type: 'MINDMAP', stepId: 4, resourceId: 9 }],
    [{ type: 'REMEDIATION', stepId: 4, resourceId: 9 }],
    [{ type: 'EXERCISE', stepId: 4, resourceId: 9 }],
    [{ type: 'SUMMARY', stepId: 4, resourceId: null }],
  ])('routeForActivity(%j) - route existante dont les paramètres sont fournis', (activity) => {
    const location = routeForActivity(activity, 12)
    const route = byName(location.name)
    expect(route).toBeDefined()
    expect(paramsOf(route.path).sort()).toEqual(Object.keys(location.params || {}).sort())
  })
})
