<template>
  <div
    class="mindmap-board"
    ref="containerRef"
    @wheel="onWheel"
    @contextmenu.prevent
  >
    <svg
      ref="svgRef"
      class="mindmap-board__svg"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointerleave="onPointerUp"
      @pointerdown="onBackgroundPointerDown"
    >
      <g :transform="`translate(${pan.x}, ${pan.y}) scale(${zoom})`">
        <MindMapZone
          v-for="zone in zones"
          :key="zone.id"
          :zone="zone"
          @zone-pointerdown="onZonePointerDown"
          @zone-resize-start="onZoneResizeStart"
        />

        <MindMapLink
          v-for="link in visibleLinks"
          :key="link.id"
          :link="link"
          :source="store.map.nodes[link.from]"
          :target="store.map.nodes[link.to]"
          :selected="store.selectedLinkId === link.id"
          :type-label="getBranchTypeLabel(store.map.branchTypes, link.type)"
          :reading-rank="readingRanks[link.id] || null"
          :label-offset="labelOffsets[link.id] || 0"
          @link-pointerdown="onLinkPointerDown"
        />

        <MindMapNode
          v-for="node in visibleNodes"
          :key="node.id"
          :node="node"
          :selected="store.selectedNodeIds.includes(node.id) || store.pendingLinkSource === node.id"
          :has-children="childMap[node.id]?.length > 0"
          @node-pointerdown="onNodePointerDown"
          @toggle-collapse="store.toggleCollapse"
        />
      </g>
    </svg>

    <!-- Commandes de zoom visibles (Ctrl/⌘ + molette reste disponible) -->
    <div class="mindmap-board__zoom" role="group" aria-label="Zoom du canevas" @pointerdown.stop>
      <button type="button" aria-label="Zoom avant" :disabled="zoom >= MAX_ZOOM" @click="zoomBy(ZOOM_STEP)">+</button>
      <span class="mindmap-board__zoom-level" role="status" aria-label="Niveau de zoom">{{ Math.round(zoom * 100) }} %</span>
      <button type="button" aria-label="Zoom arrière" :disabled="zoom <= MIN_ZOOM" @click="zoomBy(-ZOOM_STEP)">−</button>
      <button type="button" aria-label="Réinitialiser le zoom et recentrer" @click="resetView">⟲</button>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue';
import { useMindMapBuilderStore } from '@/stores/mindmapBuilder';
import { MINDMAP_READONLY_KEY } from '@/composables/useMindMapNodeEditing';
import { getNodeLabel } from '@/helpers/mindmap/mindmapCreation';
import MindMapNode from './MindMapNode.vue';
import MindMapLink from './MindMapLink.vue';
import { computeLinkGeometry, getBranchTypeLabel, getOutgoingLinks, layoutLinkLabels, linkLabelText, linkLabelWidth } from '@/helpers/mindmap/mindmapLinks';
import MindMapZone from './MindMapZone.vue';

const props = defineProps({
  // Lecture seule (page de partage public) : on peut se déplacer, zoomer et replier, pas modifier la carte.
  readonly: { type: Boolean, default: false },
});
provide(MINDMAP_READONLY_KEY, props.readonly);

const store = useMindMapBuilderStore();

const containerRef = ref(null);
const svgRef = ref(null);
const pan = ref({ x: 0, y: 0 });
const zoom = ref(1);
const draggingNodeId = ref(null);
const draggingZoneId = ref(null);
const dragOffset = ref({ x: 0, y: 0 });
const zoneDragOffset = ref({ x: 0, y: 0 });
const isPanning = ref(false);
const panStart = ref({ x: 0, y: 0 });
const pointerStart = ref({ x: 0, y: 0 });

const pendingDragNodeId = ref(null);
const pendingDragPointerId = ref(null);
const pendingDragStart = ref({ x: 0, y: 0 });
const isPendingPan = ref(false);
const DRAG_THRESHOLD = 5;

const zones = computed(() => store.map.zones || []);

const childMap = computed(() => {
  const map = {};
  store.map.links.forEach((link) => {
    if (!map[link.from]) map[link.from] = [];
    map[link.from].push(link.to);
  });
  return map;
});

