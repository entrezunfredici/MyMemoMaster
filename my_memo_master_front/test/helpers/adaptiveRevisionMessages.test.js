import { describe, it, expect } from 'vitest'
import {
  activityLabel,
  reasonMessage,
  outcomeMessage,
  remainingWorkMessage,
  formatRemaining,
  estimatedMinutes,
  endReasonFor,
} from '@/helpers/adaptiveRevisionMessages'

describe('activityLabel', () => {
  it.each([
    ['MINDMAP', 'Carte mentale'],
    ['LEITNER', 'Révision des cartes'],
    ['EXERCISE', 'Exercices'],
    ['SUMMARY', 'Bilan'],
  ])('activityLabel - %s - %s', (type, expected) => {
    expect(activityLabel(type)).toBe(expected)
  })

  it('activityLabel - type inconnu - libellé neutre plutôt qu’un identifiant technique', () => {
    expect(activityLabel('INCONNU')).toBe('Activité')
    expect(activityLabel(undefined)).toBe('Activité')
  })
})

describe('reasonMessage', () => {
  it('reasonMessage - raisons de la spec §8.1 - phrases en français', () => {
    expect(reasonMessage('INITIAL_LEARNING')).toBe('Vous découvrez ce chapitre : commencez par consulter votre carte mentale.')
    expect(reasonMessage('DUE_CARDS')).toBe('Vous avez des cartes à revoir aujourd’hui : entraînez votre mémoire.')
    expect(reasonMessage('APPLICATION_OR_EXAM')).toBe('Vos connaissances sont suffisamment consolidées pour tenter ces exercices.')
    expect(reasonMessage('TIME_LIMIT')).toBe('Votre créneau est terminé. Votre travail a été enregistré.')
  })

  it('reasonMessage - toutes les raisons que le moteur peut produire - ont un message', () => {
    const codes = [
      'INITIAL_LEARNING', 'DUE_CARDS', 'PRACTICE_DIFFICULTIES', 'PERSISTENT_DIFFICULTY', 'TARGETED_RETRY',
      'APPLICATION_OR_EXAM', 'WEAKNESS_WITHOUT_DUE_CARDS', 'NO_RESOURCE', 'NO_PRIORITY_ACTIVITY',
      'NO_FURTHER_USEFUL_ACTIVITY', 'TIME_LIMIT',
    ]
    for (const code of codes) expect(reasonMessage(code)).not.toBe('')
  })

  it('reasonMessage - code inconnu ou absent - chaîne vide', () => {
    expect(reasonMessage('X')).toBe('')
    expect(reasonMessage(null)).toBe('')
  })
})

describe('outcomeMessage', () => {
  it('outcomeMessage - toutes les issues - un message qui valorise le travail sans promettre la maîtrise', () => {
    for (const outcome of ['completed', 'partial', 'no_activity_needed', 'no_work', 'abandoned']) {
      expect(outcomeMessage(outcome)).not.toBe('')
    }
    expect(outcomeMessage('abandoned')).toContain('conservés')
    expect(outcomeMessage('completed')).not.toMatch(/ma[iî]tris/i)
  })

  it('outcomeMessage - issue absente ou inconnue - chaîne vide', () => {
    expect(outcomeMessage(null)).toBe('')
    expect(outcomeMessage('x')).toBe('')
  })
})

describe('remainingWorkMessage', () => {
  it('cartes et exercices restants - les nomme, accord au pluriel', () => {
    expect(remainingWorkMessage({ cardsRequired: 6, cardsAnswered: 2, exercisesRequired: 1, exercisesDone: 0 })).toBe(
      'Pour valider la séance, il restait : 4 cartes à valider et 1 exercice à terminer.'
    )
    expect(remainingWorkMessage({ cardsRequired: 3, cardsAnswered: 2, exercisesRequired: 0, exercisesDone: 0 })).toBe(
      'Pour valider la séance, il restait : 1 carte à valider.'
    )
  })

  it('rien ne manque, valeurs absentes ou parcours sans exigence - chaîne vide', () => {
    expect(remainingWorkMessage({ cardsRequired: 3, cardsAnswered: 3, exercisesRequired: 1, exercisesDone: 1 })).toBe('')
    expect(remainingWorkMessage({})).toBe('')
    expect(remainingWorkMessage(null)).toBe('')
  })

  it('compteurs incohérents (plus de réponses que d’exigences) - jamais de nombre négatif', () => {
    expect(remainingWorkMessage({ cardsRequired: 2, cardsAnswered: 5 })).toBe('')
  })
})

describe('formatRemaining', () => {
  it.each([
    [0, '0:00'],
    [5, '0:05'],
    [65, '1:05'],
    [1800, '30:00'],
    [5400, '90:00'],
    [59.9, '0:59'],
  ])('formatRemaining - %s s - %s', (seconds, expected) => {
    expect(formatRemaining(seconds)).toBe(expected)
  })

  it('formatRemaining - négatif ou invalide - 0:00', () => {
    expect(formatRemaining(-10)).toBe('0:00')
    expect(formatRemaining(NaN)).toBe('0:00')
    expect(formatRemaining(undefined)).toBe('0:00')
  })
})

describe('estimatedMinutes', () => {
  it('estimatedMinutes - arrondi à la minute, au moins 1', () => {
    expect(estimatedMinutes(600)).toBe(10)
    expect(estimatedMinutes(95)).toBe(2)
    expect(estimatedMinutes(10)).toBe(1)
    expect(estimatedMinutes(0)).toBe(1)
    expect(estimatedMinutes(undefined)).toBe(1)
  })
})

describe('endReasonFor', () => {
  it('endReasonFor - selon la raison du bilan', () => {
    expect(endReasonFor('TIME_LIMIT')).toBe('time_limit')
    expect(endReasonFor('NO_PRIORITY_ACTIVITY')).toBe('no_activity')
    expect(endReasonFor('NO_FURTHER_USEFUL_ACTIVITY')).toBe('user_finished')
    expect(endReasonFor(null)).toBe('user_finished')
  })
})
