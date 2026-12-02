<template>
  <div class="space-y-4">
    <section class="rounded-2xl border-2 border-gray bg-white p-4 shadow-sm space-y-3">
      <div>
        <h2 class="text-lg font-semibold text-dark">Vacances de l'établissement</h2>
        <p class="text-sm text-dark/70">
          Pendant les vacances, les cours et les examens récurrents ne sont pas créés ; les révisions restent possibles.
          Le réglage s'applique aux événements créés ensuite : les événements existants ne sont pas modifiés.
        </p>
      </div>

      <div class="flex flex-wrap items-end gap-2">
        <label class="text-sm font-medium text-dark">
          Planning de vacances
          <select v-model="choice" class="mt-1 block rounded-lg border border-gray-500 bg-white px-3 py-1.5 text-sm font-normal">
            <option :value="null">Aucune vacance</option>
            <option v-for="schedule in officialSchedules" :key="schedule.id" :value="schedule.id">
              {{ schedule.name }} (officiel)
            </option>
            <option v-for="schedule in privateSchedules" :key="schedule.id" :value="schedule.id">
              {{ schedule.name }}
            </option>
          </select>
        </label>
        <button type="button" :disabled="!etabId || choice === currentChoice"
          class="rounded-lg bg-primary px-4 py-2 text-sm text-on-primary hover:bg-primary-dark transition disabled:opacity-50"
          @click="saveChoice">
          Enregistrer
        </button>
      </div>

      <p v-if="currentSchedule?.zone && !currentSchedule.periods.length" class="text-sm text-dark/70">
        Ce planning officiel n'a pas encore de dates : il est mis à jour automatiquement depuis data.education.gouv.fr.
      </p>
      <ul v-if="currentSchedule?.periods.length" class="space-y-1 text-sm text-dark/70" aria-label="Périodes de vacances appliquées">
        <li v-for="period in currentSchedule.periods" :key="period.startDate + period.label">
          {{ period.label }} : du {{ formatDate(period.startDate) }} au {{ formatDate(period.endDate) }}
        </li>
      </ul>
    </section>

    <section class="rounded-2xl border-2 border-gray bg-white p-4 shadow-sm space-y-3">
      <div>
        <h3 class="text-base font-semibold text-dark">Plannings propres à l'établissement</h3>
        <p class="text-sm text-dark/70">Visibles par votre établissement uniquement.</p>
      </div>

      <p v-if="!privateSchedules.length && !editing" class="text-sm text-dark/70">Aucun planning personnalisé.</p>
      <ul class="space-y-1">
        <li v-for="schedule in privateSchedules" :key="schedule.id" class="flex flex-wrap items-center justify-between gap-2 text-sm text-dark">
          <span>{{ schedule.name }} · {{ schedule.periods.length }} période(s)</span>
          <span class="flex gap-2">
            <button type="button" class="rounded-lg px-3 py-1 text-primary hover:bg-primary/10" @click="startEdit(schedule)">Modifier</button>
            <button type="button" class="rounded-lg px-3 py-1 text-red-700 hover:bg-red-50" @click="remove(schedule)">Supprimer</button>
          </span>
        </li>
      </ul>

      <form v-if="editing" class="space-y-2 rounded-xl border border-gray-500 p-3" @submit.prevent="saveSchedule">
        <label class="block text-sm text-dark">
          Nom du planning
          <input v-model="form.name" type="text" maxlength="100" class="mt-1 block w-full max-w-sm rounded-lg border border-gray-500 px-3 py-1.5 text-sm" />
        </label>
        <div v-for="(period, index) in form.periods" :key="index" class="flex flex-wrap items-end gap-2">
          <label class="text-sm text-dark">
            Nom
            <input v-model="period.label" type="text" maxlength="100" class="mt-1 block rounded-lg border border-gray-500 px-3 py-1.5 text-sm" />
          </label>
          <label class="text-sm text-dark">
            Du
            <input v-model="period.startDate" type="date" class="mt-1 block rounded-lg border border-gray-500 px-3 py-1.5 text-sm" />
          </label>
          <label class="text-sm text-dark">
            Au (inclus)
            <input v-model="period.endDate" type="date" class="mt-1 block rounded-lg border border-gray-500 px-3 py-1.5 text-sm" />
          </label>
          <button type="button" class="rounded-lg px-3 py-1.5 text-sm text-red-700 hover:bg-red-50" @click="form.periods.splice(index, 1)">
            Retirer
          </button>
        </div>
        <button type="button" class="rounded-lg bg-primary/10 px-3 py-1.5 text-sm text-primary hover:bg-primary/20 transition" @click="addPeriod">
          Ajouter une période
        </button>
        <p v-if="error" role="alert" class="text-sm text-red-700">{{ error }}</p>
        <div class="flex gap-2">
          <button type="submit" class="rounded-lg bg-primary px-4 py-2 text-sm text-on-primary hover:bg-primary-dark transition">Enregistrer le planning</button>
          <button type="button" class="rounded-lg px-4 py-2 text-sm text-dark hover:bg-gray-100" @click="editing = false">Annuler</button>
        </div>
      </form>
      <button v-else type="button" class="rounded-lg bg-primary/10 px-3 py-1.5 text-sm text-primary hover:bg-primary/20 transition" @click="startEdit(null)">
        Créer un planning
      </button>
    </section>
  </div>
