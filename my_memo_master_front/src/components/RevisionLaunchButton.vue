<template>
  <!-- Raccourci de l'accueil : lance (ou reprend) la révision adaptative sans passer par la to-do ni le calendrier. -->
  <!-- Masqué tant qu'il n'y a rien à réviser (ni séance du jour, ni parcours ouvert, ni carte due) : un bouton inactif en permanence ne servirait qu'à brouiller l'accueil. -->
  <button
    v-if="visible"
    type="button"
    class="revision-launch"
    :aria-label="label"
    data-testid="revision-launch"
    data-tour="revision-launch"
    @click="onClick"
  >
    <PlayIcon class="revision-launch__icon" aria-hidden="true" />
    <span class="revision-launch__text">
      <span class="revision-launch__title">{{ label }}</span>
      <span class="revision-launch__subtitle">{{ subtitle }}</span>
    </span>
  </button>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { PlayIcon } from '@heroicons/vue/24/solid'
import { useAuthStore } from '@/stores/auth'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'
import { useKpiStore } from '@/stores/kpi'
import { useRevisionSessionStore } from '@/stores/revisionSessions'
import { useStartGuidedRevision } from '@/composables/useStartGuidedRevision'

const router = useRouter()
const authStore = useAuthStore()
const guidedStore = useGuidedRevisionStore()
const sessionStore = useRevisionSessionStore()
const kpiStore = useKpiStore()
const { canGuide, launch } = useStartGuidedRevision()

// Séances d'aujourd'hui que le parcours adaptatif sait réviser
const candidates = computed(() => (sessionStore.todaySessions ?? []).filter(canGuide))
const openRun = computed(() => guidedStore.openRuns?.[0] ?? null)

// Cartes Leitner dues sans séance du jour à lancer (rien de prévu, ou séance déjà validée par la pratique libre) :
// le serveur crée alors la séance du jour et lance le parcours dessus.
const hasDueCards = computed(() => (kpiStore.kpis?.leitner?.cardsDue ?? 0) > 0)

const visible = computed(() => Boolean(openRun.value) || candidates.value.length > 0 || hasDueCards.value)
const label = 'Parcours de révision guidé'

const subtitle = computed(() => {
  if (openRun.value) return 'Reprenez votre révision là où vous l’avez laissée.'
  if (candidates.value.length > 0) return 'Commencez la séance de révision prévue aujourd’hui.'
  return 'Révisez maintenant vos cartes Leitner à revoir.'
})

const onClick = async () => {
  if (openRun.value) {
    await router.push({ name: 'guided-revision', params: { runId: String(openRun.value.runId) } })
  } else if (candidates.value.length === 1) {
    await launch(candidates.value[0])
  } else if (candidates.value.length === 0) {
    const result = await guidedStore.startNow()
    if (result) await router.push({ name: 'guided-revision', params: { runId: String(result.run.runId) } })
  } else {
    // Plusieurs séances prévues aujourd'hui : l'étudiant choisit dans la to-do
    await router.push({ name: 'todo' })
  }
}

onMounted(() => {
  if (!authStore.authenticated) return
  sessionStore.fetchTodaySessions()
  guidedStore.fetchOpenRuns()
  kpiStore.fetchMyKpis()
})
</script>

<style scoped>
.revision-launch {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
  text-align: left;
  background: var(--indigo-700);
  color: rgb(var(--white));
  border: 2px solid var(--indigo-700);
  border-radius: 12px;
  padding: 16px 20px;
  cursor: pointer;
  transition: box-shadow 0.15s, filter 0.15s;
}

.revision-launch:hover {
  filter: brightness(1.1);
  box-shadow: 0 4px 12px rgb(var(--indigo-500-rgb) / 0.3);
}

.revision-launch__icon {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
}

.revision-launch__text {
  display: flex;
  flex-direction: column;
}

.revision-launch__title {
  font-weight: 700;
  font-size: 18px;
}

.revision-launch__subtitle {
  font-size: 14px;
  opacity: 0.85;
}
</style>
