import { describe, it, expect } from 'vitest'
import { descendantIds, nextZoneName, parentZoneFor, rectFromPoints, zoneDepth, zoneTree } from '@/helpers/whiteboardZones'

const zone = (id, over = {}) => ({ id, name: id, isDefault: false, parentZoneId: null, zIndex: 0, x: 0, y: 0, width: 100, height: 100, ...over })
const ZONES = [
  zone('main', { name: 'Zone principale', isDefault: true, x: null, y: null, width: null, height: null }),
  zone('big', { x: 0, y: 0, width: 500, height: 500, zIndex: 1 }),
  zone('inner', { x: 50, y: 50, width: 200, height: 200, parentZoneId: 'big', zIndex: 2 }),
  zone('other', { x: 600, y: 0, width: 100, height: 100, zIndex: 3 }),
]

describe('rectFromPoints', () => {
  it('normalise le sens du tracé et arrondit au dixième', () => {
    expect(rectFromPoints({ x: 120.04, y: 80 }, { x: 20, y: 10 })).toEqual({ x: 20, y: 10, width: 100, height: 70 })
  })

  it('un tracé trop petit (clic) ne donne pas de zone', () => {
    expect(rectFromPoints({ x: 0, y: 0 }, { x: 19, y: 300 })).toBeNull()
    expect(rectFromPoints({ x: 0, y: 0 }, { x: 300, y: 5 })).toBeNull()
  })
})

describe('parentZoneFor', () => {
  it('la zone encadrée la plus profonde qui contient entièrement le rectangle', () => {
    expect(parentZoneFor({ x: 60, y: 60, width: 50, height: 50 }, ZONES).id).toBe('inner')
    expect(parentZoneFor({ x: 300, y: 300, width: 50, height: 50 }, ZONES).id).toBe('big')
  })

  it('à cheval sur un bord ou hors de toute zone : premier niveau (jamais la zone par défaut)', () => {
    expect(parentZoneFor({ x: 450, y: 450, width: 100, height: 100 }, ZONES)).toBeNull()
    expect(parentZoneFor({ x: 2000, y: 0, width: 50, height: 50 }, ZONES)).toBeNull()
  })

  it('ignore la zone déplacée et ses descendantes', () => {
    expect(parentZoneFor({ x: 60, y: 60, width: 50, height: 50 }, ZONES, 'inner').id).toBe('big')
    expect(parentZoneFor({ x: 60, y: 60, width: 50, height: 50 }, ZONES, 'big')).toBeNull()
  })
})

describe('descendantIds, zoneDepth, zoneTree', () => {
  it('descendantes et profondeur', () => {
    const extra = [...ZONES, zone('deep', { parentZoneId: 'inner' })]
    expect(descendantIds('big', extra)).toEqual(['inner', 'deep'])
    expect(descendantIds('other', extra)).toEqual([])
    const byId = new Map(extra.map((z) => [z.id, z]))
    expect(zoneDepth(byId.get('deep'), byId)).toBe(2)
  })

  it('ordre de l\'arbre : zone par défaut, puis chaque zone suivie de ses filles', () => {
    expect(zoneTree(ZONES).map(({ zone: z, depth }) => `${z.id}:${depth}`)).toEqual(['main:0', 'big:0', 'inner:1', 'other:0'])
  })
})

describe('nextZoneName', () => {
  it('numérote après les zones encadrées sans reprendre un nom existant', () => {
    expect(nextZoneName([ZONES[0]])).toBe('Zone 1')
    expect(nextZoneName(ZONES)).toBe('Zone 4')
    expect(nextZoneName([...ZONES, zone('x', { name: 'Zone 5' })])).toBe('Zone 6')
  })
})
