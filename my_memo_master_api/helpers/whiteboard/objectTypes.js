const WhiteboardError = require('./WhiteboardError')

// Bornes de sécurité : « infini » désigne l'expérience de navigation, pas un stockage illimité (CDC §4.1).
const COORD_LIMIT = 1e7
const SIZE_LIMIT = 1e6
const Z_INDEX_LIMIT = 1e6
const MAX_PAYLOAD_BYTES = 256 * 1024
const MAX_STYLE_BYTES = 4 * 1024
const MAX_STROKE_POINTS = 5000
const MAX_POLYGON_POINTS = 1000
const MAX_TEXT_LENGTH = 20000
const MAX_STICKY_LENGTH = 2000

const GEOMETRY_KEYS = ['x', 'y', 'width', 'height', 'rotation', 'zIndex']
const SHAPE_KINDS = ['rectangle', 'ellipse', 'line', 'polygon']
const COLOR_RE = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/

const invalid = (message) => new WhiteboardError(400, message, 'invalid')
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value)

/**
 * Vérifie une liste plate de coordonnées [x1, y1, x2, y2, …] bornées.
 *
 * @param {unknown} points
 * @param {{min: number, max: number, label: string}} options - bornes sur le nombre de POINTS (pas de nombres)
 * @throws {WhiteboardError} 400 si la liste est invalide
 */
function assertPoints(points, { min, max, label }) {
  if (!Array.isArray(points) || points.length % 2 !== 0) {
    throw invalid(`${label} : la liste de points doit contenir des paires de coordonnées.`)
  }
  const count = points.length / 2
  if (count < min || count > max) {
    throw invalid(`${label} : entre ${min} et ${max} points sont attendus.`)
  }
  if (!points.every((value) => isFiniteNumber(value) && Math.abs(value) <= COORD_LIMIT)) {
    throw invalid(`${label} : coordonnée invalide.`)
  }
}

// Registre des types d'objets (CDC §10.5). Ajouter un type = ajouter une entrée ici, sans migration :
//  - `validatePayload` : schéma du payload (le serveur ne fait jamais confiance au client)
//  - `acceptsChildren` : l'objet peut contenir des objets enfants (ex. des traits tracés dessus)
//  - `canBeChild` : l'objet peut être rattaché à un objet parent
const OBJECT_TYPES = {
  stroke: {
    acceptsChildren: false,
    canBeChild: true,
    validatePayload(payload) {
      assertPoints(payload.points, { min: 2, max: MAX_STROKE_POINTS, label: 'Trait' })
      if (payload.pressures !== undefined) {
        const count = payload.points.length / 2
        const ok =
          Array.isArray(payload.pressures) &&
          payload.pressures.length === count &&
          payload.pressures.every((p) => isFiniteNumber(p) && p >= 0 && p <= 1)
        if (!ok) throw invalid('Trait : une pression (0 à 1) est attendue pour chaque point.')
      }
    }
  },
  shape: {
    acceptsChildren: true,
    canBeChild: false,
    validatePayload(payload) {
      if (!SHAPE_KINDS.includes(payload.kind)) {
        throw invalid(`Forme : le type doit être ${SHAPE_KINDS.join(', ')}.`)
      }
      if (payload.kind === 'line' || payload.kind === 'polygon') {
        assertPoints(payload.points, {
          min: payload.kind === 'line' ? 2 : 3,
          max: MAX_POLYGON_POINTS,
          label: 'Forme'
        })
      }
    }
  },
  text: {
    acceptsChildren: true,
    canBeChild: false,
    validatePayload(payload) {
      if (typeof payload.source !== 'string' || payload.source.length > MAX_TEXT_LENGTH) {
        throw invalid(`Texte : le contenu doit être une chaîne de ${MAX_TEXT_LENGTH} caractères au plus.`)
      }
    }
  },
  sticky: {
    acceptsChildren: true,
    canBeChild: false,
    validatePayload(payload) {
      if (typeof payload.text !== 'string' || payload.text.length > MAX_STICKY_LENGTH) {
        throw invalid(`Note : le texte doit être une chaîne de ${MAX_STICKY_LENGTH} caractères au plus.`)
      }
    }
  },
  mindmap: {
    acceptsChildren: true,
    canBeChild: false,
    validatePayload(payload) {
      if (!Number.isInteger(payload.idMindMap) || payload.idMindMap < 1) {
        throw invalid('Carte mentale : idMindMap doit être un entier positif.')
      }
    }
  }
}

