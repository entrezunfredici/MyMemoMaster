<template>
  <div class="max-w-3xl mx-auto bg-white rounded-lg shadow-lg p-4 sm:p-8" data-testid="guided-hub">
    <p v-if="loading" class="text-gray-500 py-8" role="status">Chargement de votre révision...</p>

    <div v-else-if="!run" class="py-8" role="status" data-testid="guided-hub-missing">
      <h1 class="text-2xl font-bold text-heading mb-2">Révision introuvable</h1>
      <p class="text-gray-500 mb-4">Ce parcours n’existe pas ou ne vous appartient pas.</p>
      <Button :callback="backToTodo">Retour à mes tâches</Button>
    </div>

    <!-- Bilan : parcours terminé ou plus aucune activité à proposer -->
    <div v-else-if="showSummary" data-testid="guided-summary">
      <h1 class="text-2xl sm:text-3xl font-bold text-heading mb-2">Bilan de votre révision</h1>
      <p class="mb-4 text-dark" data-testid="guided-summary-message">{{ summaryMessage }}</p>

      <template v-if="summary">
        <section aria-labelledby="guided-effort" class="mb-5">
          <h2 id="guided-effort" class="text-lg font-semibold text-primary mb-1">Votre effort</h2>
          <ul class="list-disc pl-5 text-dark">
            <li>Temps de révision : {{ activeTime }}</li>
            <li>Cartes traitées : {{ summary.effort.cardsProcessed }}</li>
            <li>Activités terminées : {{ summary.effort.completedActivities }}</li>
            <li v-if="skippedLabels">Activités passées : {{ skippedLabels }}</li>
          </ul>
        </section>

        <section aria-labelledby="guided-success" class="mb-5">
          <h2 id="guided-success" class="text-lg font-semibold text-primary mb-1">Vos résultats</h2>
          <ul class="list-disc pl-5 text-dark">
            <li v-if="summary.success.recall.sufficient" data-testid="guided-recall">
              {{ Math.round(summary.success.recall.rate) }} % de bonnes réponses du premier coup ({{ summary.success.recall.sample }} cartes)
            </li>
            <li v-else data-testid="guided-recall">
              Données insuffisantes pour estimer votre taux de réussite (moins de 5 réponses fiables).
            </li>
            <li v-if="summary.success.recall.excludedUnreliable > 0">
              {{ summary.success.recall.excludedUnreliable }} réponse(s) corrigée(s) en mode dégradé non comptée(s).
            </li>
            <li v-for="(exercise, index) in summary.success.exercises" :key="index" data-testid="guided-exercise">
              Exercice : {{ exercise.score }} / {{ exercise.total }}<template v-if="exercise.rate !== null"> ({{ Math.round(exercise.rate) }} %)</template>
            </li>
          </ul>
        </section>

        <section v-if="summary.mastery || summary.remaining" aria-labelledby="guided-next" class="mb-5">
          <h2 id="guided-next" class="text-lg font-semibold text-primary mb-1">Et maintenant</h2>
          <ul class="list-disc pl-5 text-dark">
            <li v-if="masteryLine" data-testid="guided-mastery">{{ masteryLine }}</li>
            <li v-if="progressLine" data-testid="guided-progress">{{ progressLine }}</li>
            <li v-if="summary.remaining">{{ summary.remaining.dueCards }} carte(s) encore à revoir aujourd’hui.</li>
            <li v-if="nextReviewLabel">Prochaine échéance : {{ nextReviewLabel }}.</li>
          </ul>
        </section>

        <p class="text-sm text-gray-500 mb-5">
          Terminer une séance ne veut pas dire maîtriser tout le chapitre : vos difficultés restent visibles sur votre carte mentale.
        </p>
        <p v-if="isTerminal && summary.slotValidated" class="mb-5 text-green-700 font-semibold" data-testid="guided-slot-validated">
          Votre séance est validée dans votre calendrier.
        </p>
        <p v-else-if="isTerminal && remainingWork" class="mb-5 text-gray-700" data-testid="guided-slot-remaining">
          {{ remainingWork }}
        </p>
      </template>

      <div class="flex flex-wrap gap-3">
        <Button v-if="!isTerminal" :callback="finish" :disabled="busy" data-testid="guided-finish">Terminer ma révision</Button>
        <template v-else>
          <Button :callback="backToTodo">Retour à mes tâches</Button>
          <button type="button" class="px-4 py-2 rounded-lg border-2 border-gray-500 text-dark font-semibold" @click="planAnother">
            Planifier une autre séance
          </button>
        </template>
      </div>
    </div>

    <!-- Prochaine activité proposée par le serveur -->
    <div v-else data-testid="guided-proposal">
      <h1 class="text-2xl sm:text-3xl font-bold text-heading mb-1">Ma révision</h1>
      <p class="text-sm text-gray-500 mb-5">
        Temps restant : <span class="font-semibold text-dark" data-testid="guided-remaining">{{ formatRemaining(remaining) }}</span>
      </p>

      <section v-if="current" aria-labelledby="guided-proposal-title" class="mb-6">
        <h2 id="guided-proposal-title" class="text-xl font-semibold text-primary">{{ activityLabel(current.type) }}</h2>
        <p class="mt-2 text-dark" data-testid="guided-proposal-reason">{{ reasonMessage(current.reasonCode) }}</p>
        <p v-if="current.estimatedSeconds" class="mt-1 text-sm text-gray-500">
          Environ {{ estimatedMinutes(current.estimatedSeconds) }} min.
        </p>
      </section>

      <p v-if="isPaused" class="mb-4 text-amber-700" role="status" data-testid="guided-paused">
        Votre parcours est en pause : le temps est suspendu.
      </p>

      <div class="flex flex-wrap gap-3">
        <Button :callback="startActivity" :disabled="busy" data-testid="guided-start-activity">
          {{ isPaused ? 'Reprendre' : 'Commencer cette activité' }}
        </Button>
        <button v-if="current" type="button" class="px-4 py-2 rounded-lg border-2 border-gray-500 text-dark font-semibold" :disabled="busy" data-testid="guided-hub-skip" @click="skip">
          Passer cette activité
        </button>
        <button v-if="!isPaused" type="button" class="px-4 py-2 rounded-lg border-2 border-gray-500 text-dark font-semibold" :disabled="busy" data-testid="guided-hub-pause" @click="pause">
          Mettre en pause
        </button>
        <button type="button" class="px-4 py-2 rounded-lg border-2 border-gray-500 text-dark font-semibold" :disabled="busy" data-testid="guided-hub-finish" @click="finish">
          Terminer ma révision
        </button>
      </div>
    </div>

    <ConfirmActionModal :modal="confirmModal" @cancel="closeConfirmModal" @confirm="runConfirmedAction" />
  </div>
