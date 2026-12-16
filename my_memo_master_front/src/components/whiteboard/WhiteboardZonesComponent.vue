<template>
  <div class="flex flex-col gap-3" data-testid="whiteboard-zones">
    <p class="text-sm text-dark">
      Pour créer une zone, choisissez l'outil <strong>Zones</strong> et tracez un rectangle sur le tableau. Cliquez
      ensuite sur une zone pour la déplacer ou la redimensionner, ou saisissez sa position et sa taille ci-dessous
      (en unités du tableau, depuis son origine en haut à gauche).
    </p>
    <p v-if="rows.length === 0" class="text-sm text-dark/70" data-testid="whiteboard-zones-empty">
      Aucune zone : tout le tableau forme une seule zone.
    </p>
    <ul v-else class="flex flex-col gap-2">
      <li
        v-for="row in rows"
        :key="row.zone.id"
        class="flex flex-col gap-2 rounded-xl border border-gray px-3 py-2"
        :style="{ marginLeft: `${row.depth * 1.25}rem` }"
        data-testid="whiteboard-zone-row"
      >
        <div class="flex flex-wrap items-end gap-2">
          <label class="flex min-w-40 flex-1 flex-col gap-1 text-xs font-semibold text-dark">
            Nom de la zone
            <input
              type="text"
              maxlength="100"
              :value="row.zone.name"
              :disabled="disabled"
              class="rounded-lg border-2 border-gray-500 px-2 py-1 text-sm font-normal"
              @change="(event) => onRename(row.zone, event.target)"
            />
          </label>
          <button
            v-if="confirmingId !== row.zone.id"
            type="button"
            class="rounded-lg bg-light px-3 py-1 text-sm text-red-700"
            :disabled="disabled"
            :aria-label="`Supprimer la zone ${row.zone.name}`"
            @click="confirmingId = row.zone.id"
          >
            Supprimer
          </button>
        </div>
        <fieldset class="flex flex-wrap items-end gap-2">
          <legend class="sr-only">Position et taille de {{ row.zone.name }}</legend>
          <label v-for="field in GEOMETRY_FIELDS" :key="field.key" class="flex w-24 flex-col gap-1 text-xs font-semibold text-dark">
            {{ field.label }}
            <input
              type="number"
              step="1"
              :min="field.min"
              :value="row.zone[field.key]"
              :disabled="disabled"
              class="rounded-lg border-2 border-gray-500 px-2 py-1 text-sm font-normal"
              :data-testid="`zone-${field.key}`"
              @change="(event) => onPlace(row.zone, field.key, event.target)"
            />
          </label>
        </fieldset>
        <p v-if="geometryError[row.zone.id]" class="text-xs text-red-700" role="alert">
          {{ geometryError[row.zone.id] }}
        </p>
        <div v-if="confirmingId === row.zone.id" class="flex flex-wrap items-center gap-2" role="alert">
          <p class="text-sm text-dark">
            Supprimer « {{ row.zone.name }} », les zones qu'elle contient et tous leurs dessins ?
          </p>
          <button type="button" class="rounded-lg bg-red-700 px-3 py-1 text-sm font-semibold text-light" @click="onRemove(row.zone)">
            Supprimer définitivement
          </button>
          <button type="button" class="rounded-lg bg-light px-3 py-1 text-sm text-primary" @click="confirmingId = null">
            Annuler
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup>
// Liste des zones d'un tableau, pour les renommer ou les supprimer (gestionnaire du tableau). C'est aussi
// l'équivalent au clavier de l'outil Zones, qui se manie au pointeur. La zone par défaut (« tout le tableau »)
// n'y figure pas : elle ne se supprime pas.
import { computed, reactive, ref } from 'vue'
import { MIN_ZONE_SIZE, zoneTree } from '@/helpers/whiteboardZones'

// Champs de géométrie saisissables : équivalent clavier du glisser et des poignées de l'outil Zones
const GEOMETRY_FIELDS = [
  { key: 'x', label: 'X', min: null },
  { key: 'y', label: 'Y', min: null },
  { key: 'width', label: 'Largeur', min: MIN_ZONE_SIZE },
  { key: 'height', label: 'Hauteur', min: MIN_ZONE_SIZE },
]

const props = defineProps({
  zones: { type: Array, required: true },
  // Fonctions de la page (useWhiteboardZones) : elles renvoient true si le serveur a accepté
  rename: { type: Function, required: true },
  place: { type: Function, required: true },
  remove: { type: Function, required: true },
  disabled: { type: Boolean, default: false },
})

const confirmingId = ref(null)
// Message d'erreur de saisie par zone (valeur non numérique, taille trop petite)
const geometryError = reactive({})

const rows = computed(() => zoneTree(props.zones).filter(({ zone }) => !zone.isDefault))

async function onRename(zone, input) {
  const ok = await props.rename(zone.id, input.value)
  // Refus du serveur ou nom vide : le champ reprend le nom enregistré
  if (!ok) input.value = zone.name
}

async function onPlace(zone, key, input) {
  const value = Number(input.value)
  const isSize = key === 'width' || key === 'height'
  let error = ''
  if (input.value.trim() === '' || !Number.isFinite(value)) error = 'Saisissez un nombre.'
  else if (isSize && value < MIN_ZONE_SIZE) error = `La largeur et la hauteur valent au moins ${MIN_ZONE_SIZE}.`
  geometryError[zone.id] = error
  if (error) {
    input.value = zone[key]
    return
  }
  const rect = { x: zone.x, y: zone.y, width: zone.width, height: zone.height, [key]: value }
  const ok = await props.place(zone.id, rect)
  // Refus du serveur : le champ reprend la valeur enregistrée
  if (!ok) input.value = zone[key]
}

async function onRemove(zone) {
  confirmingId.value = null
  await props.remove(zone.id)
}
</script>