const OBJECT_TYPE_NAMES = Object.keys(OBJECT_TYPES)

/**
 * @param {string} type
 * @returns {boolean} true si le type est déclaré dans le registre
 */
function isKnownType(type) {
  return Object.prototype.hasOwnProperty.call(OBJECT_TYPES, type)
}

/**
 * Valide le payload d'un objet : type connu, objet simple, taille bornée, schéma du type.
 *
 * @param {string} type
 * @param {unknown} payload
 * @throws {WhiteboardError} 400 si le type est inconnu ou le payload invalide
 */
function validatePayload(type, payload) {
  if (!isKnownType(type)) {
    throw invalid(`Type d'objet inconnu. Types acceptés : ${OBJECT_TYPE_NAMES.join(', ')}.`)
  }
  if (!isPlainObject(payload)) throw invalid('Le contenu de l\'objet doit être un objet.')
  if (Buffer.byteLength(JSON.stringify(payload), 'utf8') > MAX_PAYLOAD_BYTES) {
    throw invalid('Le contenu de l\'objet est trop volumineux.')
  }
  OBJECT_TYPES[type].validatePayload(payload)
}

/**
 * Valide le style d'un objet. Les clés inconnues sont refusées : le style ne sert pas à stocker autre chose.
 *
 * @param {unknown} style
 * @throws {WhiteboardError} 400 si le style est invalide
 */
function validateStyle(style) {
  if (!isPlainObject(style)) throw invalid('Le style doit être un objet.')
  if (Buffer.byteLength(JSON.stringify(style), 'utf8') > MAX_STYLE_BYTES) {
    throw invalid('Le style est trop volumineux.')
  }
  const rules = {
    color: (v) => typeof v === 'string' && COLOR_RE.test(v),
    fillColor: (v) => v === null || (typeof v === 'string' && COLOR_RE.test(v)),
    width: (v) => isFiniteNumber(v) && v > 0 && v <= 200,
    opacity: (v) => isFiniteNumber(v) && v >= 0 && v <= 1,
    fontSize: (v) => isFiniteNumber(v) && v >= 4 && v <= 400
  }
  for (const [key, value] of Object.entries(style)) {
    if (!rules[key]) throw invalid(`Style : la propriété « ${key} » n'est pas autorisée.`)
    if (!rules[key](value)) throw invalid(`Style : la valeur de « ${key} » est invalide.`)
  }
}

/**
 * Valide tout ou partie de la géométrie d'un objet ou d'une zone.
 *
 * @param {Record<string, unknown>} geometry - sous-ensemble de x, y, width, height, rotation, zIndex
 * @throws {WhiteboardError} 400 si une valeur est hors bornes ou non numérique
 */
function validateGeometry(geometry) {
  for (const [key, value] of Object.entries(geometry)) {
    if (!GEOMETRY_KEYS.includes(key)) throw invalid(`Géométrie : « ${key} » n'est pas un champ valide.`)
    if (!isFiniteNumber(value)) throw invalid(`Géométrie : « ${key} » doit être un nombre.`)
    const limit = { x: COORD_LIMIT, y: COORD_LIMIT, rotation: 360, zIndex: Z_INDEX_LIMIT }[key] ?? SIZE_LIMIT
    if (Math.abs(value) > limit) throw invalid(`Géométrie : « ${key} » est hors limites.`)
    if ((key === 'width' || key === 'height') && value < 0) {
      throw invalid(`Géométrie : « ${key} » ne peut pas être négatif.`)
    }
    if (key === 'zIndex' && !Number.isInteger(value)) throw invalid('Géométrie : « zIndex » doit être entier.')
  }
}

/**
 * Vérifie la relation parent → enfant entre deux types d'objets.
 *
 * @param {string} childType
 * @param {string} parentType
 * @throws {WhiteboardError} 400 si le rattachement n'est pas permis par le registre
 */
function assertCanNest(childType, parentType) {
  if (!OBJECT_TYPES[childType].canBeChild) {
    throw invalid(`Un objet de type « ${childType} » ne peut pas être rattaché à un autre objet.`)
  }
  if (!OBJECT_TYPES[parentType].acceptsChildren) {
    throw invalid(`Un objet de type « ${parentType} » ne peut pas contenir d'autres objets.`)
  }
}

module.exports = {
  COORD_LIMIT,
  SIZE_LIMIT,
  GEOMETRY_KEYS,
  OBJECT_TYPE_NAMES,
  isKnownType,
  validatePayload,
  validateStyle,
  validateGeometry,
  assertCanNest
}
