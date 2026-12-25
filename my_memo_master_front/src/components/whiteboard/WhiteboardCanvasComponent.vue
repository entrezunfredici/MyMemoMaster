<template>
  <div
    ref="containerRef"
    class="h-full w-full overflow-hidden rounded-xl border-2 border-gray-500 bg-white"
    style="touch-action: none"
    role="img"
    :aria-label="`Zone de dessin du tableau ${title}`"
    data-testid="whiteboard-canvas"
  />
</template>

<script setup>
// Rendu du tableau avec Konva (canvas) : une scène, une couche pour les zones et les traits, une couche pour le
// tracé en cours. Les traits n'écoutent aucun événement (la gomme calcule elle-même le trait touché, voir
// helpers/whiteboardGeometry.js) : c'est ce qui permet d'en afficher des milliers.
//
// Le composant ne connaît pas l'API : il reçoit des zones et des objets, et signale `stroke` (points absolus du
// plan), `erase-at` (position de la gomme, `start` au premier appui du geste), `object-move` / `object-delete`
// (outil Sélection), `zone-draw` (rectangle tracé avec l'outil Zone), `zone-change` (zone déplacée ou
// redimensionnée), `zone-select` et `zone-delete`. Les couleurs de thème viennent de helpers/themeColors.js.
//
// Outil Sélection : un clic sur un trait le sélectionne (le parent dit, via `canMove`, s'il peut être déplacé), on
// le glisse pour le déplacer ; les flèches le décalent de 10 (1 avec Maj) et Suppr l'efface. Comme pour la gomme,
// le trait touché est calculé (strokeHit) : les traits n'écoutent toujours aucun événement.
//
// Les zones ont leur propre couche, sous les traits. Elle n'écoute le pointeur qu'avec l'outil Zone et pour un
// gestionnaire du tableau (`canEditZones`) : une zone se sélectionne d'un clic, se déplace en la glissant et se
// redimensionne par les poignées d'un Konva.Transformer.
import Konva from 'konva'
import { nextTick, onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'
import { themeHex, themeRgba } from '@/helpers/themeColors'
import { MIN_ZONE_SIZE, rectFromPoints } from '@/helpers/whiteboardZones'
import { strokeHit } from '@/helpers/whiteboardGeometry'
import { activityLabel, userColor } from '@/helpers/whiteboardPresence'

const props = defineProps({
  title: { type: String, default: '' },
  zones: { type: Array, default: () => [] },
  objects: { type: Array, default: () => [] },
  // 'pen' | 'eraser' | 'select' | 'pan' | 'zone'
  tool: { type: String, default: 'pen' },
  // Gomme : 'stroke' supprime le trait touché, 'area' efface la partie couverte par le disque de la gomme
  eraserMode: { type: String, default: 'stroke' },
  eraserRadius: { type: Number, default: 10 },
  // Outil Sélection : (objet) => true si l'utilisateur peut déplacer cet objet
  canMove: { type: Function, default: () => false },
  color: { type: String, default: '' },
  width: { type: Number, default: 3 },
  readOnly: { type: Boolean, default: false },
  // Gestionnaire du tableau (et tableau non archivé) : peut créer, déplacer et redimensionner les zones
  canEditZones: { type: Boolean, default: false },
  // Curseurs des autres participants : [{ userId, name, x, y }] en coordonnées du plan
  remoteCursors: { type: Array, default: () => [] },
  // Sélections des autres : [{ userId, name, color, objectIds }] ; activités : [{ userId, name, color, kind, objectIds }]
  remoteSelections: { type: Array, default: () => [] },
  remoteActivities: { type: Array, default: () => [] },
})
const emit = defineEmits(['cursor', 'selection', 'activity', 'stroke', 'erase-at', 'object-move', 'object-delete', 'zone-draw', 'zone-change', 'zone-select', 'zone-delete'])

const MIN_SCALE = 0.1
const MAX_SCALE = 8

const containerRef = ref(null)
let stage = null
let zoneLayer = null
let transformer = null
let selectedZoneId = null
let zoneStart = null
let zoneEnd = null
let draftRect = null
let planLayer = null
let draftLayer = null
let draftLine = null
let resizeObserver = null
let eraserCursor = null
let selectionBox = null
let selectedObjectId = null
let moveStart = null
const objectNodes = new Map()
const zoneNodes = new Map()

let draft = []
let drawing = false
let panStart = null

const inkColor = () => themeHex('--slate-900')

const round = (value) => Math.round(value * 10) / 10
const zoneEditing = () => props.tool === 'zone' && props.canEditZones
const KEY_STEP = 10

const isDot = (points) => points.every((value, i) => value === points[i % 2])

// ── Synchronisation des données avec la scène ──

// Un point rond est placé par son centre, un trait par l'angle de sa boîte
const strokePosition = (object) =>
  isDot(object.payload.points)
    ? { x: object.x + object.payload.points[0], y: object.y + object.payload.points[1] }
    : { x: object.x, y: object.y }

const buildStrokeNode = (object) => {
  const color = object.style?.color || inkColor()
  const strokeWidth = object.style?.width ?? 3
  const common = { ...strokePosition(object), listening: false, opacity: object.style?.opacity ?? 1 }
  if (isDot(object.payload.points)) {
    return new Konva.Circle({
      ...common,
      radius: strokeWidth / 2,
      fill: color,
    })
  }
  return new Konva.Line({
    ...common,
    points: toRaw(object.payload.points),
    stroke: color,
    strokeWidth,
    lineCap: 'round',
    lineJoin: 'round',
    tension: 0.4,
    perfectDrawEnabled: false,
  })
}

const syncObjects = () => {
  if (!planLayer) return
  const strokes = props.objects.filter((object) => object.type === 'stroke')
  const wanted = new Set(strokes.map((object) => object.id))
  for (const [id, node] of objectNodes) {
    if (!wanted.has(id)) {
      node.destroy()
      objectNodes.delete(id)
    }
  }
  strokes.forEach((object, index) => {
    const node = objectNodes.get(object.id)
    if (!node) {
      const created = buildStrokeNode(object)
      objectNodes.set(object.id, created)
      planLayer.add(created)
      // Morceaux d'un trait gommé : ils reprennent sa place dans l'empilement, pas le dessus de la pile
      if (index < strokes.length - 1) created.zIndex(index)
      return
    }
    // Objet déplacé (ou déplacement refusé : on revient à la position connue)
    node.position(strokePosition(object))
  })
  if (selectedObjectId && !wanted.has(selectedObjectId)) selectedObjectId = null
  drawSelection()
  planLayer.batchDraw()
}

// ── Sélection d'un élément ──

const selectedObject = () => props.objects.find((object) => object.id === selectedObjectId) ?? null

const drawSelection = () => {
  if (!draftLayer || !selectionBox) return
  const object = props.tool === 'select' ? selectedObject() : null
  if (!object) {
    selectionBox?.visible(false)
  } else {
    const node = objectNodes.get(object.id)
    const offset = node ? { x: node.x() - strokePosition(object).x, y: node.y() - strokePosition(object).y } : { x: 0, y: 0 }
    const margin = (object.style?.width ?? 3) / 2 + 4
    selectionBox.setAttrs({
      visible: true,
      x: object.x + offset.x - margin,
      y: object.y + offset.y - margin,
      width: (object.width ?? 0) + margin * 2,
      height: (object.height ?? 0) + margin * 2,
    })
  }
  draftLayer.batchDraw()
}

const selectObject = (objectId) => {
  const changed = selectedObjectId !== objectId
  selectedObjectId = objectId
  drawSelection()
  // Les autres participants voient ce que l'on a sélectionné
  if (changed) emit('selection', objectId ? [objectId] : [])
}

// Trait le plus haut sous le point (tolérance constante à l'écran, quel que soit le zoom)
const objectAt = (point) =>
  [...props.objects]
    .reverse()
    .find((object) => object.type === 'stroke' && strokeHit(object, point.x, point.y, 8 / stage.scaleX())) ?? null

const onSelectPointerDown = () => {
  const point = planPoint()
  const object = objectAt(point)
  if (!object || !props.canMove(object)) {
    selectObject(null)
    return
  }
  selectObject(object.id)
  moveStart = { point, object }
  emit('activity', { kind: 'move', objectIds: [object.id] })
}

const onSelectPointerMove = () => {
  const node = objectNodes.get(moveStart.object.id)
  const point = planPoint()
  if (!node || !point) return
  const base = strokePosition(moveStart.object)
  node.position({ x: base.x + point.x - moveStart.point.x, y: base.y + point.y - moveStart.point.y })
  drawSelection()
  planLayer.batchDraw()
}

const onSelectPointerUp = () => {
  const { object } = moveStart
  moveStart = null
  emit('activity', null)
  const node = objectNodes.get(object.id)
  if (!node) return
  const base = strokePosition(object)
  const dx = node.x() - base.x
  const dy = node.y() - base.y
  if (dx === 0 && dy === 0) return
  emit('object-move', { id: object.id, x: object.x + dx, y: object.y + dy })
  // Si le parent refuse le déplacement, les données ne changent pas : on remet l'élément à sa place
  nextTick(syncObjects)
}

// Clavier : flèches et Suppr sur l'élément (outil Sélection) ou la zone (outil Zones) sélectionnés
const onKeyDown = (event) => {
  const target = event.target
  if (target?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
  const isDelete = event.key === 'Delete' || event.key === 'Backspace'
  if (props.tool === 'zone' && selectedZoneId && zoneEditing() && isDelete) {
    event.preventDefault()
    emit('zone-delete', selectedZoneId)
    return
  }
  if (props.tool !== 'select' || moveStart) return
  const object = selectedObject()
  if (!object) return
  if (isDelete) {
    event.preventDefault()
    emit('object-delete', object.id)
    return
  }
  const step = event.shiftKey ? 1 : KEY_STEP
  const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }
  const move = moves[event.key]
  if (!move) return
  event.preventDefault()
  emit('object-move', { id: object.id, x: object.x + move[0], y: object.y + move[1] })
}

// Position et taille d'une zone après un glisser ou un redimensionnement : le Transformer agit sur l'échelle du
// groupe, que l'on reporte sur la taille du cadre pour garder un texte non déformé.
const emitZoneChange = (group) => {
  const frame = group.findOne('.frame')
  const width = frame.width() * Math.abs(group.scaleX())
  const height = frame.height() * Math.abs(group.scaleY())
  group.scale({ x: 1, y: 1 })
  frame.size({ width, height })
  emit('zone-change', {
    id: group.getAttr('zoneId'),
    x: round(group.x()),
    y: round(group.y()),
    width: round(width),
    height: round(height),
  })
}

const buildZoneNode = (zoneId) => {
  const group = new Konva.Group({ name: 'zone', zoneId })
  group.add(new Konva.Rect({ name: 'frame', cornerRadius: 8, dash: [8, 6], strokeScaleEnabled: false }))
  group.add(new Konva.Text({ name: 'label', fontSize: 14 }))
  group.on('dragend transformend', () => emitZoneChange(group))
  group.on('mouseenter', () => {
    if (zoneEditing()) stage.container().style.cursor = 'move'
  })
  group.on('mouseleave', updateCursor)
  return group
}

const selectZone = (zoneId) => {
  if (zoneId !== selectedZoneId) emit('zone-select', zoneId)
  selectedZoneId = zoneId
  const group = zoneId ? zoneNodes.get(zoneId) : null
  transformer?.nodes(group ? [group] : [])
  syncZones()
}

const syncZones = () => {
  if (!zoneLayer) return
  const wanted = new Set()
  const editing = zoneEditing()
  for (const zone of props.zones) {
    // La zone par défaut est illimitée : rien à encadrer
    if (zone.isDefault || zone.width == null) continue
    wanted.add(zone.id)
    let group = zoneNodes.get(zone.id)
    if (!group) {
      group = buildZoneNode(zone.id)
      zoneNodes.set(zone.id, group)
      zoneLayer.add(group)
    }
    const selected = editing && zone.id === selectedZoneId
    group.setAttrs({ x: zone.x, y: zone.y, scaleX: 1, scaleY: 1, draggable: editing, listening: editing })
    group.findOne('.frame').setAttrs({
      width: zone.width,
      height: zone.height,
      stroke: themeHex('--primary'),
      strokeWidth: selected ? 3 : 2,
      fill: themeRgba('--primary', selected ? 0.1 : 0.04),
    })
    group.findOne('.label').setAttrs({ x: 10, y: 8, text: zone.name, fill: themeHex('--primary') })
  }
  for (const [id, group] of zoneNodes) {
    if (!wanted.has(id)) {
      group.destroy()
      zoneNodes.delete(id)
      if (id === selectedZoneId) {
        selectedZoneId = null
        emit('zone-select', null)
      }
    }
  }
  if (!editing || !selectedZoneId) transformer?.nodes([])
  transformer?.moveToTop()
  zoneLayer.batchDraw()
}

// ── Vue : zoom et déplacement ──

const zoomAt = (factor, center) => {
  const oldScale = stage.scaleX()
  const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, oldScale * factor))
  const anchor = { x: (center.x - stage.x()) / oldScale, y: (center.y - stage.y()) / oldScale }
  stage.scale({ x: scale, y: scale })
  stage.position({ x: center.x - anchor.x * scale, y: center.y - anchor.y * scale })
}

