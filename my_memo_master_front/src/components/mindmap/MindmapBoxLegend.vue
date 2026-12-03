<script setup>
import { computed } from 'vue'
import { useMindMapBuilderStore } from '@/stores/mindmapBuilder'

// Légende des couleurs de la carte mentale : la couleur d'un nœud est celle de la boîte Leitner de sa
// flashcard liée. Ce n'est PAS le score de la séance en cours — sans cette explication, deux nœuds
// réussis de la même façon pendant une séance pouvaient avoir des couleurs différentes sans raison apparente.
// Le texte de chaque entrée porte l'information : la pastille de couleur seule ne suffit jamais (RGAA 3.1).
const store = useMindMapBuilderStore()
const entries = computed(() => store.boxLegend ?? [])
</script>

<template>
  <section v-if="entries.length" class="box-legend" aria-labelledby="box-legend-title" data-testid="mindmap-box-legend">
    <h2 id="box-legend-title" class="box-legend__title">Couleurs des nœuds</h2>
    <p class="box-legend__text">
      La couleur d’un nœud est celle de la boîte Leitner de sa flashcard (boîte 1 = à revoir souvent). Ce n’est pas
      votre score de la séance. Un nœud sans flashcard reste neutre.
    </p>
    <ul class="box-legend__list">
      <li v-for="entry in entries" :key="`${entry.level}-${entry.color}`" class="box-legend__item">
        <span class="box-legend__swatch" :style="{ background: entry.color }" aria-hidden="true" />
        Boîte {{ entry.level }}
      </li>
    </ul>
  </section>
</template>

<style scoped>
.box-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 16px;
  padding: 8px 20px;
  background: rgb(var(--white));
  border-bottom: 1px solid var(--slate-200);
  font-size: 13px;
  color: var(--slate-800);
  flex-shrink: 0;
}

.box-legend__title {
  font-size: 13px;
  font-weight: 700;
}

.box-legend__text {
  flex: 1 1 280px;
  min-width: 0;
}

.box-legend__list {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  list-style: none;
  margin: 0;
  padding: 0;
}

.box-legend__item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
}

.box-legend__swatch {
  width: 14px;
  height: 14px;
  border-radius: 999px;
  border: 1px solid var(--slate-600);
}
</style>
