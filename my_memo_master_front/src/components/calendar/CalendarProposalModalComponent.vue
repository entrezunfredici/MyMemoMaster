<template>
  <div v-if="open" class="detail-overlay" @click.self="$emit('close')">
    <div class="detail-modal detail-modal--scroll" role="dialog" aria-modal="true" aria-labelledby="proposal-title">
      <div class="detail-modal__header">
        <div class="detail-modal__meta">
          <span class="detail-modal__badge detail-modal__badge--revision">Révision</span>
          <h3 id="proposal-title" class="detail-modal__title">Plan de révision des 7 prochains jours</h3>
        </div>
        <button type="button" class="detail-modal__close" aria-label="Fermer" @click="$emit('close')">
          <XMarkIcon class="size-5" />
        </button>
      </div>

      <div class="create-form">
        <p v-if="loading" class="detail-modal__info" role="status">Calcul de votre plan de révision…</p>

        <template v-else>
          <ul v-if="proposals.length" class="proposal-list">
            <li v-for="(p, index) in proposals" :key="`${p.date}-${p.startTime}`">
              <label class="proposal-item">
                <input v-model="selected" type="checkbox" :value="index" />
                <span>
                  <strong>{{ p.name }}</strong>
                  <span class="proposal-detail">{{ dayLabel(p.date) }}, {{ p.startTime }} – {{ p.endTime }} · {{ cardsLabel(p.cards) }}</span>
                  <span v-if="p.exam" class="proposal-detail">Avant : {{ p.exam.name }} ({{ dayLabel(p.exam.dueDate) }})</span>
                </span>
              </label>
            </li>
          </ul>
          <p v-else class="detail-modal__info">Aucune séance à planifier : pas de carte à réviser ou pas de créneau libre.</p>
          <p v-if="unplacedCards" class="detail-modal__info">
            {{ cardsLabel(unplacedCards) }} sans créneau : élargissez vos disponibilités.
          </p>
          <p v-if="deferredCards" class="detail-modal__info">
            {{ cardsLabel(deferredCards) }} à réviser dans les 7 prochains jours, trop peu nombreuses pour une séance :
            elles seront proposées plus tard, quand il y en aura assez.
          </p>

          <details v-if="preferences" class="proposal-prefs">
            <summary>Mes disponibilités</summary>
            <form class="create-form__field" @submit.prevent="save">
              <fieldset class="proposal-days">
                <legend>Jours</legend>
                <label v-for="(label, i) in DAY_LABELS" :key="label">
                  <input v-model="preferences.days" type="checkbox" :value="i + 1" /> {{ label }}
                </label>
              </fieldset>
              <div class="create-form__row">
                <div class="create-form__field">
                  <label for="pref-start">Pas avant</label>
                  <input id="pref-start" v-model="preferences.startTime" type="time" required />
                </div>
                <div class="create-form__field">
                  <label for="pref-end">Pas après</label>
                  <input id="pref-end" v-model="preferences.endTime" type="time" required />
                </div>
              </div>
              <div class="create-form__row">
                <div class="create-form__field">
                  <label for="pref-duration">Durée maximale (min)</label>
                  <input id="pref-duration" v-model.number="preferences.sessionMinutes" type="number" min="10" max="180" required />
                </div>
                <div class="create-form__field">
                  <label for="pref-max">Max par jour</label>
                  <input id="pref-max" v-model.number="preferences.maxPerDay" type="number" min="1" max="4" required />
                </div>
              </div>
              <div class="create-form__actions">
                <button type="submit" class="btn-cancel" :disabled="busy">Enregistrer et recalculer</button>
              </div>
            </form>
          </details>

          <div class="create-form__actions">
            <button type="button" class="btn-cancel" @click="$emit('close')">Annuler</button>
            <button type="button" class="btn-submit" :disabled="busy || !selected.length" @click="accept">
              {{ selected.length > 1 ? `Ajouter ${selected.length} séances` : 'Ajouter la séance' }}
            </button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>

<script setup>
// Fenêtre « Planifier mes révisions » : plan de révision à cocher et réglage des disponibilités.
// Rien n'est créé tant que l'étudiant n'a pas validé. Classes issues de calendar.css.
import { ref, watch } from 'vue'
import { XMarkIcon } from '@heroicons/vue/24/outline'
import { usePlanningStore } from '@/stores/planning'
import { useRevisionSessionStore } from '@/stores/revisionSessions'
import { useGuidedTourStore } from '@/stores/guidedTour'
import { notif } from '@/helpers/notif'

const DAY_LABELS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

const props = defineProps({
  open: { type: Boolean, default: false },
})
const emit = defineEmits(['close', 'created'])

const planningStore = usePlanningStore()
const revisionStore = useRevisionSessionStore()
const guidedTourStore = useGuidedTourStore()

const loading = ref(false)
const busy = ref(false)
const proposals = ref([])
const unplacedCards = ref(0)
const deferredCards = ref(0) // cartes dues dans la semaine, trop peu nombreuses pour une séance
const selected = ref([]) // indices des propositions cochées
const preferences = ref(null)

const dayLabel = (date) =>
  new Date(`${date}T00:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })
const cardsLabel = (count) => `${count} carte${count > 1 ? 's' : ''}`

async function loadProposals() {
  const data = await planningStore.fetchProposals()
  proposals.value = data?.proposals ?? []
  unplacedCards.value = data?.unplacedCards ?? 0
  deferredCards.value = data?.deferredCards ?? 0
  selected.value = proposals.value.map((_, index) => index)
}

watch(
  () => props.open,
  async (isOpen) => {
    if (!isOpen) return
    loading.value = true
    const [saved] = await Promise.all([planningStore.fetchPreferences(), loadProposals()])
    preferences.value = saved ? { ...saved, days: [...saved.days] } : null
    loading.value = false
  },
  { immediate: true }
)

async function save() {
  busy.value = true
  if (await planningStore.savePreferences(preferences.value)) await loadProposals()
  busy.value = false
}

async function accept() {
  busy.value = true
  const chosen = [...selected.value].sort((a, b) => a - b)
  const added = []
  for (const index of chosen) {
    const { name, date, startTime, endTime, idSystem } = proposals.value[index]
    const ok = await revisionStore.createSession({ name, date, startTime, endTime, idSystem }, { silent: true })
    if (!ok) break
    added.push(index)
  }
  busy.value = false
  if (added.length) {
    // Parcours guidé (étape « Planifiez vos révisions ») : une séance créée valide l'étape,
    // comme pour le formulaire « + » (no-op si le parcours n'est pas actif).
    const created = revisionStore.sessions[revisionStore.sessions.length - 1]
    guidedTourStore.recordLinks({ revisionSessionId: created?.id ?? -1 })
    notif.notify(added.length > 1 ? `${added.length} séances ajoutées.` : 'Séance ajoutée.', 'success')
    emit('created')
  }
  if (added.length === chosen.length) {
    emit('close')
    return
  }
  // Échec en cours de route : les séances déjà créées sortent de la liste pour ne pas être recréées.
  const remaining = chosen.filter((i) => !added.includes(i)).map((i) => proposals.value[i])
  proposals.value = proposals.value.filter((_, i) => !added.includes(i))
  selected.value = remaining.map((p) => proposals.value.indexOf(p))
}
</script>
