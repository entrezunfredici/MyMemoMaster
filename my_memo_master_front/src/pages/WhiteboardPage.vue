<template>
  <div class="flex h-[calc(100vh-2rem)] w-full flex-col gap-3 p-2">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <router-link to="/whiteboards" class="text-primary underline">← Mes tableaux</router-link>
        <h1 class="text-xl font-bold text-dark" data-testid="whiteboard-name">{{ whiteboard.board.value?.title }}</h1>
      </div>
      <p class="text-sm text-dark/70" role="status" data-testid="whiteboard-save-state">
        {{ saveLabel }}
      </p>
    </header>

    <LoaderComponent v-if="whiteboard.loading.value" />
    <p v-else-if="whiteboard.failed.value" class="text-red-700" data-testid="whiteboard-missing">
      Ce tableau est introuvable ou ne vous est pas accessible.
    </p>
    <template v-else>
      <p v-if="whiteboard.archived.value" class="rounded-lg bg-amber-100 p-2 text-sm text-dark" data-testid="whiteboard-archived">
        Ce tableau est archivé : il est en lecture seule.
      </p>
      <p v-else-if="!whiteboard.canDrawAnywhere.value" class="rounded-lg bg-blue-100 p-2 text-sm text-dark" data-testid="whiteboard-readonly">
        Vous pouvez consulter ce tableau, mais pas y dessiner.
      </p>

      <WhiteboardToolbarComponent
        v-model:tool="tool"
        v-model:color="color"
        v-model:width="width"
        :read-only="readOnly"
        @zoom="(factor) => canvas?.zoomBy(factor)"
        @reset="canvas?.resetView()"
      />

      <div class="min-h-0 flex-1">
        <WhiteboardCanvasComponent
          ref="canvas"
          :title="whiteboard.board.value?.title ?? ''"
          :zones="whiteboard.zones.value"
          :objects="whiteboard.objects.value"
          :tool="tool"
          :color="color"
          :width="width"
          :read-only="readOnly"
          @stroke="onStroke"
          @erase-at="onErase"
        />
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import LoaderComponent from '@/components/LoaderComponent.vue'
import WhiteboardCanvasComponent from '@/components/whiteboard/WhiteboardCanvasComponent.vue'
import WhiteboardToolbarComponent from '@/components/whiteboard/WhiteboardToolbarComponent.vue'
import { useWhiteboardBoard } from '@/composables/useWhiteboardBoard'
import { strokeHit } from '@/helpers/whiteboardGeometry'
import { themeHex } from '@/helpers/themeColors'
import { notif } from '@/helpers/notif'

const route = useRoute()
const whiteboard = useWhiteboardBoard(Number(route.params.id))

const canvas = ref(null)
const tool = ref('pen')
const color = ref(themeHex('--slate-900'))
const width = ref(3)

const readOnly = computed(() => whiteboard.archived.value || !whiteboard.canDrawAnywhere.value)

const saveLabel = computed(() => {
  if (whiteboard.loading.value || whiteboard.failed.value) return ''
  return whiteboard.pendingCount.value > 0 ? 'Enregistrement…' : 'Enregistré'
})

const onStroke = (points) => {
  const style = { color: color.value, width: width.value }
  if (!whiteboard.addStroke(points, style)) {
    notif.notify('Vous ne pouvez pas dessiner à cet endroit.', 'warning')
  }
}

// Gomme : efface le trait le plus haut sous le pointeur
const onErase = ({ x, y }) => {
  const hit = [...whiteboard.objects.value].reverse().find((object) => object.type === 'stroke' && strokeHit(object, x, y))
  if (hit) whiteboard.removeObject(hit.id)
}

// Évite de perdre des traits non envoyés en fermant l'onglet
const warnIfPending = (event) => {
  if (whiteboard.pendingCount.value > 0) {
    event.preventDefault()
    event.returnValue = ''
  }
}

onMounted(() => {
  whiteboard.load()
  window.addEventListener('beforeunload', warnIfPending)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnIfPending)
  whiteboard.flushAll()
})
</script>