const visibleNodeIds = computed(() => {
  const nodes = store.map.nodes;
  const hidden = new Set();
  const stack = [];
  Object.values(nodes).forEach((node) => {
    if (node.collapsed) {
      (childMap.value[node.id] || []).forEach((childId) => stack.push(childId));
    }
  });
  while (stack.length) {
    const id = stack.pop();
    if (hidden.has(id)) continue;
    hidden.add(id);
    (childMap.value[id] || []).forEach((childId) => stack.push(childId));
  }
  return Object.keys(nodes).filter((id) => !hidden.has(id));
});

const visibleNodes = computed(() => visibleNodeIds.value.map((id) => store.map.nodes[id]));

// Rang de lecture des branches, uniquement pour les items à plusieurs branches sortantes.
const readingRanks = computed(() => {
  const ranks = {};
  const sources = new Set(store.map.links.map((link) => link.from));
  sources.forEach((fromId) => {
    const outgoing = getOutgoingLinks(store.map.links, fromId);
    if (outgoing.length < 2) return;
    outgoing.forEach((link, index) => {
      ranks[link.id] = index + 1;
    });
  });
  return ranks;
});

const visibleLinks = computed(() =>
  store.map.links.filter((link) =>
    visibleNodeIds.value.includes(link.from) && visibleNodeIds.value.includes(link.to)
  )
);

// Décalage vertical des étiquettes de branche qui se chevauchent (deux branches au milieu voisin).
const labelOffsets = computed(() => {
  const items = [];
  for (const link of visibleLinks.value) {
    const source = store.map.nodes[link.from];
    const target = store.map.nodes[link.to];
    if (!source || !target) continue;
    const text = linkLabelText(getBranchTypeLabel(store.map.branchTypes, link.type), link.type, readingRanks.value[link.id] || null);
    if (!text) continue;
    const { mid } = computeLinkGeometry(link.style?.shape || 'curve', source, target);
    items.push({ id: link.id, x: mid.x, y: mid.y - 20, width: linkLabelWidth(text) });
  }
  return layoutLinkLabels(items);
});

const centerOnSubject = () => {
  const node = store.map.nodes[store.map.subjectNodeId];
  if (!node || !containerRef.value) return;
  const rect = containerRef.value.getBoundingClientRect();
  pan.value = {
    x: rect.width / 2 - node.layout.x * zoom.value,
    y: rect.height / 2 - node.layout.y * zoom.value,
  };
};

// Recentre sur un nœud fraîchement créé s'il apparaît hors de la zone visible
const revealNodeIfOffscreen = (node) => {
  if (!node?.layout || !containerRef.value) return;
  const rect = containerRef.value.getBoundingClientRect();
  const margin = 60;
  const screenX = node.layout.x * zoom.value + pan.value.x;
  const screenY = node.layout.y * zoom.value + pan.value.y;
  const offscreen = screenX < margin || screenY < margin
    || screenX > rect.width - margin || screenY > rect.height - margin;
  if (!offscreen) return;
  pan.value = {
    x: rect.width / 2 - node.layout.x * zoom.value,
    y: rect.height / 2 - node.layout.y * zoom.value,
  };
};

watch(
  () => Object.keys(store.map.nodes || {}).length,
  (count, previous) => {
    if (!previous || count <= previous) return;
    const ids = Object.keys(store.map.nodes);
    revealNodeIfOffscreen(store.map.nodes[ids[ids.length - 1]]);
  }
);

onMounted(() => {
  window.addEventListener('resize', centerOnSubject);
  centerOnSubject();
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', centerOnSubject);
});

watch(
  () => store.map.subjectNodeId,
  () => {
    centerOnSubject();
  }
);

const toBoardCoords = (event) => {
  const rect = svgRef.value?.getBoundingClientRect();
  if (!rect) return { x: 0, y: 0 };
  const x = (event.clientX - rect.left - pan.value.x) / zoom.value;
  const y = (event.clientY - rect.top - pan.value.y) / zoom.value;
  return { x, y };
};

