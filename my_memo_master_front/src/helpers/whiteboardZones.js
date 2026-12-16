// Calculs sur les zones d'un tableau (sans Konva ni API) : rectangle tracé, zone parente, nom par défaut, arbre.

// Plus petite zone acceptée, en unités du plan : en dessous, on considère que c'était un clic, pas un tracé
export const MIN_ZONE_SIZE = 20

const round = (value) => Math.round(value * 10) / 10

/**
 * Rectangle tracé entre deux points, quel que soit le sens du tracé.
 *
 * @param {{x: number, y: number}} start
 * @param {{x: number, y: number}} end
 * @returns {{x: number, y: number, width: number, height: number}|null} null si trop petit pour être une zone
 */
export function rectFromPoints(start, end) {
  const width = Math.abs(end.x - start.x)
  const height = Math.abs(end.y - start.y)
  if (width < MIN_ZONE_SIZE || height < MIN_ZONE_SIZE) return null
  return { x: round(Math.min(start.x, end.x)), y: round(Math.min(start.y, end.y)), width: round(width), height: round(height) }
}

const isFramed = (zone) => !zone.isDefault && zone.width != null

const contains = (outer, inner) =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height

/**
 * Profondeur d'une zone (0 = premier niveau).
 *
 * @param {Object} zone
 * @param {Map<string, Object>} zonesById
 * @returns {number}
 */
export function zoneDepth(zone, zonesById) {
  let depth = 0
  for (let z = zone; z?.parentZoneId; z = zonesById.get(z.parentZoneId)) depth += 1
  return depth
}

/**
 * Zone parente d'un nouveau rectangle : la zone encadrée la plus profonde qui le contient entièrement.
 *
 * @param {{x: number, y: number, width: number, height: number}} rect
 * @param {Object[]} zones
 * @param {string|null} [excludeId] - zone à ignorer avec ses descendantes (zone que l'on déplace)
 * @returns {Object|null} la zone parente, ou null pour une zone de premier niveau
 */
export function parentZoneFor(rect, zones, excludeId = null) {
  const zonesById = new Map(zones.map((zone) => [zone.id, zone]))
  const excluded = excludeId ? new Set([excludeId, ...descendantIds(excludeId, zones)]) : new Set()
  const candidates = zones
    .filter((zone) => isFramed(zone) && !excluded.has(zone.id) && contains(zone, rect))
    .sort((a, b) => zoneDepth(b, zonesById) - zoneDepth(a, zonesById) || b.zIndex - a.zIndex)
  return candidates[0] ?? null
}

/**
 * Identifiants des zones filles, petites-filles… d'une zone.
 *
 * @param {string} zoneId
 * @param {Object[]} zones
 * @returns {string[]}
 */
export function descendantIds(zoneId, zones) {
  const found = []
  const walk = (parentId) => {
    for (const zone of zones) {
      if (zone.parentZoneId === parentId) {
        found.push(zone.id)
        walk(zone.id)
      }
    }
  }
  walk(zoneId)
  return found
}

/**
 * Nom proposé pour une nouvelle zone : « Zone 1 », « Zone 2 »… sans reprendre un nom existant.
 *
 * @param {Object[]} zones
 * @returns {string}
 */
export function nextZoneName(zones) {
  const names = new Set(zones.map((zone) => zone.name))
  let index = zones.filter(isFramed).length + 1
  while (names.has(`Zone ${index}`)) index += 1
  return `Zone ${index}`
}

/**
 * Zones dans l'ordre de l'arbre (la zone par défaut d'abord, puis chaque zone suivie de ses filles), avec leur
 * profondeur.
 *
 * @param {Object[]} zones
 * @returns {Array<{zone: Object, depth: number}>}
 */
export function zoneTree(zones) {
  const children = new Map()
  for (const zone of zones) {
    const key = zone.parentZoneId ?? null
    children.set(key, [...(children.get(key) || []), zone])
  }
  const byRank = (a, b) =>
    Number(b.isDefault) - Number(a.isDefault) || a.zIndex - b.zIndex || String(a.name).localeCompare(String(b.name))
  const ordered = []
  const walk = (parentId, depth) => {
    for (const zone of [...(children.get(parentId) || [])].sort(byRank)) {
      ordered.push({ zone, depth })
      walk(zone.id, depth + 1)
    }
  }
  walk(null, 0)
  return ordered
}