const zoomBy = (factor) => {
  if (!stage) return
  zoomAt(factor, { x: stage.width() / 2, y: stage.height() / 2 })
}

const resetView = () => {
  if (!stage) return
  stage.scale({ x: 1, y: 1 })
  stage.position({ x: 0, y: 0 })
}

// ── Pointeur ──

const planPoint = () => stage.getRelativePointerPosition()

const updateCursor = () => {
  if (!stage) return
  const cursor =
    props.tool === 'pan'
      ? 'grab'
      : props.tool === 'select'
        ? 'default'
        : props.tool === 'zone'
        ? props.canEditZones
          ? 'crosshair'
          : 'not-allowed'
        : props.readOnly
          ? 'not-allowed'
          : 'crosshair'
  stage.container().style.cursor = cursor
}

const onPointerDown = (event) => {
  const button = event.evt.button
  if (button !== undefined && button > 1) return
  if (props.tool === 'pan' || button === 1) {
    const pointer = stage.getPointerPosition()
    panStart = { px: pointer.x, py: pointer.y, x: stage.x(), y: stage.y() }
    return
  }
  if (props.tool === 'zone') {
    onZonePointerDown(event)
    return
  }
  if (props.tool === 'select') {
    onSelectPointerDown()
    return
  }
  if (props.readOnly) return
  const point = planPoint()
  drawing = true
  emit('activity', { kind: props.tool === 'eraser' ? 'erase' : 'draw', x: point.x, y: point.y })
  if (props.tool === 'eraser') {
    emit('erase-at', { x: point.x, y: point.y, start: true })
    return
  }
  draft = [point.x, point.y]
  draftLine = new Konva.Line({
    points: draft,
    stroke: props.color || inkColor(),
    strokeWidth: props.width,
    lineCap: 'round',
    lineJoin: 'round',
    tension: 0.4,
    listening: false,
  })
  draftLayer.add(draftLine)
}