</template>

<script setup>
// Accueil du parcours de révision adaptative (C-07.08, spec §8.1 et §8.3) : montre pourquoi le serveur propose
// l'activité suivante et laisse l'étudiant la commencer, la passer, mettre en pause ou terminer ; une fois le parcours
// terminé, affiche le bilan (effort accompli distingué de la réussite).
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Button from '@/components/ButtonComponent.vue'
import ConfirmActionModal from '@/components/ConfirmActionModal.vue'
import { provideConfirmAction } from '@/composables/useConfirmAction'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'
import { routeForActivity, GUIDED_ACTIVITY } from '@/helpers/adaptiveRevisionRoutes'
import {
  activityLabel,
  reasonMessage,
  outcomeMessage,
  remainingWorkMessage,
  formatRemaining,
  estimatedMinutes,
  endReasonFor,
} from '@/helpers/adaptiveRevisionMessages'
import { formatDuration } from '@/helpers/functions'

const route = useRoute()
const router = useRouter()
const store = useGuidedRevisionStore()
const { confirmModal, askConfirm, closeConfirmModal, runConfirmedAction } = provideConfirmAction()

const loading = ref(true)
const busy = ref(false)
const runId = computed(() => Number(route.params.runId))

const run = computed(() => (store.run && store.run.runId === runId.value ? store.run : null))
const current = computed(() => store.current)
const summary = computed(() => store.summary)
const isPaused = computed(() => store.isPaused)
const isTerminal = computed(() => store.isTerminal)
// Le bilan s'affiche quand le parcours est fini, ou quand le serveur n'a plus rien d'autre à proposer
// Un parcours EN PAUSE n'a aucune activité proposée (le serveur n'en expose qu'à un parcours actif) : ce n'est pas la
// fin, on affiche l'écran de reprise et non le bilan (sinon « Reprendre » devient inaccessible depuis cet écran).
const showSummary = computed(
  () => isTerminal.value || current.value?.type === GUIDED_ACTIVITY.SUMMARY || (!current.value && !isPaused.value)
)

