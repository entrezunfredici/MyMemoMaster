<template>
  <div class="flex flex-wrap items-center gap-2 rounded-xl border-2 border-gray-500 bg-white p-2" role="toolbar" aria-label="Outils du tableau">
    <button
      v-for="item in tools"
      :key="item.id"
      type="button"
      class="rounded-lg px-3 py-2 text-sm font-semibold"
      :class="tool === item.id ? 'bg-primary text-on-primary' : 'bg-light text-primary'"
      :aria-pressed="tool === item.id"
      :disabled="item.needsWrite && readOnly"
      :data-testid="`tool-${item.id}`"
      @click="$emit('update:tool', item.id)"
    >
      {{ item.label }}
    </button>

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

    <label class="flex items-center gap-2 text-sm text-dark">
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

    <span class="mx-1 h-6 w-px bg-gray-500" aria-hidden="true" />

    <button type="button" class="rounded-lg bg-light px-3 py-2 text-sm text-primary" aria-label="Zoom avant" @click="$emit('zoom', 1.25)">+</button>
    <button type="button" class="rounded-lg bg-light px-3 py-2 text-sm text-primary" aria-label="Zoom arrière" @click="$emit('zoom', 0.8)">−</button>
    <button type="button" class="rounded-lg bg-light px-3 py-2 text-sm text-primary" @click="$emit('reset')">Recentrer</button>
  </div>
</template>

<script setup>
import { themeHex } from '@/helpers/themeColors'

defineProps({
  tool: { type: String, required: true },
  color: { type: String, required: true },
  width: { type: Number, required: true },
  readOnly: { type: Boolean, default: false },
})
defineEmits(['update:tool', 'update:color', 'update:width', 'zoom', 'reset'])

const tools = [
  { id: 'pen', label: 'Stylo', needsWrite: true },
  { id: 'eraser', label: 'Gomme', needsWrite: true },
  { id: 'pan', label: 'Déplacer', needsWrite: false },
]

// Couleurs de trait : enregistrées en base (hex), donc lues dans le thème (voir helpers/themeColors.js)
const palette = [
  { name: 'slate-900', label: 'Noir' },
  { name: 'red-500', label: 'Rouge' },
  { name: 'blue-500', label: 'Bleu' },
  { name: 'green-500', label: 'Vert' },
  { name: 'amber-500', label: 'Orange' },
  { name: 'violet-500', label: 'Violet' },
].map((item) => ({ ...item, hex: themeHex(`--${item.name}`) }))
</script>