</template>

<script setup>
// Onglet « Vacances » de l'établissement : choix du planning (aucun, zone A/B/C officielle ou planning propre) et
// gestion des plannings propres de l'établissement.
import { computed, reactive, ref, watch } from 'vue'
import { useEtablissementStore } from '@/stores/etablissement'
import { useConfirmAction } from '@/composables/useConfirmAction'

const props = defineProps({
  // Identifiant de l'établissement (null tant qu'il n'est pas résolu)
  etabId: { type: Number, default: null },
})

const etabStore = useEtablissementStore()
const askConfirm = useConfirmAction()

const currentChoice = computed(() => etabStore.holidays?.scheduleId ?? null)
const currentSchedule = computed(() => etabStore.schedules.find((s) => s.id === currentChoice.value) || null)
const officialSchedules = computed(() => etabStore.schedules.filter((s) => s.etablissementId === null))
const privateSchedules = computed(() => etabStore.schedules.filter((s) => s.etablissementId !== null))

const choice = ref(currentChoice.value)
watch(currentChoice, (value) => { choice.value = value })

watch(
  () => props.etabId,
  (id) => { if (id && !etabStore.holidays) etabStore.fetchHolidays(id) },
  { immediate: true }
)

const formatDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('fr-FR')

const saveChoice = () => etabStore.chooseSchedule(props.etabId, choice.value)

// ── Plannings propres ─────────────────────────────────────────────────────

const editing = ref(false)
const editedId = ref(null)
const error = ref('')
const form = reactive({ name: '', periods: [] })

function startEdit(schedule) {
  editedId.value = schedule?.id ?? null
  form.name = schedule?.name ?? ''
  form.periods = (schedule?.periods ?? []).map((p) => ({ ...p }))
  error.value = ''
  editing.value = true
}

const addPeriod = () => form.periods.push({ label: '', startDate: '', endDate: '' })

function validate() {
  if (!form.name.trim()) return 'Le nom du planning est requis.'
  for (const p of form.periods) {
    if (!p.label.trim() || !p.startDate || !p.endDate) return 'Chaque période doit avoir un nom, un début et une fin.'
    if (p.startDate > p.endDate) return 'La fin de chaque période doit être postérieure ou égale à son début.'
  }
  return ''
}

async function saveSchedule() {
  error.value = validate()
  if (error.value) return
  const saved = await etabStore.saveSchedule({ name: form.name.trim(), periods: form.periods }, editedId.value)
  if (saved) editing.value = false
}

function remove(schedule) {
  askConfirm('Supprimer le planning', `Supprimer le planning « ${schedule.name} » ?`, () =>
    etabStore.deleteSchedule(schedule.id)
  )
}
</script>