// Décompte local du temps restant, rafraîchi chaque seconde
const now = ref(Date.now())
const remaining = computed(() => store.remainingNow(now.value))
const timer = setInterval(() => { now.value = Date.now() }, 1000)
onBeforeUnmount(() => clearInterval(timer))

const summaryMessage = computed(() => {
  if (isTerminal.value) return outcomeMessage(store.run?.outcome ?? summary.value?.outcome) || 'Parcours terminé.'
  return reasonMessage(current.value?.reasonCode) || 'Vous avez fait le tour de ce qui était utile pour cette séance.'
})
const remainingWork = computed(() => remainingWorkMessage(store.run?.requirements ?? summary.value?.requirements))
const activeTime = computed(() => formatDuration(summary.value?.effort.activeSeconds) || 'moins d’une minute')
const skippedLabels = computed(() => (summary.value?.skippedActivities ?? []).map(activityLabel).join(', '))
// La maîtrise M ne compte que les cartes des boîtes 4 et 5 : elle bouge par paliers. On l'explique, et on
// montre à côté la progression réelle (cartes montées d'une boîte / ratées, donc en boîte 1 — où elles pouvaient déjà être).
const masteryLine = computed(() => {
  const mastery = summary.value?.mastery
  if (!mastery || mastery.after === null || mastery.after === undefined) return ''
  const after = Math.round(mastery.after)
  const label = 'Maîtrise de vos cartes (cartes arrivées en boîte 4 ou 5)'
  return mastery.before === null || mastery.before === undefined
    ? `${label} : ${after} %.`
    : `${label} : ${Math.round(mastery.before)} % → ${after} %.`
})
const progressLine = computed(() => {
  const mastery = summary.value?.mastery
  const advanced = mastery?.advancedCards ?? 0
  const reset = mastery?.resetCards ?? 0
  if (advanced + reset === 0) return ''
  const parts = []
  if (advanced > 0) parts.push(`${advanced} carte(s) montée(s) d’une boîte`)
  if (reset > 0) parts.push(`${reset} à revoir en boîte 1`)
  const stable = mastery.before === mastery.after && advanced > 0
  return `${parts.join(', ')}${stable ? ' : la maîtrise n’évolue qu’une fois les cartes arrivées en boîte 4 ou 5' : ''}.`
})
const nextReviewLabel = computed(() => {
  const at = summary.value?.remaining?.nextReviewAt
  return at ? new Date(at).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''
})

const backToTodo = () => router.push({ name: 'todo' })
const planAnother = () => router.push({ name: 'calendar' })

const refreshSummary = async () => {
  if (showSummary.value) await store.fetchSummary(runId.value)
}

// Lance l'activité proposée ; un parcours en pause est d'abord repris (ressources et droits revalidés par le serveur).
const startActivity = async () => {
  busy.value = true
  try {
    if (isPaused.value && !(await store.resume())) return
    const location = routeForActivity(store.current, runId.value)
    if (location) await router.push(location)
    else await refreshSummary()
  } finally {
    busy.value = false
  }
}

const skip = async () => {
  busy.value = true
  try {
    if (await store.skipCurrent()) await refreshSummary()
  } finally {
    busy.value = false
  }
}

const pause = async () => {
  busy.value = true
  try {
    await store.pause()
  } finally {
    busy.value = false
  }
}

const finish = () =>
  askConfirm(
    'Terminer ma révision',
    'Votre travail déjà effectué est conservé. Terminer maintenant clôture ce parcours.',
    async () => {
      busy.value = true
      try {
        const reason = current.value?.type === GUIDED_ACTIVITY.SUMMARY ? current.value.reasonCode : null
        if (await store.finish(endReasonFor(reason))) await store.fetchSummary(runId.value)
      } finally {
        busy.value = false
      }
    }
  )

onMounted(async () => {
  await store.load(runId.value)
  await refreshSummary()
  loading.value = false
})
</script>