// Outil Zone : un clic sur une zone la sélectionne (Konva gère ensuite le glisser et les poignées) ; un appui
// dans le vide commence le tracé d'une nouvelle zone.
const onZonePointerDown = (event) => {
  if (!props.canEditZones) return
  if (event.target !== stage) {
    const group = event.target.findAncestor('.zone', true)
    if (group) selectZone(group.getAttr('zoneId'))
    return
  }
  selectZone(null)
  zoneStart = planPoint()
  zoneEnd = zoneStart
  draftRect = new Konva.Rect({
    x: zoneStart.x,
    y: zoneStart.y,
    stroke: themeHex('--primary'),
    strokeWidth: 2,
    dash: [8, 6],
    strokeScaleEnabled: false,
    listening: false,
  })
  draftLayer.add(draftRect)
}

// ── Curseurs des autres participants ──
// Dans la couche du tracé en cours (sans événements), à taille constante à l'écran quel que soit le zoom.
const cursorNodes = new Map()

const syncRemoteCursors = () => {
  if (!draftLayer || !stage) return
  const wanted = new Set(props.remoteCursors.map((cursor) => cursor.userId))
  for (const [userId, node] of cursorNodes) {
    if (!wanted.has(userId)) {
      node.destroy()
      cursorNodes.delete(userId)
    }
  }
  const inverse = 1 / stage.scaleX()
  for (const cursor of props.remoteCursors) {
    let node = cursorNodes.get(cursor.userId)
    if (!node) {
      const color = userColor(cursor.userId)
      node = new Konva.Group({ listening: false, name: 'remote-cursor' })
      node.add(new Konva.Circle({ radius: 5, fill: color, stroke: themeHex('--white'), strokeWidth: 1 }))
      node.add(new Konva.Text({ x: 8, y: 6, text: cursor.name, fontSize: 12, fill: color, fontStyle: 'bold' }))
      draftLayer.add(node)
      cursorNodes.set(cursor.userId, node)
    }
    // « Léa · dessine » : le curseur dit aussi ce que fait son propriétaire quand il trace ou gomme
    const activity = props.remoteActivities.find((entry) => entry.userId === cursor.userId && entry.kind !== 'move')
    node.findOne('Text').text(activity ? `${cursor.name} · ${activityLabel(activity.kind)}` : cursor.name)
    node.setAttrs({ x: cursor.x, y: cursor.y, scaleX: inverse, scaleY: inverse })
  }
  draftLayer.batchDraw()
}

