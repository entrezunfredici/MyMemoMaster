<template>
  <div class="grid grid-cols-1 lg:grid-cols-2 lg:grid-rows-1 gap-1.5 bg-grey rounded-[2px] p-1.5">

    <section class="mx-0 md:mx-16 col-span-1 lg:col-span-2 order-2 lg:order-1 p-3 md:p-5 bg-light rounded-[7px] flex flex-col h-full">
      <div class="w-full flex-grow">

        <!-- CHOIX: sur mobile « Retour » et le compteur sont sur une ligne, le titre passe dessous (order-last)
             RAISON: le titre d'un système peut être long (« Cours 9 - Statique des fluides ») ; sur une seule
             ligne à trois colonnes il écrasait le bouton et le compteur -->
        <div class="flex flex-wrap md:flex-nowrap justify-between items-center gap-x-3 gap-y-2 pb-4">
          <button
            @click="confirmExit"
            class="text-primary font-semibold hover:underline whitespace-nowrap shrink-0"
          >
            ← Retour
          </button>
          <h4 class="order-last md:order-none basis-full md:basis-auto text-primary text-lg md:text-2xl subtitle-font font-semibold">
            Session : {{ systemStore.system.name || '...' }}
          </h4>
          <span class="shrink-0 whitespace-nowrap text-sm font-bold text-primary bg-primary/10 px-3 py-1 rounded-full">
            {{ currentIndex + 1 }} / {{ cardStore.dueCards.length }}
          </span>
        </div>

        <div v-if="loading" class="text-center text-gray-light py-10">
          Chargement des cartes...
        </div>

        <!-- Parcours adaptatif : l'étape refusée par le serveur (parcours en pause, terminé ou étape déjà jouée) -->
        <div v-else-if="guidedBlocked" class="text-center py-10" role="status" data-testid="guided-blocked">
          <h3 class="text-2xl font-bold text-primary mb-4">Cette étape n'est plus disponible</h3>
          <p class="mb-6 text-gray-light">Votre parcours de révision a peut-être été mis en pause ou terminé.</p>
          <Button :callback="() => router.push({ name: 'todo' })">Retour à mes tâches</Button>
        </div>

        <div v-else-if="cardStore.dueCards.length === 0" class="text-center py-10">
          <h3 class="text-2xl font-bold text-primary mb-4">Aucune carte à réviser !</h3>
          <p class="mb-6 text-gray-light">Revenez plus tard, vos cartes ne sont pas encore dues.</p>
          <Button v-if="isGuided" :disabled="guidedBusy" :callback="skipEmptyBlock" data-testid="guided-skip">Continuer ma révision</Button>
          <Button v-else :callback="() => router.push('/flashcards')">Retour aux systèmes</Button>
        </div>

        <div v-else-if="!isFinished" class="space-y-4">
          <div id="session-question-statement" class="w-full p-3 bg-white text-dark text-xl text-center font-semibold mt-1">
            <FormulaText :text="currentCard.question?.statement || ''" />
          </div>

          <!-- Réponse ouverte -->
          <div v-if="currentCard.question?.type !== 'mcq'" class="py-2">
            <span class="text-sm font-medium text-gray-light uppercase">Ta Réponse</span>
            <FormulaHelper v-model="userAnswer" :disabled="showFeedback || submitting">
              <textarea aria-label="Saisissez votre réponse"
                v-model="userAnswer"
                :disabled="showFeedback || submitting"
                placeholder="Saisissez votre réponse... (formules entre $…$)"
                class="w-full p-3 rounded-lg text-dark border-2 border-gray-500 focus:border-primary outline-none transition mt-1"
                rows="3"
              />
            </FormulaHelper>
          </div>

          <!-- QCM -->
          <div v-else class="py-2 space-y-2">
            <span id="session-mcq-legend" class="text-sm font-medium text-gray-light uppercase">Choisis la bonne réponse</span>
            <!-- CHOIX: role="radiogroup" + aria-labelledby plutôt que <fieldset>/<legend>
                 RAISON: équivalent ARIA valide au RGAA 11.6/11.7, sans le style par défaut du navigateur pour <fieldset> -->
            <template v-if="currentCard.question.content?.options?.length">
              <div role="radiogroup" aria-labelledby="session-question-statement session-mcq-legend">
              <!-- Options affichées dans un ordre aléatoire (stable pour la carte) ; la valeur envoyée
                   à la correction reste l'indice D'ORIGINE de l'option. -->
              <label
                v-for="{ opt, index } in displayedOptions"
                :key="index"
                class="flex items-center gap-3 p-3 border-2 rounded-lg transition"
                :class="[
                  showFeedback ? 'cursor-default' : 'cursor-pointer',
                  mcqOptClass(String(index), opt),
                ]"
              >
                <input
                  type="radio"
                  :name="`session-mcq`"
                  :value="String(index)"
                  v-model="userAnswer"
                  :disabled="showFeedback || submitting"
                  class="accent-primary shrink-0"
                />
                <span class="text-dark"><FormulaText :text="opt.text || ''" /></span>
              </label>
              </div>
            </template>
            <p v-else class="text-sm text-red-600 italic py-2">
              Options manquantes.
            </p>
          </div>

          <!-- Zone aria-live toujours présente dans le DOM (sinon les lecteurs d'écran
               peuvent rater l'insertion) : le résultat de la correction est annoncé (RGAA 13.x) ;
               le texte ✅/❌ double l'information portée par la couleur (RGAA 3.x) -->
          <div aria-live="polite">
            <div v-if="showFeedback" class="p-4 rounded-lg transition-all" :class="cardStore.lastCorrection?.success ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'">
              <p class="font-bold mb-1">{{ feedbackTitle }}</p>
              <!-- Score IA uniquement pour les questions ouvertes -->
              <p v-if="currentCard.question?.type !== 'mcq'" class="text-sm">
                Score : {{ Math.round((cardStore.lastCorrection?.score || 0) * 100) }}%
                <span class="opacity-80">(réussite à partir de {{ PASS_THRESHOLD_PERCENT }}%)</span>
              </p>
              <p v-if="!cardStore.lastCorrection?.success" class="text-sm italic mt-1">
                Réponse attendue : <FormulaText :text="cardStore.lastCorrection?.correction || ''" />
              </p>
              <p v-if="cardStore.lastCorrection?.explanation" class="text-sm mt-1 opacity-80">
                <FormulaText :text="cardStore.lastCorrection?.explanation" />
              </p>
              <p
                v-if="cardStore.lastCorrection?.degraded"
                class="text-sm mt-1 text-amber-700"
                role="status"
                data-testid="degraded-notice"
              >
                {{ cardStore.lastCorrection?.degraded_message }}
              </p>
              <Button class="mt-4 w-full" :callback="nextStep">Continuer</Button>
            </div>
          </div>

          <div v-if="!showFeedback" class="pb-4 w-full flex justify-center mt-4">
            <Button
              class="w-full"
              :callback="handleValidation"
              :disabled="(!userAnswer && !isGuided) || submitting"
            >
              {{ submitting ? 'Correction en cours...' : validateLabel }}
            </Button>
          </div>
        </div>

        <div v-else class="text-center py-10">
          <h3 class="text-2xl font-bold text-primary mb-4">Session terminée !</h3>
          <p class="mb-2">Vous avez révisé {{ cardStore.dueCards.length }} {{ cardStore.dueCards.length > 1 ? 'cartes' : 'carte' }}.</p>
          <p v-if="averageScorePercent !== null" class="mb-6" data-testid="average-score">
            Score moyen : <strong>{{ averageScorePercent }}%</strong> ·
            {{ cardStore.dueCards.length - errors.length }} réussie(s), {{ errors.length }} à revoir
          </p>
          <!-- Monté une fois la session enregistrée : le bilan du jour (première session, série) est alors fiable -->
          <SessionEncouragement class="mb-6 block" :ready="sessionSaved" :score-percent="averageScorePercent" />
          <!-- Parcours adaptatif : le serveur choisit la suite, le bouton n'est actif qu'une fois l'étape enregistrée -->
          <Button v-if="isGuided" :disabled="!guidedFinished || guidedBusy" :callback="goNextGuided" data-testid="guided-next">
            {{ guidedFinished ? 'Activité suivante' : 'Enregistrement...' }}
          </Button>
          <Button v-else :callback="() => router.push('/flashcards')">Retour aux systèmes</Button>
        </div>

      </div>
    </section>

    <section class="mx-0 md:mx-16 mt-4 md:mt-16 col-span-1 lg:col-span-2 order-2 lg:order-1 p-3 md:p-5 bg-light rounded-[7px] flex flex-col h-full">
      <div v-if="errors.length > 0" class="mb-4">
        <h4 class="text-primary text-lg font-semibold pb-2">Dernières erreurs</h4>
        <div class="flex flex-col gap-2 max-h-32 overflow-y-auto">
          <div v-for="(err, idx) in errors" :key="idx" class="flex justify-between bg-primary/10 rounded-lg px-3 py-2 text-sm">
            <span><FormulaText :text="err.question?.statement || ''" /></span>
          </div>
        </div>
      </div>

      <h4 class="text-primary text-lg font-semibold pb-2">Répartition par boîte</h4>
      <div class="grid grid-cols-5 gap-2 mb-6 text-center">
        <div
          v-for="level in (boxStore.levelsForSystem(systemId).length ? boxStore.levelsForSystem(systemId) : [1, 2, 3, 4, 5])"
          :key="level"
          class="bg-white rounded border border-gray p-1"
        >
          <div class="text-[10px] uppercase text-gray-light font-bold">
            Boîte {{ level }}
          </div>
          <div class="text-sm font-semibold text-primary">
            {{ boxCounts[level] || 0 }}
          </div>
        </div>
      </div>
    </section>


    <ConfirmActionModal :modal="confirmModal" @cancel="closeConfirmModal" @confirm="runConfirmedAction" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import Button from '@/components/ButtonComponent.vue'
import FormulaText from '@/components/FormulaTextComponent.vue'
import FormulaHelper from '@/components/FormulaHelperComponent.vue'
import { normalizeFormulaSyntax } from '@/components/interpreter/interpreter.js'
import { useLeitnerCardStore } from '@/stores/leitnerCards'
import { useLeitnerSystemStore } from '@/stores/leitnerSystems'
import { useLeitnerBoxStore } from '@/stores/leitnerBoxes'
import { useLeitnerReviewSessionStore } from '@/stores/leitnerReviewSessions'
import { shuffledIndices } from '@/helpers/shuffle'
import ConfirmActionModal from '@/components/ConfirmActionModal.vue'
import SessionEncouragement from '@/components/badges/SessionEncouragement.vue'
import { provideConfirmAction } from '@/composables/useConfirmAction'
import { useGuidedActivity } from '@/composables/useGuidedActivity'

const router = useRouter()
const { confirmModal, askConfirm, closeConfirmModal, runConfirmedAction } = provideConfirmAction()
const route = useRoute()
const cardStore = useLeitnerCardStore()
const systemStore = useLeitnerSystemStore()
const boxStore = useLeitnerBoxStore()
const reviewSessionStore = useLeitnerReviewSessionStore()
// Parcours de révision adaptative (?run=&step=) : sans eux, la page reste en mode libre, comportement historique.
const guided = useGuidedActivity()
const { isGuided, finished: guidedFinished, busy: guidedBusy } = guided
// Vrai si le serveur refuse l'étape (parcours en pause ou terminé) : on n'affiche aucune carte.
const guidedBlocked = ref(false)

const systemId = Number(route.params.systemId)

const loading = ref(true)
const currentIndex = ref(0)
const userAnswer = ref('')
const showFeedback = ref(false)
const submitting = ref(false)
const isFinished = ref(false)
const errors = ref([])
// Score (0-1) de chaque carte corrigée — alimente le score moyen de l'écran de fin. Une question
// ouverte compte pour son score ; un QCM compte 1 s'il est juste, 0 sinon (il n'a pas de score IA).
// CHOIX: inclure les QCM dans la moyenne. RAISON: une moyenne limitée aux questions ouvertes ignorait
// un QCM raté (« Score moyen : 100 % — 2 réussies, 1 à revoir » : incohérent avec les décomptes).
const cardScores = ref([])

// CHOIX: seuil recopié du back (MistralGrading.service.js, CORRECT_THRESHOLD = 0.8) pour l'afficher
// RAISON: l'API ne le renvoie pas ; garder les deux valeurs alignées.
const PASS_THRESHOLD_PERCENT = 80

const feedbackTitle = computed(() => {
  const c = cardStore.lastCorrection
  if (!c?.success) return '❌ À revoir'
  // Réussite avec un manque signalé (score < 100 %) : ne pas annoncer « Excellent » en contradiction
  return c.score !== undefined && c.score < 1 && currentCard.value?.question?.type !== 'mcq' ? '✅ Correct' : '✅ Excellent !'
})

const averageScorePercent = computed(() =>
  cardScores.value.length
    ? Math.round((cardScores.value.reduce((a, b) => a + b, 0) / cardScores.value.length) * 100)
    : null
)

// Chronométrage du temps réellement passé sur la session (alimente le KPI
// "Temps total de révision") — démarré une fois les cartes chargées, pas
// pendant le chargement lui-même.
const startedAt = ref(null)
// Nombre de cartes réellement corrigées (submitResponse réussi), indépendant de
// currentIndex/nextStep qui ne servent qu'à la navigation d'écran — voir CHOIX
// sur logSessionProgress ci-dessous.
const reviewedCount = ref(0)
let sessionLogged = false
// Vrai une fois la session terminée ENREGISTRÉE côté API (le message de fin s'appuie sur le bilan du jour)
const sessionSaved = ref(false)

// Parcours adaptatif : ne garde que les cartes du bloc proposé par le serveur, dans son ordre. Le serveur refuse de
// toute façon une réponse hors bloc (400) : ce filtre évite d'afficher des cartes qu'on ne pourrait pas corriger.
const restrictToBlock = (activity) => {
  const ids = activity?.parameters?.cardIds
  if (!Array.isArray(ids) || ids.length === 0) return
  const order = new Map(ids.map((id, index) => [id, index]))
  cardStore.dueCards = cardStore.dueCards
    .filter((card) => order.has(card.idCard))
    .sort((a, b) => order.get(a.idCard) - order.get(b.idCard))
}

// Initialise (ou réinitialise) la session. Rappelée quand l'étape change sans que la page soit remontée : deux blocs
// Leitner consécutifs d'un parcours gardent la même route, seule la query change.
const init = async () => {
  loading.value = true
  currentIndex.value = 0
  userAnswer.value = ''
  showFeedback.value = false
  submitting.value = false
  isFinished.value = false
  errors.value = []
  cardScores.value = []
  reviewedCount.value = 0
  sessionLogged = false
  sessionSaved.value = false
  guidedBlocked.value = false
  guided.reset()

  await Promise.all([
    cardStore.fetchDueCards(systemId),
    systemStore.fetchSystemById(systemId),
    boxStore.fetchBoxes(),
  ])
  if (isGuided.value) {
    const { ok, activity } = await guided.begin()
    if (ok) restrictToBlock(activity)
    else guidedBlocked.value = true
  }
  startedAt.value = Date.now()
  loading.value = false
}

onMounted(init)
watch(() => route.query?.step, (step, previous) => {
  if (step !== previous) init()
})

const currentCard = computed(() => cardStore.dueCards[currentIndex.value])

// Ordre d'affichage des options d'un QCM : mélangé une fois par carte (sinon la bonne réponse, saisie
// en premier à la création, serait toujours en tête et on retiendrait sa POSITION plutôt que sa
// réponse). Conservé pour la carte (pas de remélange à chaque rendu).
const optionOrders = new Map()
const displayedOptions = computed(() => {
  const card = currentCard.value
  const options = card?.question?.content?.options || []
  if (!options.length) return []
  if (optionOrders.get(card.idCard)?.length !== options.length) {
    optionOrders.set(card.idCard, shuffledIndices(options.length))
  }
  return optionOrders.get(card.idCard).map((index) => ({ opt: options[index], index }))
})

const boxCounts = computed(() => {
  const counts = {}
  cardStore.dueCards.forEach(card => {
    const level = card.leitnerBox?.level
    if (level) counts[level] = (counts[level] || 0) + 1
  })
  return counts
})

function mcqOptClass(oiStr, opt) {
  if (!showFeedback.value) {
    return userAnswer.value === oiStr ? 'border-primary bg-primary/10' : 'border-gray'
  }
  if (opt.correct) return 'border-green-500 bg-green-50'
  if (userAnswer.value === oiStr) return 'border-red-400 bg-red-50'
  return 'border-gray'
}

// Parcours guidé : l'étudiant qui ne sait pas peut valider sans réponse (la carte compte comme traitée et ratée) ;
// le libellé le dit clairement. Mode libre : une réponse reste obligatoire.
const validateLabel = computed(() => (isGuided.value && !userAnswer.value ? 'Je ne sais pas' : 'Valider'))

const handleValidation = async () => {
  submitting.value = true
  const answer = normalizeFormulaSyntax(userAnswer.value)
  // Mode libre : appel historique inchangé. Parcours adaptatif : le runId rattache la réponse au parcours.
  const ok = isGuided.value
    ? await cardStore.submitResponse(currentCard.value.idCard, answer, guided.runId.value)
    : await cardStore.submitResponse(currentCard.value.idCard, answer)
  submitting.value = false

  if (!ok) return  // le store a déjà affiché le notif d'erreur

  // Comptée dès la correction réussie, pas à la navigation vers la carte suivante :
  // submitResponse a déjà fait avancer la carte dans ses boîtes côté serveur à ce
  // stade, la garder pour "Continuer" sous-compterait la dernière carte visible si
  // l'utilisateur quitte avant d'avoir cliqué ce bouton.
  reviewedCount.value++

  cardScores.value.push(
    currentCard.value.question?.type === 'mcq'
      ? (cardStore.lastCorrection?.success ? 1 : 0)
      : (cardStore.lastCorrection?.score || 0)
  )
  if (!cardStore.lastCorrection?.success) {
    errors.value.push(currentCard.value)
  }
  showFeedback.value = true
}

// CHOIX: journaliser le temps réellement passé même si l'utilisateur quitte en
// cours de session (confirmExit), plutôt que seulement à la toute fin.
// RAISON: décision initiale du 2026-09-01 (abandon non journalisé) revenue sur
// demande explicite de l'utilisateur — le temps déjà passé sur les cartes
// effectivement corrigées reste une mesure réelle, quelle que soit la façon dont
// la session se termine. Un seul point d'appel pour les deux cas (fin normale et
// sortie anticipée), gardé par `sessionLogged` pour ne jamais journaliser deux
// fois la même session, et par `reviewedCount >= 1` pour ne rien envoyer si
// l'utilisateur quitte avant d'avoir corrigé la moindre carte (le validateur API
// exige cardsReviewed >= 1, et une session à 0 carte n'a rien à mesurer).
// `completed` distingue les deux cas côté API : seule une session menée à son
// terme valide en plus automatiquement une séance planifiée correspondante
// (voir RevisionSession.service.js#validateMatchingSessions) — une sortie
// anticipée reste journalisée pour le temps, mais ne valide rien.
const logSessionProgress = async (completed) => {
  if (sessionLogged || !startedAt.value || reviewedCount.value < 1) return
  sessionLogged = true
  const durationSeconds = Math.round((Date.now() - startedAt.value) / 1000)
  await reviewSessionStore.logSession(systemId, reviewedCount.value, durationSeconds, completed)
  if (completed) sessionSaved.value = true
}

const nextStep = () => {
  if (currentIndex.value < cardStore.dueCards.length - 1) {
    currentIndex.value++
    userAnswer.value = ''
    showFeedback.value = false
    submitting.value = false
  } else {
    isFinished.value = true
    logSessionProgress(true)
    // Parcours adaptatif : enregistre la fin du bloc côté serveur, qui décide de la suite.
    guided.complete()
  }
}

const goNextGuided = () => guided.goNext()

// Bloc sans carte à réviser (elles ne sont plus dues) : on le termine pour que le serveur propose la suite.
const skipEmptyBlock = async () => {
  if (await guided.complete()) await guided.goNext()
}

// Sortie volontaire d'un parcours adaptatif : le travail déjà fait est conservé (bloc terminé avec les cartes
// corrigées), puis le parcours est mis en pause pour ne plus décompter le temps. Reprise depuis « Reprendre ma révision ».
const leaveGuided = async () => {
  if (reviewedCount.value >= 1 && !guidedFinished.value) await guided.complete()
  await guided.pause()
  router.push({ name: 'todo' })
}

const confirmExit = () => {
  if (isGuided.value) {
    askConfirm(
      'Mettre le parcours en pause',
      'Les cartes déjà corrigées sont conservées. Votre parcours sera mis en pause et vous pourrez le reprendre plus tard.',
      () => {
        logSessionProgress(false)
        leaveGuided()
      }
    )
    return
  }
  askConfirm('Quitter la session', 'Attention : la session en cours sera perdue. Voulez-vous vraiment quitter ?', () => {
    logSessionProgress(false)
    router.push('/flashcards')
  })
}
</script>
