<template>
  <div
    class="flex flex-wrap items-center gap-2 rounded-xl border-2 border-gray-500 bg-white p-2"
    role="toolbar"
    aria-label="Outils du tableau"
  >
    <button
      v-for="item in shownTools"
      :key="item.id"
      type="button"
      class="rounded-lg px-3 py-2 text-sm font-semibold"
      :class="tool === item.id ? 'bg-primary text-on-primary' : 'bg-light text-primary'"
      :aria-pressed="tool === item.id"
      :data-testid="`tool-${item.id}`"
      @click="$emit('update:tool', item.id)"
    >
      {{ item.label }}
    </button>

    <!-- CHOIX: groupe toujours en place, masqué hors gomme par visibility: hidden (ni clavier ni lecteur d'écran)
         RAISON: l'afficher à la demande agrandissait la barre et décalait le tableau sous le pointeur -->
    <template v-if="!readOnly">
      <div
        class="flex items-center gap-1"
        :class="{ invisible: tool !== 'eraser' }"
        role="group"
        aria-label="Mode de la gomme"
        data-testid="eraser-modes"
      >
        <button
          v-for="mode in eraserModes"
          :key="mode.id"
          type="button"
          class="rounded-lg border-2 px-2 py-1 text-sm"
          :class="
            eraserMode === mode.id
              ? 'border-primary bg-primary text-on-primary'
              : 'border-gray-500 bg-white text-dark'
          "
          :aria-pressed="eraserMode === mode.id"
          :title="mode.hint"
          :data-testid="`eraser-mode-${mode.id}`"
          @click="$emit('update:eraserMode', mode.id)"
        >
          {{ mode.label }}
        </button>
      </div>

      <span class="mx-1 h-6 w-px bg-gray-500" aria-hidden="true" />

      <div class="flex items-center gap-1" role="group" aria-label="Couleur du stylo">
        <button
          v-for="swatch in palette"
          :key="swatch.name"
          type="button"
          class="size-7 rounded-full border-2"
          :class="swatch.hex === color ? 'border-primary ring-2 ring-primary' : 'border-gray-500'"
          :style="{ backgroundColor: swatch.hex }"
          :aria-label="swatch.label"
          :aria-pressed="swatch.hex === color"
          @click="$emit('update:color', swatch.hex)"
        />
      </div>

      <label v-if="sizesEraser" class="flex items-center gap-2 text-sm text-dark">
        Taille
        <input
          type="range"
          min="4"
          max="60"
          :value="eraserSize"
          class="w-24"
          aria-label="Taille de la gomme"
          data-testid="eraser-size"
          @input="$emit('update:eraserSize', Number($event.target.value))"
        />
      </label>
      <label v-else class="flex items-center gap-2 text-sm text-dark">
        Épaisseur
        <input
          type="range"
          min="1"
          max="20"
          :value="width"
          class="w-24"
          aria-label="Épaisseur du trait"
          @input="$emit('update:width', Number($event.target.value))"
        />
      </label>
    </template>

    <span class="mx-1 h-6 w-px bg-gray-500" aria-hidden="true" />

    <button
      type="button"
      class="rounded-lg bg-light px-3 py-2 text-sm text-primary"
      aria-label="Zoom avant"
      @click="$emit('zoom', 1.25)"
    >
      +
    </button>
    <button
      type="button"
      class="rounded-lg bg-light px-3 py-2 text-sm text-primary"
      aria-label="Zoom arrière"
      @click="$emit('zoom', 0.8)"
    >
      −
    </button>
    <button
      type="button"
      class="rounded-lg bg-light px-3 py-2 text-sm text-primary"
      @click="$emit('reset')"
    >
      Recentrer
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { themeHex } from '@/helpers/themeColors'

const props = defineProps({
  tool: { type: String, required: true },
  color: { type: String, required: true },
  width: { type: Number, required: true },
  readOnly: { type: Boolean, default: false },
  // Gomme : 'stroke' (supprime le trait touché) ou 'area' (efface comme une vraie gomme)
  eraserMode: { type: String, default: 'stroke' },
  // Rayon de la gomme qui efface (unités du plan)
  eraserSize: { type: Number, default: 12 },
  // Gestionnaire du tableau (non archivé) : l'outil Zones est proposé
  canEditZones: { type: Boolean, default: false }
})
defineEmits([
  'update:tool',
  'update:color',
  'update:width',
  'update:eraserMode',
  'update:eraserSize',
  'zoom',
  'reset'
])

const tools = [
  { id: 'pen', label: 'Stylo', needsWrite: true },
  { id: 'eraser', label: 'Gomme', needsWrite: true },
  { id: 'select', label: 'Sélection', needsWrite: true },
  // CHOIX: « Naviguer » plutôt que « Déplacer » pour la vue
  // RAISON: « Déplacer » se confondait avec le déplacement d'un élément (outil Sélection)
  { id: 'pan', label: 'Naviguer', needsWrite: false },
  { id: 'zone', label: 'Zones', needsWrite: false, managersOnly: true }
]
// CHOIX: outils d'écriture masqués (et non grisés) sans droit d'écrire
// RAISON: un élève qui consulte n'a rien à faire d'un stylo inutilisable ; la page affiche déjà pourquoi
const shownTools = computed(() =>
  tools.filter(
    (item) => (!item.managersOnly || props.canEditZones) && (!item.needsWrite || !props.readOnly)
  )
)

const eraserModes = [
  { id: 'stroke', label: 'Supprimer le trait', hint: 'Supprime en entier chaque trait touché' },
  {
    id: 'area',
    label: 'Effacer',
    hint: 'Efface seulement la partie sous la gomme, comme une vraie gomme'
  }
]

// Avec la gomme qui efface, le curseur règle la taille de la gomme (l'épaisseur du stylo est gardée à part)
const sizesEraser = computed(() => props.tool === 'eraser' && props.eraserMode === 'area')

// Couleurs de trait : enregistrées en base (hex), donc lues dans le thème (voir helpers/themeColors.js)
const palette = [
  { name: 'slate-900', label: 'Noir' },
  { name: 'red-500', label: 'Rouge' },
  { name: 'blue-500', label: 'Bleu' },
  { name: 'green-500', label: 'Vert' },
  { name: 'amber-500', label: 'Orange' },
  { name: 'violet-500', label: 'Violet' }
].map((item) => ({ ...item, hex: themeHex(`--${item.name}`) }))
</script>
