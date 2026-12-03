import { describe, it, expect } from 'vitest'
import {
  GUIDED_ACTIVITY,
  GUIDED_SUMMARY_ROUTE,
  parseGuidedQuery,
  guidedQuery,
  routeForActivity,
} from '@/helpers/adaptiveRevisionRoutes'

describe('parseGuidedQuery', () => {
  it('parseGuidedQuery - run et step valides - retourne les identifiants numériques', () => {
    expect(parseGuidedQuery({ run: '12', step: '34' })).toEqual({ runId: 12, stepId: 34 })
  })

  it('parseGuidedQuery - valeurs déjà numériques - acceptées', () => {
    expect(parseGuidedQuery({ run: 3, step: 4 })).toEqual({ runId: 3, stepId: 4 })
  })

  it('parseGuidedQuery - paramètre répété dans l’URL - retient la première valeur', () => {
    expect(parseGuidedQuery({ run: ['5', '6'], step: '7' })).toEqual({ runId: 5, stepId: 7 })
  })

  it.each([
    [undefined],
    [null],
    [{}],
    [{ run: '1' }],
    [{ step: '1' }],
    [{ run: '0', step: '1' }],
    [{ run: '-3', step: '1' }],
    [{ run: 'abc', step: '1' }],
    [{ run: '1.5', step: '1' }],
    [{ run: '1', step: '' }],
    [{ run: '12abc', step: '1' }],
  ])('parseGuidedQuery - %j - mode libre (null)', (query) => {
    expect(parseGuidedQuery(query)).toBeNull()
  })
})

describe('guidedQuery', () => {
  it('guidedQuery - retourne des chaînes utilisables dans une URL', () => {
    expect(guidedQuery(12, 34)).toEqual({ run: '12', step: '34' })
  })
})

describe('routeForActivity', () => {
  const activity = (type, resourceId = 9, stepId = 4) => ({ type, stepId, resourceId })

  it('routeForActivity - bloc Leitner - session de flashcards du système', () => {
    expect(routeForActivity(activity(GUIDED_ACTIVITY.LEITNER, 9), 2)).toEqual({
      name: 'flashcardssession',
      params: { systemId: '9' },
      query: { run: '2', step: '4' },
    })
  })

  it('routeForActivity - rappel ciblé - même écran que le bloc Leitner', () => {
    expect(routeForActivity(activity(GUIDED_ACTIVITY.TARGETED_RECALL, 9), 2).name).toBe('flashcardssession')
  })

  it.each([GUIDED_ACTIVITY.MINDMAP, GUIDED_ACTIVITY.REMEDIATION])('routeForActivity - %s - ouverture directe de la carte', (type) => {
    expect(routeForActivity(activity(type, 5), 2)).toEqual({
      name: 'mindmaps',
      query: { run: '2', step: '4', open: '5' },
    })
  })

  it('routeForActivity - exercice - détail de la série liée', () => {
    expect(routeForActivity(activity(GUIDED_ACTIVITY.EXERCISE, 8), 2)).toEqual({
      name: 'exercise-detail',
      params: { id: '8' },
      query: { run: '2', step: '4' },
    })
  })

  it('routeForActivity - bilan - route du bilan sans ressource ni étape', () => {
    expect(routeForActivity({ type: GUIDED_ACTIVITY.SUMMARY, stepId: 4, resourceId: null }, 2)).toEqual({
      name: GUIDED_SUMMARY_ROUTE,
      params: { runId: '2' },
    })
  })

  it('routeForActivity - activité absente, parcours absent ou type inconnu - null', () => {
    expect(routeForActivity(null, 2)).toBeNull()
    expect(routeForActivity(undefined, 2)).toBeNull()
    expect(routeForActivity(activity(GUIDED_ACTIVITY.LEITNER), 0)).toBeNull()
    expect(routeForActivity(activity('INCONNU'), 2)).toBeNull()
  })

  it('routeForActivity - ressource ou étape manquante - null plutôt qu’une route cassée', () => {
    expect(routeForActivity({ type: GUIDED_ACTIVITY.LEITNER, stepId: 4, resourceId: null }, 2)).toBeNull()
    expect(routeForActivity({ type: GUIDED_ACTIVITY.EXERCISE, stepId: null, resourceId: 8 }, 2)).toBeNull()
  })
})
