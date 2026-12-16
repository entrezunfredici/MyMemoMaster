<template>
  <section class="space-y-3 rounded-2xl border-2 border-gray bg-white p-4 shadow-sm" data-testid="class-whiteboards">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="text-lg font-semibold text-dark">Tableaux blancs</h2>
      <label v-if="canManage" class="flex items-center gap-2 text-sm text-dark">
        <input v-model="showArchived" type="checkbox" class="size-4" data-testid="class-whiteboards-archived" @change="load" />
        Voir les archives
      </label>
    </div>

    <form v-if="canManage && !showArchived" class="flex flex-wrap items-end gap-2" @submit.prevent="create">
      <label class="flex min-w-48 flex-1 flex-col gap-1 text-sm font-semibold text-dark">
        Titre du nouveau tableau
        <input
          v-model.trim="title"
          type="text"
          maxlength="150"
          required
          class="rounded-lg border-2 border-gray-500 px-3 py-2 font-normal"
          data-testid="class-whiteboard-title"
        />
      </label>
      <button
        type="submit"
        class="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50"
        :disabled="!title || creating"
      >
        Créer
      </button>
      <p class="w-full text-xs text-dark/70">
        Un nouveau tableau est masqué aux élèves : rendez-le visible quand il est prêt.
      </p>
    </form>

    <p v-if="loading" class="text-sm text-dark/70">Chargement...</p>
    <p v-else-if="shownBoards.length === 0" class="text-sm text-dark/70" data-testid="class-whiteboards-empty">
      {{ emptyLabel }}
    </p>
    <ul v-else class="space-y-2">
      <li
        v-for="board in shownBoards"
        :key="board.id"
        class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray px-4 py-3"
        data-testid="class-whiteboard-item"
      >
        <div class="flex flex-col gap-1">
          <router-link :to="`/whiteboards/${board.id}`" class="text-sm font-semibold text-primary underline">
            {{ board.title }}
          </router-link>
          <p class="flex flex-wrap items-center gap-2 text-xs text-dark/70">
            <span
              v-if="canManage"
              :class="[board.visibleAt ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-dark', 'rounded-full px-2 py-0.5 font-semibold']"
              data-testid="class-whiteboard-status"
            >
              {{ board.visibleAt ? 'Visible des élèves' : 'Masqué aux élèves' }}
            </span>
            <span>Modifié le {{ formatDate(board.updatedAt) }}</span>
          </p>
        </div>
        <div v-if="canManage" class="flex flex-wrap gap-2">
          <template v-if="!board.archivedAt">
            <button type="button" class="rounded-lg bg-light px-3 py-1 text-xs text-primary" @click="toggleVisible(board)">
              {{ board.visibleAt ? 'Masquer' : 'Rendre visible' }}
            </button>
            <button type="button" class="rounded-lg bg-light px-3 py-1 text-xs text-primary" @click="archive(board)">
              Archiver
            </button>
          </template>
          <template v-else>
            <button type="button" class="rounded-lg bg-light px-3 py-1 text-xs text-primary" @click="restore(board)">
              Restaurer
            </button>
            <button type="button" class="rounded-lg bg-light px-3 py-1 text-xs text-red-700" @click="askRemove(board)">
              Supprimer
            </button>
          </template>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup>
// Tableaux blancs d'un groupe classe, dans la page Classe. Enseignant (`canManage`) : création, visibilité pour
// les élèves, archivage. Élève : consultation des tableaux rendus visibles (l'API ne lui renvoie que ceux-là).
// Le tableau lui-même s'ouvre en plein écran sur /whiteboards/:id.
import { computed, ref, watch } from 'vue'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { notif } from '@/helpers/notif'
import { useConfirmAction } from '@/composables/useConfirmAction'

const props = defineProps({
  groupId: { type: Number, required: true },
  canManage: { type: Boolean, default: false },
  search: { type: String, default: '' },
})

// CHOIX: la confirmation n'est demandée qu'à l'enseignant
// RAISON: la vue étudiant ne fournit pas de modale de confirmation (provideConfirmAction) et n'en a pas besoin
const askConfirm = props.canManage ? useConfirmAction() : null

const boards = ref([])
const loading = ref(false)
const creating = ref(false)
const showArchived = ref(false)
const title = ref('')

const shownBoards = computed(() => {
  const term = props.search.trim().toLowerCase()
  return term ? boards.value.filter((board) => board.title.toLowerCase().includes(term)) : boards.value
})

const emptyLabel = computed(() => {
  if (props.search.trim()) return 'Aucun tableau correspondant.'
  if (showArchived.value) return 'Aucun tableau archivé.'
  return props.canManage ? 'Aucun tableau pour ce groupe.' : 'Aucun tableau partagé pour le moment.'
})

const formatDate = (value) => new Date(value).toLocaleDateString('fr-FR')

async function load() {
  loading.value = true
  const resp = await whiteboardApi.list({ classGroupId: props.groupId, archived: showArchived.value })
  const list = resp?.status === 200 ? resp.data?.data : null
  boards.value = Array.isArray(list) ? list : []
  loading.value = false
}

async function create() {
  creating.value = true
  const resp = await whiteboardApi.create({ title: title.value, classGroupId: props.groupId })
  creating.value = false
  if (resp?.status !== 201) {
    notif.notify(resp?.data?.message || 'Impossible de créer le tableau.', 'error')
    return
  }
  title.value = ''
  notif.notify('Tableau créé, masqué aux élèves.', 'success')
  await load()
}

// Action simple sur un tableau, puis rechargement de la liste
async function act(call, success, failure) {
  const resp = await call()
  if (resp && resp.status >= 200 && resp.status < 300) {
    notif.notify(success, 'success')
    await load()
  } else {
    notif.notify(resp?.data?.message || failure, 'error')
  }
}

const toggleVisible = (board) =>
  board.visibleAt
    ? act(() => whiteboardApi.setVisible(board.id, false), 'Tableau masqué aux élèves.', 'Impossible de masquer le tableau.')
    : act(() => whiteboardApi.setVisible(board.id, true), 'Tableau visible des élèves.', 'Impossible de rendre le tableau visible.')
const archive = (board) => act(() => whiteboardApi.archive(board.id), 'Tableau archivé.', 'Archivage impossible.')
const restore = (board) => act(() => whiteboardApi.restore(board.id), 'Tableau restauré.', 'Restauration impossible.')
const askRemove = (board) =>
  askConfirm(
    `Supprimer « ${board.title} » ?`,
    'Le tableau, ses zones et tous ses dessins seront supprimés définitivement.',
    () => act(() => whiteboardApi.remove(board.id), 'Tableau supprimé.', 'Suppression impossible.'),
  )

watch(
  () => props.groupId,
  () => {
    showArchived.value = false
    load()
  },
  { immediate: true },
)
</script>
