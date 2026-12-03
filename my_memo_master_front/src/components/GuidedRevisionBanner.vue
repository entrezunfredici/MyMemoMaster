<script setup>
// Bandeau du parcours de révision adaptative (C-07.08, spec §8.1) : affiché au-dessus de la carte mentale, de la session
// Leitner et de l'exercice quand l'URL porte ?run=&step=. Il montre l'activité en cours, pourquoi elle est proposée et le
// temps restant, et offre « Continuer », « Passer », « Pause » et « Terminer ». Hors parcours, il n'affiche rien.
import { ref, computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'
import { GUIDED_CHANGE_EVENT, parseGuidedQuery, routeForActivity } from '@/helpers/adaptiveRevisionRoutes'
import { activityLabel, reasonMessage, formatRemaining, endReasonFor } from '@/helpers/adaptiveRevisionMessages'
import ConfirmActionModal from '@/components/ConfirmActionModal.vue'
import { provideConfirmAction } from '@/composables/useConfirmAction'

const TOOL_ROUTES = ['flashcardssession', 'mindmaps', 'exercise-detail']

const route = useRoute()
const router = useRouter()
const store = useGuidedRevisionStore()
const { confirmModal, askConfirm, closeConfirmModal, runConfirmedAction } = provideConfirmAction()

// Parcours et étape de l'écran affiché ; null hors d'un écran d'outil ou sans ?run=&step=
const ids = computed(() => (TOOL_ROUTES.includes(route?.name) ? parseGuidedQuery(route.query) : null))
const visible = computed(() => ids.value !== null && store.run?.runId === ids.value.runId)

const current = computed(() => store.current)
const activeLabel = computed(() => (current.value ? activityLabel(current.value.type) : ''))
const reason = computed(() => (current.value ? reasonMessage(current.value.reasonCode) : ''))

// L'étape affichée est-elle l'activité en cours du parcours ? Sinon « Continuer » y ramène.
const onCurrentActivity = computed(() => Boolean(current.value) && current.value.stepId === ids.value?.stepId)

// Décompte à l'écran : la vue du serveur moins le temps écoulé depuis sa réception, rafraîchi chaque seconde.
const now = ref(Date.now())
let timer = null
const remaining = computed(() => store.remainingNow(now.value))
const timeUp = computed(() => store.isActive && remaining.value <= 0)

const startTicking = () => {
  if (timer) return
  timer = setInterval(() => { now.value = Date.now() }, 1000)
}
const stopTicking = () => {
  if (timer) clearInterval(timer)
  timer = null
}
watch(() => visible.value && store.isActive, (active) => (active ? startTicking() : stopTicking()), { immediate: true })

const reload = () => {
  if (ids.value) store.load(ids.value.runId)
}
// Recharge à l'arrivée sur un écran de parcours et à chaque changement d'étape ou d'état annoncé par un écran.
watch(() => [ids.value?.runId, ids.value?.stepId], reload, { immediate: true })
onMounted(() => window.addEventListener(GUIDED_CHANGE_EVENT, reload))
onBeforeUnmount(() => {
  window.removeEventListener(GUIDED_CHANGE_EVENT, reload)
  stopTicking()
})

const goToHub = () => router.push({ name: 'guided-revision', params: { runId: String(store.run.runId) } })

// Suit l'activité que le serveur propose maintenant : l'outil correspondant, ou le bilan.
const goToCurrent = async () => {
  const location = routeForActivity(store.current, store.run.runId)
  await (location ? router.push(location) : goToHub())
}

const handleSkip = async () => {
  if (await store.skipCurrent()) await goToCurrent()
}

// La pause fige le temps et interrompt l'étape en cours ; on revient à l'accueil du parcours pour la reprendre.
const handlePause = async () => {
  if (await store.pause()) await goToHub()
}

const handleResume = async () => {
  if (await store.resume()) await goToCurrent()
}

const handleFinish = () =>
  askConfirm(
    'Terminer ma révision',
    'Votre travail déjà effectué est conservé. Terminer maintenant clôture ce parcours.',
    async () => {
      if (await store.finish(endReasonFor(current.value?.type === 'SUMMARY' ? current.value.reasonCode : null))) await goToHub()
    }
  )
</script>

<template>
  <section v-if="visible" class="guided-banner" aria-label="Parcours de révision">
    <div class="guided-banner__info">
      <div class="guided-banner__header">
        <span class="guided-banner__title">Parcours de révision</span>
        <span v-if="!store.isTerminal" class="guided-banner__time" role="timer" aria-live="off" data-testid="guided-time">
          <span class="guided-banner__time-label">Temps restant</span> {{ formatRemaining(remaining) }}
        </span>
      </div>

      <template v-if="store.isTerminal">
        <p class="guided-banner__label">Ce parcours est terminé.</p>
      </template>
      <template v-else-if="store.isPaused">
        <p class="guided-banner__label">Parcours en pause</p>
        <p class="guided-banner__hint">Le temps est suspendu. Reprenez quand vous êtes prêt.</p>
      </template>
      <template v-else>
        <p class="guided-banner__label" data-testid="guided-activity">{{ activeLabel }}</p>
        <p v-if="timeUp" class="guided-banner__hint" role="status" data-testid="guided-time-up">
          Le temps prévu est écoulé : terminez votre réponse en cours, puis clôturez votre révision.
        </p>
        <p v-else-if="reason" class="guided-banner__hint" data-testid="guided-reason">{{ reason }}</p>
      </template>
    </div>

    <div class="guided-banner__actions">
      <template v-if="store.isTerminal">
        <button type="button" class="guided-banner__btn guided-banner__btn--primary" @click="goToHub">Voir le bilan</button>
      </template>
      <template v-else-if="store.isPaused">
        <button type="button" class="guided-banner__btn guided-banner__btn--primary" @click="handleResume">Reprendre</button>
        <button type="button" class="guided-banner__btn guided-banner__btn--secondary" @click="handleFinish">Terminer</button>
      </template>
      <template v-else>
        <button
          v-if="!onCurrentActivity"
          type="button"
          class="guided-banner__btn guided-banner__btn--primary"
          data-testid="guided-continue"
          @click="goToCurrent"
        >
          Continuer
        </button>
        <button type="button" class="guided-banner__btn guided-banner__btn--secondary" data-testid="guided-skip" @click="handleSkip">Passer</button>
        <button type="button" class="guided-banner__btn guided-banner__btn--secondary" data-testid="guided-pause" @click="handlePause">Pause</button>
        <button
          type="button"
          class="guided-banner__btn"
          :class="timeUp ? 'guided-banner__btn--primary' : 'guided-banner__btn--secondary'"
          data-testid="guided-finish"
          @click="handleFinish"
        >
          Terminer
        </button>
      </template>
    </div>
  </section>

  <ConfirmActionModal :modal="confirmModal" @cancel="closeConfirmModal" @confirm="runConfirmedAction" />
</template>

<style scoped>
/* Fond blanc explicite — règle projet pour les panneaux superposés */
.guided-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  background: rgb(var(--white));
  border: 2px solid var(--indigo-500);
  border-radius: 12px;
  padding: 12px 16px;
  margin: 0 16px 16px 0;
  box-shadow: 0 4px 12px rgb(var(--indigo-500-rgb) / 0.15);
}

