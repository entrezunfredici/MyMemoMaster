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
// plan) ou `erase-at` (position de la gomme). Les couleurs de thème viennent de helpers/themeColors.js.
import Konva from 'konva'
import { onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'
import { themeHex, themeRgba } from '@/helpers/themeColors'

const props = defineProps({
  title: { type: String, default: '' },
  zones: { type: Array, default: () => [] },
  objects: { type: Array, default: () => [] },
  // 'pen' | 'eraser' | 'pan'
  tool: { type: String, default: 'pen' },
  color: { type: String, default: '' },
  width: { type: Number, default: 3 },
  readOnly: { type: Boolean, default: false },
})
const emit = defineEmits(['stroke', 'erase-at'])

const MIN_SCALE = 0.1
const MAX_SCALE = 8

const containerRef = ref(null)
let stage = null
let planLayer = null
let draftLayer = null
let draftLine = null
let resizeObserver = null
const objectNodes = new Map()
const zoneNodes = new Map()

let draft = []
let drawing = false
let panStart = null

const inkColor = () => themeHex('--slate-900')

const isDot = (points) => points.every((value, i) => value === points[i % 2])

// ── Synchronisation des données avec la scène ──

const buildStrokeNode = (object) => {
  const color = object.style?.color || inkColor()
  const strokeWidth = object.style?.width ?? 3
  const common = { x: object.x, y: object.y, listening: false, opacity: object.style?.opacity ?? 1 }
  if (isDot(object.payload.points)) {
    return new Konva.Circle({
      ...common,
      x: object.x + object.payload.points[0],
      y: object.y + object.payload.points[1],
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
  const wanted = new Set()
  for (const object of props.objects) {
    if (object.type !== 'stroke') continue
    wanted.add(object.id)
    if (!objectNodes.has(object.id)) {
      const node = buildStrokeNode(object)
      objectNodes.set(object.id, node)
      planLayer.add(node)
    }
  }
  for (const [id, node] of objectNodes) {
    if (!wanted.has(id)) {
      node.destroy()
      objectNodes.delete(id)
    }
  }
  planLayer.batchDraw()
}

const syncZones = () => {
  if (!planLayer) return
  const wanted = new Set()
  for (const zone of props.zones) {
    // La zone par défaut est illimitée : rien à encadrer
    if (zone.isDefault || zone.width == null) continue
    wanted.add(zone.id)
    let group = zoneNodes.get(zone.id)
    if (!group) {
      group = new Konva.Group({ listening: false })
      group.add(new Konva.Rect({ name: 'frame', cornerRadius: 8, dash: [8, 6], strokeScaleEnabled: false }))
      group.add(new Konva.Text({ name: 'label', fontSize: 14 }))
      zoneNodes.set(zone.id, group)
      planLayer.add(group)
      group.moveToBottom()
    }
    group.position({ x: zone.x, y: zone.y })
    group.findOne('.frame').setAttrs({
      width: zone.width,
      height: zone.height,
      stroke: themeHex('--primary'),
      strokeWidth: 2,
      fill: themeRgba('--primary', 0.04),
    })
    group.findOne('.label').setAttrs({ x: 10, y: 8, text: zone.name, fill: themeHex('--primary') })
  }
  for (const [id, group] of zoneNodes) {
    if (!wanted.has(id)) {
      group.destroy()
      zoneNodes.delete(id)
    }
  }
  planLayer.batchDraw()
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
  const cursor = props.tool === 'pan' ? 'grab' : props.readOnly ? 'not-allowed' : 'crosshair'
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
  if (props.readOnly) return
  const point = planPoint()
  drawing = true
  if (props.tool === 'eraser') {
    emit('erase-at', { x: point.x, y: point.y })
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

const onPointerMove = () => {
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
  if (!drawing) return
  drawing = false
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
  planLayer = new Konva.Layer({ listening: false })
  draftLayer = new Konva.Layer({ listening: false })
  stage.add(planLayer)
  stage.add(draftLayer)
  stage.on('pointerdown', onPointerDown)
  stage.on('pointermove', onPointerMove)
  stage.on('pointerup pointercancel', onPointerUp)
  stage.on('wheel', onWheel)
  // Le tracé continue même si le pointeur sort de la scène
  stage.on('pointerleave', onPointerUp)
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(fitStage)
    resizeObserver.observe(containerRef.value)
  }
  updateCursor()
  syncZones()
  syncObjects()
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  stage?.destroy()
  stage = null
  objectNodes.clear()
  zoneNodes.clear()
})

// `objects` est remplacé ou allongé, jamais modifié en profondeur : pas de surveillance profonde (milliers de points)
watch([() => props.objects, () => props.objects.length], syncObjects)
watch([() => props.zones, () => props.zones.length], syncZones)
watch(() => [props.tool, props.readOnly], updateCursor)

defineExpose({ zoomBy, resetView })
</script>
