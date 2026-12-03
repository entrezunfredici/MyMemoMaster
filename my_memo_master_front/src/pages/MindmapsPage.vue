<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useToast } from 'vue-toastification'
import { useMindMapBuilderStore } from '@/stores/mindmapBuilder'
import { useSubjectStore } from '@/stores/subjects'
import { useDiagrammeStore } from '@/stores/diagrammes'
import { useGuidedActivity } from '@/composables/useGuidedActivity'
import MindmapsListView from '@/components/mindmap/MindmapsListView.vue'
import MindmapsEditorView from '@/components/mindmap/MindmapsEditorView.vue'

const toast = useToast()
const mindmapStore = useMindMapBuilderStore()
const subjectStore = useSubjectStore()
const diagrammeStore = useDiagrammeStore()
const route = useRoute()
const subjects = computed(() => subjectStore.subjects)

// Parcours de révision adaptative (?run=&step=) : sans eux, la page reste en mode libre, comportement historique.
const guided = useGuidedActivity()
const { isGuided } = guided

// ── Navigation entre vues ─────────────────────────────────────────────────────
const view = ref('list')
const editorDiagramId = ref(null)
const editorDiagramMeta = ref(null)
const editorMapPayload = ref(null)

const handleOpen = (diagram) => {
  try {
    const payload =
      typeof diagram.mindMapJson === 'string'
        ? JSON.parse(diagram.mindMapJson)
        : diagram.mindMapJson
    editorDiagramId.value = diagram.idMindMap
    editorDiagramMeta.value = { ...diagram }
    editorMapPayload.value = payload
    view.value = 'editor'
  } catch {
    toast.error('Erreur lors du chargement de la carte.')
  }
}

const handleCreate = ({ name, subjectId }) => {
  const resolvedName = name || 'Nouvelle carte mentale'
  editorDiagramId.value = null
  editorDiagramMeta.value = { mmName: resolvedName, subjectId: subjectId || 1 }
  editorMapPayload.value = null
  mindmapStore.new(resolvedName)
  view.value = 'editor'
}

// En parcours adaptatif, quitter l'éditeur termine la consultation puis suit la suite choisie par le serveur. Si
// l'enregistrement échoue (message déjà affiché), on reste sur la carte plutôt que de perdre l'étape.
const handleBack = async () => {
  if (isGuided.value) {
    if (await guided.complete()) await guided.goNext()
    return
  }
  view.value = 'list'
}

// Ouverture directe d'une carte par `?open=<idMindMap>` (lien depuis un parcours de révision) : charge la carte puis
// ouvre l'éditeur. L'ouverture recharge la carte à neuf, ce qui resynchronise les couleurs de boîte Leitner (store.load).
const openFromQuery = async () => {
  const id = Number(route?.query?.open)
  if (!Number.isInteger(id) || id < 1) return
  if (isGuided.value) {
    const { ok } = await guided.begin()
    if (!ok) return
  }
  await diagrammeStore.fetchDiagrammeById(id)
  const diagram = diagrammeStore.diagramme
  if (diagram?.idMindMap !== id) {
    toast.error('Carte mentale introuvable.')
    return
  }
  handleOpen(diagram)
}

onMounted(async () => {
  await subjectStore.fetchSubjects()
  await openFromQuery()
})
</script>

<template>
  <MindmapsListView
    v-if="view === 'list'"
    :subjects="subjects"
    @open="handleOpen"
    @create="handleCreate"
  />
  <MindmapsEditorView
    v-else
    :diagram-id="editorDiagramId"
    :diagram-meta="editorDiagramMeta"
    :map-payload="editorMapPayload"
    :subjects="subjects"
    :guided="isGuided"
    @back="handleBack"
  />
</template>
