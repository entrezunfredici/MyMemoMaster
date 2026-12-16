import { describe, it, expect } from 'vitest'
import { classRightActions, classRightLevel, classRightOptions } from '@/helpers/whiteboardClassRights'

describe('classRightLevel', () => {
  it('sans règle - zone racine : consultation ; zone imbriquée : héritage', () => {
    expect(classRightLevel(null, true)).toBe('read')
    expect(classRightLevel(null, false)).toBe('inherit')
  })

  it('reconnaît les niveaux quel que soit l\'ordre des actions', () => {
    expect(classRightLevel(['read'], false)).toBe('read')
    expect(classRightLevel(['create', 'read'], true)).toBe('draw')
    expect(classRightLevel(['delete', 'transform', 'edit_content', 'create', 'read'], true)).toBe('edit')
  })

  it('une règle posée autrement (par l\'API) est un réglage personnalisé', () => {
    expect(classRightLevel(['read', 'edit_content'], true)).toBe('custom')
  })
})

describe('classRightActions', () => {
  it('donne les actions de chaque niveau', () => {
    expect(classRightActions('draw', true)).toEqual(['read', 'create'])
    expect(classRightActions('edit', false)).toEqual(['read', 'create', 'edit_content', 'transform', 'delete'])
    expect(classRightActions('read', false)).toEqual(['read'])
  })

  it('retire la règle pour « consulter » sur une zone racine et pour « hériter »', () => {
    expect(classRightActions('read', true)).toBeNull()
    expect(classRightActions('inherit', false)).toBeNull()
  })

  it('niveau inconnu - lève une erreur', () => {
    expect(() => classRightActions('custom', true)).toThrow('Niveau de droit inconnu')
  })
})

describe('classRightOptions', () => {
  it('« Comme la zone parente » seulement pour une zone imbriquée', () => {
    expect(classRightOptions(true).map((o) => o.value)).toEqual(['read', 'draw', 'edit'])
    expect(classRightOptions(false).map((o) => o.value)).toEqual(['inherit', 'read', 'draw', 'edit'])
  })
})
