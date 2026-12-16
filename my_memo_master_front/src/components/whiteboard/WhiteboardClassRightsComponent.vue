<template>
  <div class="flex flex-col gap-3" data-testid="whiteboard-class-rights">
    <p class="text-sm text-dark">
      Les élèves de la classe consultent le tableau quand il est visible. Choisissez ici les zones où ils peuvent
      aussi écrire.
    </p>
    <p v-if="!boardVisible" class="rounded-lg bg-amber-100 p-2 text-sm text-dark" data-testid="whiteboard-class-rights-hidden">
      Ce tableau est masqué : les élèves n'y ont pas accès tant que vous ne le rendez pas visible.
    </p>
    <p v-if="archived" class="rounded-lg bg-amber-100 p-2 text-sm text-dark">
      Ce tableau est archivé : restaurez-le pour modifier les droits.
    </p>

    <p v-if="loading" class="text-sm text-dark/70">Chargement...</p>
    <p v-else-if="loadFailed" class="text-sm text-red-700" role="alert">Impossible de charger les droits de la classe.</p>
    <ul v-else class="flex flex-col gap-2">
      <li
        v-for="row in rows"
        :key="row.zone.id"
        class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray px-3 py-2"
        :style="{ marginLeft: `${row.depth * 1.25}rem` }"
        data-testid="whiteboard-class-right"
      >
        <label :for="`class-right-${row.zone.id}`" class="text-sm font-semibold text-dark">
          {{ row.zone.isDefault ? 'Tout le tableau' : row.zone.name }}
        </label>
        <select
          :id="`class-right-${row.zone.id}`"
          :value="row.level"
          :disabled="archived || row.saving"
          class="rounded-lg border-2 border-gray-500 bg-white px-2 py-1 text-sm text-dark"
          @change="(event) => change(row, event.target.value)"
        >
          <option v-if="row.level === 'custom'" value="custom" disabled>Réglage personnalisé</option>
          <option v-for="option in classRightOptions(row.isRoot)" :key="option.value" :value="option.value">
            {{ option.label }}
          </option>
        </select>
      </li>
    </ul>
  </div>
</template>

<script setup>
// Droits de la classe sur les zones d'un tableau de groupe (enseignants du groupe). Une règle par zone pour le
// groupe classe du tableau, lue et écrite par les routes de droits de zone de l'API ; les règles d'autres sujets
// (un élève précis, un autre groupe) ne sont pas touchées.
import { onMounted, ref } from 'vue'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { notif } from '@/helpers/notif'
import { classRightActions, classRightLevel, classRightOptions } from '@/helpers/whiteboardClassRights'
import { zoneTree } from '@/helpers/whiteboardZones'

const props = defineProps({
  boardId: { type: Number, required: true },
  classGroupId: { type: Number, required: true },
  zones: { type: Array, required: true },
  boardVisible: { type: Boolean, default: false },
  archived: { type: Boolean, default: false },
})

const rows = ref([])
const loading = ref(true)
const loadFailed = ref(false)

const classRule = (permissions) =>
  permissions.find((rule) => rule.subjectType === 'classGroup' && rule.subjectId === props.classGroupId) ?? null

async function load() {
  loading.value = true
  loadFailed.value = false
  const ordered = zoneTree(props.zones)
  const responses = await Promise.all(ordered.map(({ zone }) => whiteboardApi.listPermissions(props.boardId, zone.id)))
  if (responses.some((resp) => resp?.status !== 200)) {
    loadFailed.value = true
    loading.value = false
    return
  }
  rows.value = ordered.map(({ zone, depth }, index) => {
    const rule = classRule(responses[index].data.data || [])
    const isRoot = !zone.parentZoneId
    return { zone, depth, isRoot, rule, level: classRightLevel(rule?.actions ?? null, isRoot), saving: false }
  })
  loading.value = false
}

async function change(row, level) {
  const previous = row.level
  row.level = level
  row.saving = true
  const actions = classRightActions(level, row.isRoot)
  let ok = true
  if (actions) {
    const resp = await whiteboardApi.grantPermission(props.boardId, row.zone.id, {
      subjectType: 'classGroup',
      subjectId: props.classGroupId,
      actions,
    })
    ok = resp?.status === 200 || resp?.status === 201
    if (ok) row.rule = resp.data.data
    else notif.notify(resp?.data?.message || 'Impossible d’enregistrer les droits.', 'error')
  } else if (row.rule) {
    const resp = await whiteboardApi.revokePermission(props.boardId, row.zone.id, row.rule.id)
    ok = resp?.status === 200
    if (ok) row.rule = null
    else notif.notify(resp?.data?.message || 'Impossible de retirer les droits.', 'error')
  }
  if (!ok) row.level = previous
  else notif.notify('Droits de la classe enregistrés.', 'success')
  row.saving = false
}

onMounted(load)
</script>
