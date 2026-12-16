<template>
  <div class="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <h1 class="text-2xl font-bold text-dark">Tableaux blancs</h1>
      <label class="flex items-center gap-2 text-sm text-dark">
        <input v-model="showArchived" type="checkbox" class="size-4" @change="load" />
        Voir les archives
      </label>
    </header>
    <p class="text-sm text-dark/70" data-testid="whiteboards-class-hint">
      Vos tableaux personnels et ceux partagés avec vous. Les tableaux d'une classe se trouvent dans la page
      <router-link to="/classroom" class="text-primary underline">Classe</router-link>.
    </p>

    <form class="flex flex-wrap items-end gap-3 rounded-xl border-2 border-gray-500 p-4" @submit.prevent="create">
      <label class="flex min-w-60 flex-1 flex-col gap-1 text-sm font-semibold text-dark">
        Titre du nouveau tableau
        <input
          v-model.trim="title"
          type="text"
          maxlength="150"
          required
          class="rounded-lg border-2 border-gray-500 px-3 py-2 font-normal"
          data-testid="whiteboard-title"
        />
      </label>
      <button
        type="submit"
        class="rounded-lg bg-primary px-4 py-2 font-semibold text-on-primary disabled:opacity-50"
        :disabled="!title || creating"
        data-testid="whiteboard-create"
      >
        Créer le tableau
      </button>
    </form>

    <LoaderComponent v-if="loading" />
    <p v-else-if="boards.length === 0" class="text-dark/70" data-testid="whiteboard-empty">
      {{ showArchived ? 'Aucun tableau archivé.' : 'Aucun tableau pour le moment : créez le premier.' }}
    </p>
    <ul v-else class="flex flex-col gap-3">
      <li
        v-for="item in boards"
        :key="item.id"
        class="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-gray-500 p-4"
        data-testid="whiteboard-item"
      >
        <div class="flex flex-col">
          <router-link :to="`/whiteboards/${item.id}`" class="text-lg font-semibold text-primary underline">
            {{ item.title }}
          </router-link>
          <span class="text-sm text-dark/70">
            {{ item.isOwner ? 'Vous en êtes propriétaire' : 'Partagé avec vous' }} · modifié le
            {{ formatDate(item.updatedAt) }}
          </span>
        </div>
        <div v-if="item.isOwner" class="flex gap-2">
          <button type="button" class="rounded-lg bg-light px-3 py-2 text-sm text-primary" @click="duplicate(item)">
            Dupliquer
          </button>
          <button
            v-if="!item.archivedAt"
            type="button"
            class="rounded-lg bg-light px-3 py-2 text-sm text-primary"
            @click="archive(item)"
          >
            Archiver
          </button>
          <template v-else>
            <button type="button" class="rounded-lg bg-light px-3 py-2 text-sm text-primary" @click="restore(item)">
              Restaurer
            </button>
            <button type="button" class="rounded-lg bg-light px-3 py-2 text-sm text-red-700" @click="askRemove(item)">
              Supprimer
            </button>
          </template>
        </div>
      </li>
    </ul>

    <ConfirmActionModal :modal="confirmModal" @confirm="runConfirmedAction" @cancel="closeConfirmModal" />
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import LoaderComponent from '@/components/LoaderComponent.vue'
import ConfirmActionModal from '@/components/ConfirmActionModal.vue'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { notif } from '@/helpers/notif'
import { provideConfirmAction } from '@/composables/useConfirmAction'

const boards = ref([])
const loading = ref(true)
const creating = ref(false)
const showArchived = ref(false)
const title = ref('')
const { confirmModal, askConfirm, closeConfirmModal, runConfirmedAction } = provideConfirmAction()

const formatDate = (value) => new Date(value).toLocaleDateString('fr-FR')

const load = async () => {
  loading.value = true
  const resp = await whiteboardApi.list({ archived: showArchived.value })
  boards.value = resp?.status === 200 ? resp.data.data : []
  loading.value = false
}

const create = async () => {
  creating.value = true
  const resp = await whiteboardApi.create({ title: title.value })
  creating.value = false
  if (resp?.status !== 201) {
    notif.notify(resp?.data?.message || 'Impossible de créer le tableau.', 'error')
    return
  }
  title.value = ''
  await load()
  notif.notify('Tableau créé.', 'success')
}

// Action simple sur un tableau, puis rechargement de la liste
const act = async (call, success, failure) => {
  const resp = await call()
  if (resp && resp.status >= 200 && resp.status < 300) {
    notif.notify(success, 'success')
    await load()
  } else {
    notif.notify(resp?.data?.message || failure, 'error')
  }
}

const archive = (item) => act(() => whiteboardApi.archive(item.id), 'Tableau archivé.', 'Archivage impossible.')
const restore = (item) => act(() => whiteboardApi.restore(item.id), 'Tableau restauré.', 'Restauration impossible.')
const duplicate = (item) => act(() => whiteboardApi.duplicate(item.id), 'Tableau dupliqué.', 'Duplication impossible.')
const askRemove = (item) =>
  askConfirm(
    `Supprimer « ${item.title} » ?`,
    'Le tableau, ses zones et tous ses dessins seront supprimés définitivement.',
    () => act(() => whiteboardApi.remove(item.id), 'Tableau supprimé.', 'Suppression impossible.'),
  )

onMounted(load)
</script>
