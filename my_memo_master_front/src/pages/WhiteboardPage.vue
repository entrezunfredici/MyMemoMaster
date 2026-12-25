<template>
  <div class="flex h-[calc(100vh-2rem)] w-full flex-col gap-3 p-2">
    <header class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <router-link :to="backLink.to" class="text-primary underline" data-testid="whiteboard-back">{{ backLink.label }}</router-link>
        <h1 class="text-xl font-bold text-dark" data-testid="whiteboard-name">{{ whiteboard.board.value?.title }}</h1>
      </div>
      <div class="flex items-center gap-3">
        <button
          v-if="whiteboard.canManage.value"
          type="button"
          class="rounded-lg bg-light px-3 py-2 text-sm font-semibold text-primary"
          data-testid="whiteboard-zones-open"
          @click="zonesOpen = true"
        >
          Zones
        </button>
        <button
          v-if="canManageClassRights"
          type="button"
          class="rounded-lg bg-light px-3 py-2 text-sm font-semibold text-primary"
          data-testid="whiteboard-class-rights-open"
          @click="rightsOpen = true"
        >
          Droits de la classe
        </button>
        <ul
          v-if="whiteboard.participants.value.length > 1"
          class="flex flex-wrap items-center gap-1"
          aria-label="Participants connectés"
          data-testid="whiteboard-participants"
        >
          <li
            v-for="participant in whiteboard.participants.value"
            :key="participant.userId"
            class="flex items-center gap-1 rounded-full bg-light px-2 py-1 text-xs font-semibold text-primary"
            data-testid="whiteboard-participant"
          >
            <span class="inline-block h-2 w-2 rounded-full" :style="{ backgroundColor: userColor(participant.userId) }" aria-hidden="true" />
            {{ participant.name }}
            <!-- Ce que la personne fait en ce moment : « dessine dans « Exercice 1 » » -->
            <span v-if="activityOf(participant.userId)" class="font-normal text-dark/70" data-testid="whiteboard-participant-activity">
              {{ activityOf(participant.userId) }}
            </span>
          </li>
        </ul>
        <p class="text-sm text-dark/70" role="status" data-testid="whiteboard-save-state">
          {{ saveLabel }}
        </p>
      </div>
    </header>

    <ModalComponent :visible="zonesOpen" title="Zones du tableau" size="lg" @close="zonesOpen = false">
      <WhiteboardZonesComponent
        v-if="whiteboard.canManage.value"
        :zones="whiteboard.zones.value"
        :rename="zoneActions.renameZone"
        :place="zoneActions.placeZone"
        :remove="zoneActions.removeZone"
        :disabled="whiteboard.archived.value"
      />
    </ModalComponent>

    <ModalComponent :visible="rightsOpen" title="Droits de la classe" size="lg" @close="rightsOpen = false">
      <WhiteboardClassRightsComponent
        v-if="canManageClassRights"
        :board-id="whiteboard.board.value.id"
        :class-group-id="whiteboard.board.value.classGroupId"
        :zones="whiteboard.zones.value"
        :board-visible="Boolean(whiteboard.board.value.visibleAt)"
        :archived="whiteboard.archived.value"
      />
    </ModalComponent>

    <LoaderComponent v-if="whiteboard.loading.value" />
    <p v-else-if="whiteboard.failed.value" class="text-red-700" data-testid="whiteboard-missing">
      Ce tableau est introuvable ou ne vous est pas accessible.
    </p>
    <template v-else>
      <p v-if="whiteboard.archived.value" class="rounded-lg bg-amber-100 p-2 text-sm text-dark" data-testid="whiteboard-archived">
        Ce tableau est archivé : il est en lecture seule.
      </p>
      <p v-else-if="!whiteboard.canDrawAnywhere.value" class="rounded-lg bg-blue-100 p-2 text-sm text-dark" data-testid="whiteboard-readonly">
        Vous pouvez consulter ce tableau, mais pas y dessiner.
      </p>

      <WhiteboardToolbarComponent
        v-model:tool="tool"
        v-model:color="color"
        v-model:width="width"
        v-model:eraser-mode="eraserMode"
        v-model:eraser-size="eraserSize"
        :read-only="readOnly"
        :can-edit-zones="canEditZones"
        @zoom="(factor) => canvas?.zoomBy(factor)"
        @reset="canvas?.resetView()"
      />

      <div class="relative min-h-0 flex-1">
        <!-- CHOIX: aide posée sur le tableau (bas à gauche) plutôt qu'au-dessus
             RAISON: au-dessus, elle décalait le canvas au moment même où l'on s'apprête à tracer -->
        <p
          v-if="tool === 'zone'"
          class="pointer-events-none absolute bottom-3 left-3 z-10 max-w-xl rounded-lg bg-blue-100 p-2 text-sm text-dark shadow"
          role="status"
          data-testid="whiteboard-zone-hint"
        >
          Tracez un rectangle pour créer une zone. Cliquez sur une zone pour la déplacer ou tirez ses poignées pour la
          redimensionner ; Suppr la supprime. Son contenu ne bouge pas avec elle. Position et taille se saisissent
          aussi au clavier depuis le bouton Zones.
        </p>
        <p
          v-else-if="tool === 'select'"
          class="pointer-events-none absolute bottom-3 left-3 z-10 max-w-xl rounded-lg bg-blue-100 p-2 text-sm text-dark shadow"
          role="status"
          data-testid="whiteboard-select-hint"
        >
          Cliquez sur un trait pour le sélectionner, puis glissez-le. Les flèches le décalent (Maj : finement), Suppr
          l'efface. Un élément reste dans sa zone.
        </p>
        <button
          v-if="tool === 'zone' && selectedZone"
          type="button"
          class="btn-modal-danger absolute left-3 top-3 z-10 shadow"
          data-testid="whiteboard-zone-delete"
          @click="askZoneDelete(selectedZone.id)"
        >
          Supprimer la zone « {{ selectedZone.name }} »
        </button>
        <WhiteboardCanvasComponent
          ref="canvas"
          :title="whiteboard.board.value?.title ?? ''"
          :zones="whiteboard.zones.value"
          :objects="whiteboard.objects.value"
          :tool="tool"
          :color="color"
          :width="width"
          :eraser-mode="eraserMode"
          :eraser-radius="eraserSize"
          :can-move="canMove"
          :read-only="readOnly"
          :can-edit-zones="canEditZones"
          :remote-cursors="whiteboard.remoteCursors.value"
          :remote-selections="whiteboard.remoteSelections.value"
          :remote-activities="whiteboard.remoteActivities.value"
          @cursor="(point) => whiteboard.sendCursor(point.x, point.y)"
          @selection="whiteboard.shareSelection"
          @activity="whiteboard.announceActivity"
          @stroke="onStroke"
          @erase-at="onErase"
          @object-move="onObjectMove"
          @object-delete="onObjectDelete"
          @zone-draw="onZoneDraw"
          @zone-change="onZoneChange"
          @zone-select="(id) => (selectedZoneId = id)"
          @zone-delete="askZoneDelete"
        />
      </div>
    </template>

    <ConfirmActionModal :modal="confirmModal" @cancel="closeConfirmModal" @confirm="runConfirmedAction" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import ConfirmActionModal from '@/components/ConfirmActionModal.vue'
