// Géométrie des traits du whiteboard : fonctions pures (sans DOM), testées dans test/helpers.
//
// Format d'un trait côté API : `geometry` = boîte englobante absolue du trait, `payload.points` = liste plate
// [x1, y1, x2, y2…] RELATIVE à l'angle haut-gauche de cette boîte. Déplacer un trait ne modifie donc que sa
// géométrie, jamais ses points.

export const MAX_STROKE_POINTS = 5000
const MIN_POINT_DISTANCE = 1.5
const ROUND = 10

const round = (value) => Math.round(value * ROUND) / ROUND

/**
 * Allège un tracé brut : un point n'est gardé que s'il est à plus de `minDistance` du dernier gardé
 * (le dernier point est toujours gardé). Si la limite de l'API est quand même dépassée, le tracé est
 * échantillonné régulièrement.
 *
 * @param {number[]} points - [x1, y1, …] absolus
 * @param {number} [minDistance]
 * @returns {number[]}
 */
export function simplifyPoints(points, minDistance = MIN_POINT_DISTANCE) {
  if (points.length <= 4) return points.slice()
  const kept = [points[0], points[1]]
  for (let i = 2; i < points.length - 2; i += 2) {
    if (Math.hypot(points[i] - kept[kept.length - 2], points[i + 1] - kept[kept.length - 1]) >= minDistance) {
      kept.push(points[i], points[i + 1])
    }
  }
  kept.push(points[points.length - 2], points[points.length - 1])
  const count = kept.length / 2
  if (count <= MAX_STROKE_POINTS) return kept
  const step = Math.ceil(count / MAX_STROKE_POINTS)
  const sampled = []
  for (let i = 0; i < count - 1; i += step) sampled.push(kept[i * 2], kept[i * 2 + 1])
  sampled.push(kept[kept.length - 2], kept[kept.length - 1])
  return sampled
}

/**
 * Transforme un tracé absolu en géométrie + points relatifs. Un simple clic donne un point : il est doublé
 * (l'API exige au moins 2 points) et rendu comme un point rond.
 *
 * @param {number[]} absolutePoints
 * @returns {{geometry: {x: number, y: number, width: number, height: number}, points: number[]}}
 */
export function toStrokeShape(absolutePoints) {
  const pts = absolutePoints.length === 2 ? [...absolutePoints, ...absolutePoints] : absolutePoints
  const xs = pts.filter((_, i) => i % 2 === 0)
  const ys = pts.filter((_, i) => i % 2 === 1)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return {
    geometry: {
      x: round(x),
      y: round(y),
      width: round(Math.max(...xs) - x),
      height: round(Math.max(...ys) - y),
    },
    points: pts.map((value, i) => round(value - (i % 2 === 0 ? x : y))),
  }
}

/**
 * Chemin SVG (`d`) d'une liste plate de points. Une courbe quadratique passant par les milieux adoucit les
 * angles du tracé à la souris.
 *
 * @param {number[]} points
 * @returns {string}
 */
export function pointsToPath(points) {
  if (points.length < 4) return ''
  if (points.length === 4) return `M ${points[0]} ${points[1]} L ${points[2]} ${points[3]}`
  let d = `M ${points[0]} ${points[1]}`
  for (let i = 2; i < points.length - 2; i += 2) {
    const midX = (points[i] + points[i + 2]) / 2
    const midY = (points[i + 1] + points[i + 3]) / 2
    d += ` Q ${points[i]} ${points[i + 1]} ${midX} ${midY}`
  }
  return `${d} L ${points[points.length - 2]} ${points[points.length - 1]}`
}

/**
 * Distance d'un point à un segment.
 */
function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/**
 * Le point (x, y) du plan touche-t-il ce trait (gomme) ? Tient compte de l'épaisseur du trait.
 *
 * @param {{x: number, y: number, width?: number, height?: number, style?: {width?: number}, payload: {points: number[]}}} stroke
 * @param {number} x
 * @param {number} y
 * @param {number} [tolerance] - rayon de la gomme
 * @returns {boolean}
 */
export function strokeHit(stroke, x, y, tolerance = 6) {
  const reach = tolerance + (stroke.style?.width ?? 2) / 2
  const { points } = stroke.payload
  if (
    x < stroke.x - reach ||
    y < stroke.y - reach ||
    x > stroke.x + (stroke.width ?? 0) + reach ||
    y > stroke.y + (stroke.height ?? 0) + reach
  ) {
    return false
  }
  const px = x - stroke.x
  const py = y - stroke.y
  for (let i = 0; i < points.length - 2; i += 2) {
    if (distanceToSegment(px, py, points[i], points[i + 1], points[i + 2], points[i + 3]) <= reach) return true
  }
  return false
}