// Cadres des objets que les autres ont sélectionnés (trait plein) ou déplacent en ce moment (pointillés, avec le
// verbe), à la couleur de chacun. Reconstruits à chaque changement : il y en a peu.
let sharedNodes = []

const syncSharedMarks = () => {
  if (!draftLayer || !stage) return
  sharedNodes.forEach((node) => node.destroy())
  sharedNodes = []
  const inverse = 1 / stage.scaleX()
  const byId = new Map(props.objects.map((object) => [object.id, object]))
  const mark = (entry, dashed, text) => {
    const color = entry.color || userColor(entry.userId)
    entry.objectIds.forEach((id, index) => {
      const object = byId.get(id)
      if (!object) return
      const margin = (object.style?.width ?? 3) / 2 + 6
      const group = new Konva.Group({ x: object.x - margin, y: object.y - margin, listening: false, name: 'remote-mark' })
      group.add(
        new Konva.Rect({
          width: (object.width ?? 0) + margin * 2,
          height: (object.height ?? 0) + margin * 2,
          stroke: color,
          strokeWidth: 2,
          dash: dashed ? [6, 4] : undefined,
          strokeScaleEnabled: false,
          cornerRadius: 3,
        }),
      )
      // Un seul nom par groupe d'objets, sur le premier
      if (index === 0) {
        group.add(
          new Konva.Text({ y: -14 * inverse, text, fontSize: 11, fill: color, fontStyle: 'bold', scaleX: inverse, scaleY: inverse }),
        )
      }
      draftLayer.add(group)
      sharedNodes.push(group)
    })
  }
  props.remoteSelections.forEach((entry) => mark(entry, false, entry.name))
  props.remoteActivities
    .filter((entry) => entry.kind === 'move')
    .forEach((entry) => mark(entry, true, `${entry.name} · ${activityLabel(entry.kind)}`))
  draftLayer.batchDraw()
}