import LoaderComponent from '@/components/LoaderComponent.vue'
import ModalComponent from '@/components/ModalComponent.vue'
import WhiteboardClassRightsComponent from '@/components/whiteboard/WhiteboardClassRightsComponent.vue'
import WhiteboardZonesComponent from '@/components/whiteboard/WhiteboardZonesComponent.vue'
import WhiteboardCanvasComponent from '@/components/whiteboard/WhiteboardCanvasComponent.vue'
import WhiteboardToolbarComponent from '@/components/whiteboard/WhiteboardToolbarComponent.vue'
import { useWhiteboardBoard } from '@/composables/useWhiteboardBoard'
import { activityLabel, userColor } from '@/helpers/whiteboardPresence'
import { useWhiteboardZones } from '@/composables/useWhiteboardZones'
import { provideConfirmAction } from '@/composables/useConfirmAction'
import { strokeHit } from '@/helpers/whiteboardGeometry'
import { themeHex } from '@/helpers/themeColors'
import { notif } from '@/helpers/notif'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const authStore = useAuthStore()
// L'utilisateur connecté peut reprendre (effacer, déplacer) ce qu'il a lui-même tracé
const whiteboard = useWhiteboardBoard(Number(route.params.id), { currentUserId: () => authStore.user?.userId })
const zoneActions = useWhiteboardZones(Number(route.params.id), whiteboard)

const canvas = ref(null)
const tool = ref('pen')
const color = ref(themeHex('--slate-900'))
const width = ref(3)
// Gomme : 'stroke' supprime le trait touché, 'area' efface la partie sous la gomme (rayon eraserSize)
const eraserMode = ref('stroke')
const eraserSize = ref(12)

const { confirmModal, askConfirm, closeConfirmModal, runConfirmedAction } = provideConfirmAction()

// Un tableau de classe se retrouve dans la page Classe, un tableau personnel dans « Mes tableaux »
const backLink = computed(() =>
  whiteboard.board.value?.classGroupId
    ? { to: '/classroom', label: '← Ma classe' }
    : { to: '/whiteboards', label: '← Mes tableaux' },
)

// Zones : créées, placées, renommées et supprimées par le gestionnaire du tableau, tant qu'il n'est pas archivé
const zonesOpen = ref(false)
const canEditZones = computed(() => whiteboard.canManage.value && !whiteboard.archived.value)

const onZoneDraw = async (rect) => {
  const zone = await zoneActions.createZone(rect)
  if (zone) notif.notify(`« ${zone.name} » créée. Renommez-la depuis le bouton Zones.`, 'success')
}