const onNodePointerDown = ({ event, node }) => {
  if (!props.readonly && store.tool === 'link') {
    if (!store.pendingLinkSource) {
      store.setPendingLinkSource(node.id);
    } else {
      store.finalizePendingLink(node.id);
    }
    return;
  }

  const additive = event.ctrlKey || event.metaKey;
  store.selectNode(node.id, additive);
  if (props.readonly) return;
  pendingDragNodeId.value = node.id;
  pendingDragPointerId.value = event.pointerId;
  pendingDragStart.value = { x: event.clientX, y: event.clientY };
  const coords = toBoardCoords(event);
  dragOffset.value = {
    x: coords.x - node.layout.x,
    y: coords.y - node.layout.y,
  };
};

// Redimensionnement d'une zone : l'angle haut-gauche reste fixe, la poignée bas-droite suit le pointeur.
const ZONE_MIN_SIZE = { width: 120, height: 80 };
const resizingZone = ref(null);

const onZoneResizeStart = ({ event, zone }) => {
  if (props.readonly) return;
  const { x = 0, y = 0, width = 320, height = 240 } = zone.layout || {};
  resizingZone.value = { id: zone.id, left: x - width / 2, top: y - height / 2 };
  svgRef.value?.setPointerCapture?.(event.pointerId);
};

const onZonePointerDown = ({ event, zone }) => {
  if (props.readonly) return;
  draggingZoneId.value = zone.id;
  const coords = toBoardCoords(event);
  zoneDragOffset.value = {
    x: coords.x - zone.layout.x,
    y: coords.y - zone.layout.y,
  };
  svgRef.value?.setPointerCapture?.(event.pointerId);
};

const onLinkPointerDown = ({ link }) => {
  store.selectLink(link.id);
};

const onBackgroundPointerDown = (event) => {
  const isPrimaryButton = event.button === 0;
  const clickedSvgBackground = event.target === svgRef.value;

  if (!props.readonly && event.shiftKey && isPrimaryButton && clickedSvgBackground) {
    if (!store.map.subjectNodeId) return;
    const coords = toBoardCoords(event);
    const type = store.nodeType || 'text';
    const label = getNodeLabel(type);
    const parentId = store.selectedNodeIds[0] || store.map.subjectNodeId;
    store.addNode({
      label,
      type,
      parentId,
      content: type === 'text' ? undefined : '',
      position: coords,
    });
    return;
  }

  if (isPrimaryButton && clickedSvgBackground) {
    isPendingPan.value = true;
    pointerStart.value = { x: event.clientX, y: event.clientY };
    panStart.value = { ...pan.value };
    return;
  }

  if (event.button === 1) {
    isPanning.value = true;
    pointerStart.value = { x: event.clientX, y: event.clientY };
    panStart.value = { ...pan.value };
  }
};

const onPointerMove = (event) => {
  if (pendingDragNodeId.value) {
    const dx = event.clientX - pendingDragStart.value.x;
    const dy = event.clientY - pendingDragStart.value.y;
    if (Math.hypot(dx, dy) > DRAG_THRESHOLD) {
      draggingNodeId.value = pendingDragNodeId.value;
      svgRef.value?.setPointerCapture?.(pendingDragPointerId.value);
      pendingDragNodeId.value = null;
      pendingDragPointerId.value = null;
    }
  }

  if (draggingNodeId.value) {
    const coords = toBoardCoords(event);
    const x = coords.x - dragOffset.value.x;
    const y = coords.y - dragOffset.value.y;
    store.moveNode(draggingNodeId.value, x, y);
  } else if (resizingZone.value) {
    const { id, left, top } = resizingZone.value;
    const coords = toBoardCoords(event);
    const width = Math.max(ZONE_MIN_SIZE.width, coords.x - left);
    const height = Math.max(ZONE_MIN_SIZE.height, coords.y - top);
    store.updateZone(id, { layout: { x: left + width / 2, y: top + height / 2, width, height } });
  } else if (draggingZoneId.value) {
    const coords = toBoardCoords(event);
    const x = coords.x - zoneDragOffset.value.x;
    const y = coords.y - zoneDragOffset.value.y;
    store.updateZone(draggingZoneId.value, { layout: { x, y } });
  } else if (isPendingPan.value || isPanning.value) {
    const dx = event.clientX - pointerStart.value.x;
    const dy = event.clientY - pointerStart.value.y;
    if (!isPanning.value && Math.hypot(dx, dy) > DRAG_THRESHOLD) {
      isPanning.value = true;
    }
    if (isPanning.value) {
      pan.value = { x: panStart.value.x + dx, y: panStart.value.y + dy };
    }
  }
};

