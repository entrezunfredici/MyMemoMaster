<template>
  <section
    v-if="openRun"
    class="bg-white border-2 border-primary rounded-xl p-4"
    aria-labelledby="guided-resume-title"
    data-testid="guided-resume-card"
  >
    <h2 id="guided-resume-title" class="text-xl font-bold text-primary">
      <span aria-hidden="true">⏸️</span> {{ title }}
    </h2>
    <p class="text-dark mt-1" data-testid="guided-resume-text">
      Vous pouvez la reprendre là où vous l’avez laissée<template v-if="remainingLabel"> : il vous reste {{ remainingLabel }}</template>.
    </p>
    <div class="mt-3">
      <button type="button" class="px-4 py-2 rounded bg-primary text-on-primary" data-testid="guided-resume-btn" @click="resume">
        Reprendre ma révision
      </button>
    </div>
  </section>
</template>

<script setup>
// Accueil : rappelle une révision adaptative laissée en cours ou en pause (l'étudiant a quitté en plein parcours, le
// serveur l'a mise en pause) et la reprend en un clic. Masqué quand aucun parcours n'est ouvert.
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'

const router = useRouter()
const store = useGuidedRevisionStore()

const openRun = computed(() => store.openRuns?.[0] ?? null)
const title = computed(() => (openRun.value?.status === 'paused' ? 'Votre révision est en pause' : 'Une révision est en cours'))
const remainingLabel = computed(() => {
  const seconds = openRun.value?.remainingSeconds
  return Number.isFinite(seconds) && seconds > 0 ? `${Math.max(1, Math.ceil(seconds / 60))} min` : ''
})

const resume = () => router.push({ name: 'guided-revision', params: { runId: String(openRun.value.runId) } })

onMounted(() => store.fetchOpenRuns())
</script>
