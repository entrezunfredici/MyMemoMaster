import { describe, it, expect } from 'vitest'
import {
  MAX_STROKE_POINTS,
  eraseFromPoints,
  pointsToPath,
  simplifyPoints,
  strokeAbsolutePoints,
  strokeHit,
  toStrokeShape,
} from '@/helpers/whiteboardGeometry'

describe('whiteboardGeometry', () => {
  describe('simplifyPoints', () => {
    it('garde les extrémités et supprime les points trop proches', () => {
      const raw = [0, 0, 0.2, 0.2, 0.4, 0.4, 10, 10, 10.1, 10.1, 20, 20]
      expect(simplifyPoints(raw)).toEqual([0, 0, 10, 10, 20, 20])
    })

    it('ne touche pas un tracé de deux points', () => {
      expect(simplifyPoints([1, 1, 1.1, 1.1])).toEqual([1, 1, 1.1, 1.1])
    })

    it("respecte la limite de l'API sur un très long tracé", () => {
      const raw = []
      for (let i = 0; i < MAX_STROKE_POINTS * 3; i += 1) raw.push(i * 2, 0)
      const out = simplifyPoints(raw)
      expect(out.length / 2).toBeLessThanOrEqual(MAX_STROKE_POINTS + 1)
      expect(out.slice(-2)).toEqual([raw.at(-2), raw.at(-1)])
    })
  })

  describe('toStrokeShape', () => {
    it('calcule la boîte englobante et des points relatifs', () => {
      const { geometry, points } = toStrokeShape([100, 50, 130, 60, 110, 90])
      expect(geometry).toEqual({ x: 100, y: 50, width: 30, height: 40 })
      expect(points).toEqual([0, 0, 30, 10, 10, 40])
    })

    it('double un point isolé (un clic) pour respecter le minimum de 2 points', () => {
      const { geometry, points } = toStrokeShape([5, 7])
      expect(points).toEqual([0, 0, 0, 0])
      expect(geometry).toMatchObject({ x: 5, y: 7, width: 0, height: 0 })
    })

    it('accepte des coordonnées négatives', () => {
      const { geometry, points } = toStrokeShape([-10, -20, 0, 0])
      expect(geometry).toMatchObject({ x: -10, y: -20, width: 10, height: 20 })
      expect(points).toEqual([0, 0, 10, 20])
    })
  })

  describe('pointsToPath', () => {
    it('renvoie une chaîne vide sans segment', () => {
      expect(pointsToPath([1, 1])).toBe('')
    })
    it('trace une ligne droite pour deux points', () => {
      expect(pointsToPath([0, 0, 10, 10])).toBe('M 0 0 L 10 10')
    })
    it('adoucit un tracé de plus de deux points', () => {
      expect(pointsToPath([0, 0, 10, 0, 10, 10])).toBe('M 0 0 Q 10 0 10 5 L 10 10')
    })
  })

  describe('strokeHit', () => {
    const stroke = { x: 100, y: 100, width: 100, height: 0, style: { width: 4 }, payload: { points: [0, 0, 100, 0] } }
    it('touche un trait sous le pointeur', () => {
      expect(strokeHit(stroke, 150, 103)).toBe(true)
    })
    it('ne touche pas un trait éloigné', () => {
      expect(strokeHit(stroke, 150, 140)).toBe(false)
      expect(strokeHit(stroke, 400, 100)).toBe(false)
    })
  })

  describe('strokeAbsolutePoints', () => {
    it('remet les points relatifs dans le plan (inverse de toStrokeShape)', () => {
      const { geometry, points } = toStrokeShape([10, 20, 40, 60])
      expect(strokeAbsolutePoints({ ...geometry, payload: { points } })).toEqual([10, 20, 40, 60])
    })
  })

  describe('eraseFromPoints', () => {
    const line = [0, 0, 100, 0]
    it('ne change rien si la gomme ne touche pas le tracé', () => {
      expect(eraseFromPoints(line, 50, 30, 10)).toEqual({ changed: false, pieces: [line] })
    })
    it('coupe un trait en deux morceaux aux bords de la gomme', () => {
      const { changed, pieces } = eraseFromPoints(line, 50, 0, 10)
      expect(changed).toBe(true)
      expect(pieces).toEqual([
        [0, 0, 40, 0],
        [60, 0, 100, 0],
      ])
    })
    it('raccourcit un trait gommé à une extrémité', () => {
      expect(eraseFromPoints(line, 100, 0, 10).pieces).toEqual([[0, 0, 90, 0]])
    })
    it('supprime un trait entièrement couvert', () => {
      expect(eraseFromPoints([45, 0, 55, 0], 50, 0, 10)).toEqual({ changed: true, pieces: [] })
    })
    it('supprime un point rond sous la gomme', () => {
      expect(eraseFromPoints([50, 0, 50, 0], 52, 0, 10)).toEqual({ changed: true, pieces: [] })
    })
    it('garde les sommets hors de la gomme sur un tracé à plusieurs segments', () => {
      const { pieces } = eraseFromPoints([0, 0, 50, 0, 50, 50, 100, 50], 50, 25, 5)
      expect(pieces).toEqual([
        [0, 0, 50, 0, 50, 20],
        [50, 30, 50, 50, 100, 50],
      ])
    })
  })
})