const onPointerUp = (event) => {
  if (draggingNodeId.value || draggingZoneId.value || resizingZone.value) {
    svgRef.value?.releasePointerCapture?.(event.pointerId);
  }

  if (isPendingPan.value && !isPanning.value) {
    store.resetSelection();
  }

  draggingNodeId.value = null;
  draggingZoneId.value = null;
  resizingZone.value = null;
  pendingDragNodeId.value = null;
  pendingDragPointerId.value = null;
  isPanning.value = false;
  isPendingPan.value = false;
};

const onWheel = (event) => {
  // Zoom uniquement avec Ctrl/⌘ (comme pinch-to-zoom) : sans modificateur, la molette fait défiler
  // la page au lieu de piéger l'utilisateur dans le canevas.
  if (!event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  const rect = svgRef.value?.getBoundingClientRect();
  if (!rect) return;
  zoomAt(zoom.value + (event.deltaY > 0 ? -ZOOM_STEP : ZOOM_STEP), event.clientX - rect.left, event.clientY - rect.top);
};

// Zoom centré sur un point de l'écran : le point du plan situé sous (pointerX, pointerY) ne bouge pas.
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.1;

const zoomAt = (target, pointerX, pointerY) => {
  const newZoom = Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, target)) * 100) / 100;
  if (newZoom === zoom.value) return;
  const boardX = (pointerX - pan.value.x) / zoom.value;
  const boardY = (pointerY - pan.value.y) / zoom.value;
  zoom.value = newZoom;
  pan.value = {
    x: pointerX - boardX * newZoom,
    y: pointerY - boardY * newZoom,
  };
};

// Boutons : zoom autour du centre du canevas.
const zoomBy = (delta) => {
  const rect = svgRef.value?.getBoundingClientRect();
  if (!rect) return;
  zoomAt(zoom.value + delta, rect.width / 2, rect.height / 2);
};

const resetView = () => {
  zoom.value = 1;
  centerOnSubject();
};
</script>

<style scoped>
.mindmap-board__zoom {
  position: absolute;
  right: 12px;
  bottom: 12px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 6px;
  border-radius: 10px;
  border: 1px solid var(--slate-200);
  background: rgb(var(--white));
  box-shadow: 0 2px 8px rgb(var(--slate-900-rgb) / 0.12);
}

.mindmap-board__zoom button {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid var(--slate-200);
  background: var(--slate-50);
  color: var(--slate-900);
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}

.mindmap-board__zoom button:hover:not(:disabled) {
  background: var(--blue-50);
  border-color: var(--blue-300);
}

.mindmap-board__zoom button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* CHOIX: zoom en bas à gauche sur mobile
   RAISON: le bouton « Outils » du MindMapBuilder est fixé en bas à droite de l'écran (position: fixed) et recouvrait
           le zoom, placé au même endroit dans le canevas. */
@media (max-width: 768px) {
  .mindmap-board__zoom {
    right: auto;
    left: 12px;
  }
}

.mindmap-board__zoom-level {
  min-width: 3.5em;
  text-align: center;
  font-size: 12px;
  font-weight: 600;
  color: var(--slate-900);
}

.mindmap-board {
  width: 100%;
  height: 100%;
  background: var(--slate-100);
  border-radius: 16px;
  overflow: hidden;
  position: relative;
  /* Maj+clic crée un nœud : sans ça, il sélectionne aussi le texte de la page */
  user-select: none;
}

.mindmap-board__svg {
  width: 100%;
  height: 100%;
  cursor: grab;
  /* CHOIX: touch-action none : le glisser au doigt déplace la carte (pointer events) au lieu de faire défiler la page */
  touch-action: none;
}

.mindmap-board__svg:active {
  cursor: grabbing;
}
</style>
