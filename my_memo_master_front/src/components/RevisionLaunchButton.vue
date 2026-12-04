<template>
  <!-- Raccourci du menu : lance (ou reprend) la révision adaptative sans passer par la to-do ni le calendrier. -->
  <!-- Masqué tant qu'il n'y a rien à réviser : un bouton inactif en permanence ne servirait qu'à brouiller le menu. -->
  <button
    v-if="visible"
    type="button"
    class="p-3 rounded-lg text-light bg-primary"
    :aria-label="label"
    :title="label"
    data-testid="revision-launch"
    @click="onClick"
  >
    <PlayIcon class="size-8" />
  </button>
</template>

<script setup>
import { computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { PlayIcon } from '@heroicons/vue/24/solid'
import { useAuthStore } from '@/stores/auth'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'
import { useRevisionSessionStore } from '@/stores/revisionSessions'
import { useStartGuidedRevision } from '@/composables/useStartGuidedRevision'

const router = useRouter()
const authStore = useAuthStore()
const guidedStore = useGuidedRevisionStore()
const sessionStore = useRevisionSessionStore()
const { canGuide, launch } = useStartGuidedRevision()

// Séances d'aujourd'hui que le parcours adaptatif sait réviser
const candidates = computed(() => (sessionStore.todaySessions ?? []).filter(canGuide))
const openRun = computed(() => guidedStore.openRuns?.[0] ?? null)

const visible = computed(() => Boolean(openRun.value) || candidates.value.length > 0)
const label = computed(() => (openRun.value ? 'Reprendre ma révision' : 'Commencer ma révision'))

const onClick = async () => {
  if (openRun.value) {
    await router.push({ name: 'guided-revision', params: { runId: String(openRun.value.runId) } })
  } else if (candidates.value.length === 1) {
    await launch(candidates.value[0])
  } else {
    // Plusieurs séances prévues aujourd'hui : l'étudiant choisit dans la to-do
    await router.push({ name: 'todo' })
  }
}

onMounted(() => {
  if (!authStore.authenticated) return
  sessionStore.fetchTodaySessions()
  guidedStore.fetchOpenRuns()
})
</script>