.guided-banner__info {
  min-width: 0;
  flex: 1;
}

.guided-banner__header {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.guided-banner__title {
  font-weight: 700;
  color: var(--indigo-700);
  font-size: 14px;
}

.guided-banner__time {
  font-size: 12px;
  font-weight: 700;
  color: var(--gray-800);
  background: var(--indigo-50);
  border-radius: 9999px;
  padding: 2px 10px;
  font-variant-numeric: tabular-nums;
}

.guided-banner__time-label {
  font-weight: 600;
  color: var(--gray-600);
}

.guided-banner__label {
  font-weight: 600;
  color: var(--gray-800);
  font-size: 15px;
  margin-top: 2px;
}

.guided-banner__hint {
  font-size: 13px;
  color: var(--gray-500);
  margin-top: 1px;
}

.guided-banner__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.guided-banner__btn {
  border-radius: 8px;
  padding: 8px 14px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
  white-space: nowrap;
}

.guided-banner__btn--primary {
  background: var(--indigo-600);
  color: rgb(var(--white));
  border: 1px solid var(--indigo-700);
}

.guided-banner__btn--primary:hover {
  background: var(--indigo-700);
}

.guided-banner__btn--secondary {
  background: rgb(var(--white));
  color: var(--indigo-700);
  border: 1px solid var(--indigo-200);
}

.guided-banner__btn--secondary:hover {
  background: var(--indigo-50);
}
</style>