// Disque de la gomme qui efface : suit le pointeur pour montrer ce qui sera effacé
const updateEraserCursor = () => {
  if (!eraserCursor) return
  const point = props.tool === 'eraser' && props.eraserMode === 'area' && !props.readOnly ? planPoint() : null
  if (!point && !eraserCursor.visible()) return
  eraserCursor.setAttrs(point ? { visible: true, x: point.x, y: point.y, radius: props.eraserRadius } : { visible: false })
  draftLayer.batchDraw()
}

const onPointerMove = () => {
  updateEraserCursor()
  const here = planPoint()
  if (here) emit('cursor', { x: round(here.x), y: round(here.y) })
  if (moveStart) {
    onSelectPointerMove()
    return
  }
  if (zoneStart) {
    zoneEnd = planPoint() ?? zoneEnd
    draftRect?.setAttrs({
      x: Math.min(zoneStart.x, zoneEnd.x),
      y: Math.min(zoneStart.y, zoneEnd.y),
      width: Math.abs(zoneEnd.x - zoneStart.x),
      height: Math.abs(zoneEnd.y - zoneStart.y),
    })
    draftLayer.batchDraw()
    return
  }
  if (panStart) {
    const pointer = stage.getPointerPosition()
    stage.position({ x: panStart.x + pointer.x - panStart.px, y: panStart.y + pointer.y - panStart.py })
    return
  }
  if (!drawing) return
  const point = planPoint()
  if (props.tool === 'eraser') {
    emit('erase-at', { x: point.x, y: point.y })
    return
  }
  draft.push(point.x, point.y)
  draftLine?.points(draft)
  draftLayer.batchDraw()
}

const onPointerUp = () => {
  panStart = null
  if (moveStart) {
    onSelectPointerUp()
    return
  }
  if (zoneStart) {
    const rect = rectFromPoints(zoneStart, zoneEnd)
    zoneStart = null
    draftRect?.destroy()
    draftRect = null
    draftLayer.batchDraw()
    if (rect) emit('zone-draw', rect)
    return
  }
  if (!drawing) return
  drawing = false
  emit('activity', null)
  if (props.tool === 'pen' && draft.length >= 2) emit('stroke', draft)
  draft = []
  draftLine?.destroy()
  draftLine = null
  draftLayer.batchDraw()
}

