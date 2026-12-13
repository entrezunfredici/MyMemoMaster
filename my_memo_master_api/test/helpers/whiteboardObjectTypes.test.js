const {
  isKnownType,
  validatePayload,
  validateStyle,
  validateGeometry,
  assertCanNest
} = require('../../helpers/whiteboard/objectTypes')

const code = (fn) => {
  try {
    fn()
  } catch (error) {
    return error.code
  }
  return null
}

describe('objectTypes - types', () => {
  it('isKnownType - types du registre - true ; inconnu ou hérité de Object - false', () => {
    expect(['stroke', 'shape', 'text', 'sticky', 'mindmap'].every(isKnownType)).toBe(true)
    expect(isKnownType('video')).toBe(false)
    expect(isKnownType('constructor')).toBe(false)
  })
})

describe('objectTypes - validatePayload', () => {
  it('stroke - points valides - accepté', () => {
    expect(code(() => validatePayload('stroke', { points: [0, 0, 5, 5, 10, 3] }))).toBeNull()
  })

  it('stroke - nombre impair de coordonnées - refusé', () => {
    expect(code(() => validatePayload('stroke', { points: [0, 0, 5] }))).toBe('invalid')
  })

  it('stroke - coordonnée non finie ou hors limites - refusé', () => {
    expect(code(() => validatePayload('stroke', { points: [0, 0, null, 1] }))).toBe('invalid')
    expect(code(() => validatePayload('stroke', { points: [0, 0, 1e9, 1] }))).toBe('invalid')
  })

  it('stroke - plus de 5000 points - refusé', () => {
    expect(code(() => validatePayload('stroke', { points: new Array(10002).fill(1) }))).toBe('invalid')
  })

  it('stroke - pression : une valeur par point entre 0 et 1', () => {
    expect(code(() => validatePayload('stroke', { points: [0, 0, 1, 1], pressures: [0.2, 0.9] }))).toBeNull()
    expect(code(() => validatePayload('stroke', { points: [0, 0, 1, 1], pressures: [0.2] }))).toBe('invalid')
    expect(code(() => validatePayload('stroke', { points: [0, 0, 1, 1], pressures: [0.2, 3] }))).toBe('invalid')
  })

  it('shape - ligne ou polygone sans assez de points - refusé', () => {
    expect(code(() => validatePayload('shape', { kind: 'rectangle' }))).toBeNull()
    expect(code(() => validatePayload('shape', { kind: 'polygon', points: [0, 0, 1, 1] }))).toBe('invalid')
    expect(code(() => validatePayload('shape', { kind: 'triangle' }))).toBe('invalid')
  })

  it('text, sticky, mindmap - schémas respectés', () => {
    expect(code(() => validatePayload('text', { source: 'F = ma' }))).toBeNull()
    expect(code(() => validatePayload('text', { source: 42 }))).toBe('invalid')
    expect(code(() => validatePayload('sticky', { text: 'x'.repeat(2001) }))).toBe('invalid')
    expect(code(() => validatePayload('mindmap', { idMindMap: 3 }))).toBeNull()
    expect(code(() => validatePayload('mindmap', { idMindMap: '3' }))).toBe('invalid')
  })

  it('type inconnu ou payload qui n\'est pas un objet - refusé', () => {
    expect(code(() => validatePayload('video', {}))).toBe('invalid')
    expect(code(() => validatePayload('text', []))).toBe('invalid')
    expect(code(() => validatePayload('text', null))).toBe('invalid')
  })

  it('payload de plus de 256 Ko - refusé', () => {
    expect(code(() => validatePayload('text', { source: 'a'.repeat(20000), extra: 'b'.repeat(300000) }))).toBe('invalid')
  })
})

describe('objectTypes - validateStyle', () => {
  it('style valide - accepté', () => {
    expect(code(() => validateStyle({ color: '#1e293b', width: 3, opacity: 0.8, fillColor: null }))).toBeNull()
    expect(code(() => validateStyle({}))).toBeNull()
  })

  it('clé inconnue - refusée (le style ne stocke pas autre chose)', () => {
    expect(code(() => validateStyle({ onclick: 'alert(1)' }))).toBe('invalid')
  })

  it('couleur, épaisseur ou opacité hors format - refusées', () => {
    expect(code(() => validateStyle({ color: 'red' }))).toBe('invalid')
    expect(code(() => validateStyle({ width: 0 }))).toBe('invalid')
    expect(code(() => validateStyle({ opacity: 2 }))).toBe('invalid')
    expect(code(() => validateStyle('rouge'))).toBe('invalid')
  })
})

describe('objectTypes - validateGeometry', () => {
  it('valeurs correctes, négatives pour x et y comprises - acceptées', () => {
    expect(code(() => validateGeometry({ x: -320, y: 160, width: 420, height: 120, rotation: 45, zIndex: 10 }))).toBeNull()
  })

  it('NaN, Infinity, chaîne, hors limites, taille négative, zIndex décimal - refusés', () => {
    expect(code(() => validateGeometry({ x: NaN }))).toBe('invalid')
    expect(code(() => validateGeometry({ x: Infinity }))).toBe('invalid')
    expect(code(() => validateGeometry({ x: '3' }))).toBe('invalid')
    expect(code(() => validateGeometry({ x: 1e8 }))).toBe('invalid')
    expect(code(() => validateGeometry({ width: -1 }))).toBe('invalid')
    expect(code(() => validateGeometry({ zIndex: 1.5 }))).toBe('invalid')
  })

  it('champ qui n\'est pas de la géométrie - refusé', () => {
    expect(code(() => validateGeometry({ version: 99 }))).toBe('invalid')
  })
})

describe('objectTypes - assertCanNest', () => {
  it('trait dans un texte ou une carte mentale - permis', () => {
    expect(code(() => assertCanNest('stroke', 'text'))).toBeNull()
    expect(code(() => assertCanNest('stroke', 'mindmap'))).toBeNull()
  })

  it('trait dans un trait, ou texte dans un texte - refusé', () => {
    expect(code(() => assertCanNest('stroke', 'stroke'))).toBe('invalid')
    expect(code(() => assertCanNest('text', 'text'))).toBe('invalid')
  })
})
