<template>
  <div class="max-w-2xl mx-auto bg-white rounded-lg shadow-lg p-4 sm:p-8" data-testid="guided-start">
    <h1 class="text-2xl sm:text-3xl font-bold text-heading mb-2">Parcours de révision guidé</h1>

    <p v-if="loading" class="text-gray-500 py-8" role="status">Chargement de la séance...</p>

    <div v-else-if="!session" class="py-8" role="status" data-testid="guided-start-missing">
      <p class="text-gray-500 mb-4">Cette séance est introuvable.</p>
      <Button :callback="backToTodo">Retour à mes tâches</Button>
    </div>

    <form v-else class="space-y-6" @submit.prevent="submit">
      <section aria-labelledby="guided-start-session">
        <h2 id="guided-start-session" class="text-lg font-semibold text-primary">{{ session.name }}</h2>
        <p class="text-sm text-gray-500">{{ formatSessionDate(session) }}</p>
        <p v-if="session.leitnerSystem" class="text-sm text-gray-500">Cartes : {{ session.leitnerSystem.name }}</p>
        <p v-if="session.test" class="text-sm text-gray-500">Exercices : {{ session.test.name }}</p>
        <p class="mt-3 text-sm text-dark">
          My Memo Master choisit pour vous la meilleure activité à chaque étape (carte mentale, cartes à revoir, exercices),
          selon vos résultats et le temps disponible. Vous pouvez passer une étape, mettre en pause ou terminer à tout moment.
        </p>
      </section>

      <div v-if="warnings.length" class="rounded-lg border-2 border-yellow-700 bg-yellow-50 p-3 text-sm text-dark" role="status" data-testid="guided-start-warnings">
        <p class="font-semibold mb-1">À savoir avant de commencer</p>
        <ul class="list-disc pl-5 space-y-1">
          <li v-for="warning in warnings" :key="warning.code" :data-testid="`guided-start-warning-${warning.code}`">{{ warning.text }}</li>
        </ul>
      </div>

      <div>
        <label for="guided-start-minutes" class="block text-sm font-medium text-dark mb-1">Durée à consacrer (minutes)</label>
        <input
          id="guided-start-minutes"
          v-model.number="minutes"
          type="number"
          min="1"
          max="240"
          inputmode="numeric"
          class="w-full sm:w-40 p-2 rounded-lg text-dark border-2 border-gray-500 focus:border-primary outline-none"
          :aria-invalid="minutesError ? 'true' : 'false'"
          :aria-describedby="minutesError ? 'guided-start-minutes-error' : 'guided-start-minutes-hint'"
        />
        <p v-if="minutesError" id="guided-start-minutes-error" class="text-sm text-red-700 mt-1" role="alert">{{ minutesError }}</p>
        <p v-else id="guided-start-minutes-hint" class="text-sm text-gray-500 mt-1">Prévu au calendrier : {{ plannedLabel }}.</p>
      </div>

      <div class="flex items-start gap-3">
        <input id="guided-start-new" v-model="chapterIsNew" type="checkbox" class="mt-1 accent-primary" />
        <label for="guided-start-new" class="text-sm text-dark">
          C’est un nouveau chapitre pour moi
          <span class="block text-gray-500">Vous commencerez alors par consulter votre carte mentale.</span>
        </label>
      </div>

      <div class="flex flex-wrap gap-3">
        <Button :callback="submit" :disabled="starting || Boolean(minutesError)">
          {{ starting ? 'Démarrage...' : 'Commencer ma révision' }}
        </Button>
        <button type="button" class="px-4 py-2 rounded-lg border-2 border-gray-500 text-dark font-semibold" @click="backToTodo">
          Annuler
        </button>
      </div>
    </form>
  </div>
</template>

<script setup>
// Écran de préparation d'un parcours de révision adaptative (C-07.08, spec §8.1) : rappelle la séance, la durée et permet
// d'indiquer un chapitre nouveau, ce que le serveur ne peut pas deviner (spec §4.4). Crée le parcours puis ouvre son accueil.
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from '@/components/ButtonComponent.vue'
import { useRevisionSessionStore } from '@/stores/revisionSessions'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'
import { useLeitnerCardStore } from '@/stores/leitnerCards'
import { formatSessionDate } from '@/helpers/calendar'
import { formatDuration } from '@/helpers/functions'

const MIN_MINUTES = 1
const MAX_MINUTES = 240
const DEFAULT_MINUTES = 30

const route = useRoute()
const router = useRouter()
const sessionStore = useRevisionSessionStore()
const guidedStore = useGuidedRevisionStore()
const cardStore = useLeitnerCardStore()

const loading = ref(true)
const starting = ref(false)
const chapterIsNew = ref(false)
const minutes = ref(DEFAULT_MINUTES)
// Cartes à revoir maintenant dans le système de la séance ; null tant qu'inconnu (pas de système, ou chargement en échec)
const dueCount = ref(null)

const session = computed(() => {
  const loaded = sessionStore.session
  return loaded && String(loaded.id) === String(route.params.sessionId) ? loaded : null
})

// Durée du créneau planifié, en minutes (0 si les horaires sont absents ou incohérents)
const plannedMinutes = computed(() => {
  const toMinutes = (time) => {
    const [h, m] = String(time || '').split(':').map(Number)
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN
  }
  const span = toMinutes(session.value?.endTime) - toMinutes(session.value?.startTime)
  return Number.isFinite(span) && span > 0 ? span : 0
})
const plannedLabel = computed(() => (plannedMinutes.value ? formatDuration(plannedMinutes.value * 60) : 'aucune durée'))

const minutesError = computed(() => {
  const value = minutes.value
  if (!Number.isInteger(value) || value < MIN_MINUTES || value > MAX_MINUTES) {
    return `La durée doit être un nombre entier de minutes entre ${MIN_MINUTES} et ${MAX_MINUTES}.`
  }
  return ''
})

// Séance lancée avant sa date, ou système sans carte due : le moteur ne propose alors presque rien et la révision
// s'arrête aussitôt (bilan de quelques secondes). On prévient AVANT de la créer, sans bloquer : l'étudiant décide.
const todayIso = () => {
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}
const warnings = computed(() => {
  const list = []
  const date = String(session.value?.date || '').slice(0, 10)
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date > todayIso()) {
    const [y, m, d] = date.split('-').map(Number)
    const label = new Date(y, m - 1, d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
    list.push({ code: 'early', text: `Cette séance est prévue le ${label} : vous la lancez en avance.` })
  }
  if (dueCount.value === 0) {
    list.push({
      code: 'no-due',
      text: 'Aucune carte de ce système n’est à revoir pour le moment : votre révision risque d’être très courte.',
    })
  }
  return list
})

const backToTodo = () => router.push({ name: 'todo' })

const submit = async () => {
  if (starting.value || minutesError.value) return
  starting.value = true
  const result = await guidedStore.start(Number(route.params.sessionId), {
    allocatedSeconds: minutes.value * 60,
    chapterIsNew: chapterIsNew.value,
  })
  starting.value = false
  if (result) await router.push({ name: 'guided-revision', params: { runId: String(result.run.runId) } })
}

onMounted(async () => {
  await sessionStore.fetchSessionById(Number(route.params.sessionId))
  if (plannedMinutes.value) minutes.value = Math.min(plannedMinutes.value, MAX_MINUTES)
  loading.value = false
  const systemId = session.value?.idSystem
  if (systemId && (await cardStore.fetchDueCards(systemId))) dueCount.value = cardStore.dueCards.length
})
</script>