const onWheel = (event) => {
  event.evt.preventDefault()
  zoomAt(event.evt.deltaY < 0 ? 1.1 : 1 / 1.1, stage.getPointerPosition())
}

// ── Cycle de vie ──

const fitStage = () => {
  const el = containerRef.value
  if (!stage || !el) return
  stage.size({ width: el.clientWidth, height: el.clientHeight })
}

onMounted(() => {
  stage = new Konva.Stage({ container: containerRef.value, width: containerRef.value.clientWidth, height: containerRef.value.clientHeight })
  zoneLayer = new Konva.Layer()
  planLayer = new Konva.Layer({ listening: false })
  draftLayer = new Konva.Layer({ listening: false })
  transformer = new Konva.Transformer({
    rotateEnabled: false,
    keepRatio: false,
    ignoreStroke: true,
    anchorSize: 10,
    borderStroke: themeHex('--primary'),
    anchorStroke: themeHex('--primary'),
    // Pas de zone plus petite que MIN_ZONE_SIZE (la boîte est en pixels écran : on ramène à l'échelle du plan)
    boundBoxFunc: (oldBox, newBox) =>
      Math.abs(newBox.width) < MIN_ZONE_SIZE * stage.scaleX() || Math.abs(newBox.height) < MIN_ZONE_SIZE * stage.scaleY()
        ? oldBox
        : newBox,
  })
  zoneLayer.add(transformer)
  // Ordre des couches : zones, puis traits par-dessus, puis tracé en cours
  stage.add(zoneLayer)
  stage.add(planLayer)
  stage.add(draftLayer)
  eraserCursor = new Konva.Circle({
    visible: false,
    stroke: themeHex('--slate-900'),
    strokeWidth: 1,
    dash: [4, 3],
    strokeScaleEnabled: false,
    listening: false,
  })
  selectionBox = new Konva.Rect({
    visible: false,
    stroke: themeHex('--primary'),
    strokeWidth: 2,
    dash: [6, 4],
    strokeScaleEnabled: false,
    listening: false,
  })
  draftLayer.add(eraserCursor, selectionBox)
  window.addEventListener('keydown', onKeyDown)
  stage.on('pointerdown', onPointerDown)
  stage.on('pointermove', onPointerMove)
  stage.on('pointerup pointercancel', onPointerUp)
  stage.on('wheel', onWheel)
  stage.on('scaleXChange', () => {
    syncRemoteCursors()
    syncSharedMarks()
  })
  // Le tracé continue même si le pointeur sort de la scène
  stage.on('pointerleave', () => {
    onPointerUp()
    eraserCursor.visible(false)
    draftLayer.batchDraw()
  })
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(fitStage)
    resizeObserver.observe(containerRef.value)
  }
  updateCursor()
  syncZones()
  syncObjects()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeyDown)
  resizeObserver?.disconnect()
  stage?.destroy()
  stage = null
  zoneLayer = null
  transformer = null
  objectNodes.clear()
  zoneNodes.clear()
  cursorNodes.clear()
  sharedNodes = []
})

// `objects` est remplacé ou allongé, jamais modifié en profondeur : pas de surveillance profonde (milliers de points)
watch([() => props.objects, () => props.objects.length], syncObjects)
watch([() => props.zones, () => props.zones.length], syncZones)
watch([() => props.remoteCursors, () => props.remoteActivities], syncRemoteCursors)
watch([() => props.remoteSelections, () => props.remoteActivities, () => props.objects], syncSharedMarks)
watch(
  () => [props.tool, props.readOnly, props.canEditZones, props.eraserMode],
  () => {
    if (!zoneEditing() && selectedZoneId) {
      selectedZoneId = null
      emit('zone-select', null)
    }
    if (props.tool !== 'select' && selectedObjectId) selectObject(null)
    updateCursor()
    updateEraserCursor()
    drawSelection()
    syncZones()
    // CHOIX: couche des zones dessinée tout de suite (scène et zones cliquables), pas à l'image suivante
    // RAISON: Konva ne met à jour les zones cliquables qu'au dessin de la couche ; changer `listening` ne le
    // déclenche pas. Un clic juste après le choix de l'outil Zones tombait sinon « dans le vide » (vu en CI)
    zoneLayer?.draw()
  },
)

defineExpose({ zoomBy, resetView })
</script>