const onZoneChange = ({ id, ...rect }) => zoneActions.placeZone(id, rect)

// Zone sélectionnée sur le tableau (outil Zones) : bouton de suppression posé sur le tableau, ou touche Suppr
const selectedZoneId = ref(null)
const selectedZone = computed(() => whiteboard.zones.value.find((zone) => zone.id === selectedZoneId.value) ?? null)

const askZoneDelete = (zoneId) => {
  const zone = whiteboard.zones.value.find((item) => item.id === zoneId)
  if (!zone || zone.isDefault || !canEditZones.value) return
  askConfirm(
    'Supprimer la zone',
    `« ${zone.name} », les zones qu'elle contient et tout leur contenu seront supprimés définitivement.`,
    async () => {
      if (await zoneActions.removeZone(zoneId)) notif.notify(`« ${zone.name} » supprimée.`, 'success')
    },
  )
}

// Droits d'écriture de la classe : tableau de groupe, réservé à ses enseignants (et à son propriétaire)
const rightsOpen = ref(false)
const canManageClassRights = computed(() =>
  Boolean(whiteboard.board.value?.classGroupId && whiteboard.board.value?.canManage),
)

const readOnly = computed(() => whiteboard.archived.value || !whiteboard.canDrawAnywhere.value)

// Sans droit d'écrire, les outils d'écriture sont masqués : on passe sur Naviguer. Pas pendant le chargement :
// sans zones, tout tableau paraît en lecture seule.
const WRITE_TOOLS = ['pen', 'eraser', 'select']
watch([readOnly, () => whiteboard.loading.value], ([locked, loading]) => {
  if (!loading && locked && WRITE_TOOLS.includes(tool.value)) tool.value = 'pan'
})

// « dessine dans « Exercice 1 » » : l'activité d'un participant, avec le nom de la zone quand elle en a un
const activityOf = (userId) => {
  const activity = whiteboard.remoteActivities.value.find((entry) => entry.userId === userId)
  if (!activity) return ''
  const zone = whiteboard.zones.value.find((entry) => entry.id === activity.zoneId)
  const where = zone && !zone.isDefault ? ` dans « ${zone.name} »` : ''
  return `${activityLabel(activity.kind)}${where}`
}

const saveLabel = computed(() => {
  if (whiteboard.loading.value || whiteboard.failed.value) return ''
  // Hors ligne : les modifications restent à l'écran et partent dès que la connexion revient
  if (whiteboard.realtimeStatus.value === 'offline') return 'Hors ligne : reconnexion…'
  return whiteboard.pendingCount.value > 0 ? 'Enregistrement…' : 'Enregistré'
})

const onStroke = (points) => {
  const style = { color: color.value, width: width.value }
  if (!whiteboard.addStroke(points, style)) {
    notif.notify('Vous ne pouvez pas dessiner à cet endroit.', 'warning')
  }
}

// Un seul avertissement par geste de gomme, pas un par mouvement du pointeur
let eraseWarned = false
const warnErase = () => {
  if (eraseWarned) return
  eraseWarned = true
  notif.notify('Vous ne pouvez pas effacer à cet endroit.', 'warning')
}

// Gomme : supprime le trait le plus haut sous le pointeur, ou efface la partie couverte par la gomme
const onErase = ({ x, y, start }) => {
  if (start) eraseWarned = false
  if (eraserMode.value === 'area') {
    if (whiteboard.eraseAt(x, y, eraserSize.value) === 'forbidden') warnErase()
    return
  }
  const hit = [...whiteboard.objects.value].reverse().find((object) => object.type === 'stroke' && strokeHit(object, x, y))
  if (hit && !whiteboard.removeObject(hit.id)) warnErase()
}

// Outil Sélection : seuls les éléments que l'on peut déplacer se sélectionnent (droit de la zone, ou ses propres traits)
const canMove = (object) => whiteboard.canOnObject(object, 'transform')

const onObjectMove = ({ id, x, y }) => {
  const outcome = whiteboard.moveObject(id, x, y)
  if (outcome === 'outside') notif.notify('Un élément ne peut pas sortir de sa zone.', 'warning')
  else if (outcome === 'forbidden') notif.notify('Vous ne pouvez pas déplacer cet élément.', 'warning')
}

const onObjectDelete = (id) => {
  if (!whiteboard.removeObject(id)) notif.notify('Vous ne pouvez pas effacer cet élément.', 'warning')
}

// Évite de perdre des traits non envoyés en fermant l'onglet
const warnIfPending = (event) => {
  if (whiteboard.pendingCount.value > 0) {
    event.preventDefault()
    event.returnValue = ''
  }
}

onMounted(async () => {
  // Le tableau d'abord ; la collaboration ne démarre que s'il s'est chargé
  if (await whiteboard.load()) whiteboard.connectRealtime()
  window.addEventListener('beforeunload', warnIfPending)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnIfPending)
  whiteboard.disconnectRealtime()
  whiteboard.flushAll()
})
</script>
