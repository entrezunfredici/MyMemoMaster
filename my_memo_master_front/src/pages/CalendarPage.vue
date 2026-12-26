<template>
  <div class="calendar-page">
    <main class="cal-main">
      <header class="cal-header">
        <div class="view-toggle" role="group" aria-label="Affichage du calendrier">
          <button type="button" :class="{ active: view === 'year' }" :aria-pressed="view === 'year'" @click="view = 'year'">Année</button>
          <button type="button" :class="{ active: view === 'month' }" :aria-pressed="view === 'month'" @click="view = 'month'">Mois</button>
        </div>
        <button type="button" class="propose-btn" @click="showProposals = true">Planifier mes révisions</button>
        <button
          type="button"
          class="add-btn"
          aria-label="Nouvelle séance de révision"
          title="Nouvelle séance de révision"
          @click="openCreate()"
        >+</button>
      </header>

      <div class="cal-body">
        <div class="cal-content">
          <CalendarYearView
            v-if="view === 'year'"
            :year="currentYear"
            :is-today="isToday"
            :has-event="hasEvent"
            @update:year="currentYear = $event"
            @go-to-month="goToMonth"
          />

          <CalendarMonthView
            v-else
            :year="currentYear"
            :month="currentMonth"
            :trailing-days="trailingDays"
            :is-today="isToday"
            :is-weekend="isWeekend"
            :holiday-on="holidayOn"
            :is-selected="isSelected"
            :get-events="getEvents"
            @prev-month="prevMonth"
            @next-month="nextMonth"
            @select-day="selectDay"
          />
        </div>

        <CalendarDetailPanel
          :day="selectedDay"
          :get-events="getEvents"
          @close="closePanel"
          @open-event="selectedEvent = $event"
          @create="openCreate"
        />
      </div>
    </main>

    <CalendarAgenda :loading="loading" />

    <CalendarCreateModal :open="showCreate" :day="createDay" :session="editedSession" @close="showCreate = false" @created="refreshSessions" />
    <CalendarProposalModal :open="showProposals" @close="showProposals = false" @created="refreshSessions" />
    <CalendarEventModal :event="selectedEvent" @close="selectedEvent = null" @edit="openEdit" @delete="askDelete" />
    <ConfirmActionModal :modal="confirmModal" @cancel="closeConfirmModal" @confirm="runConfirmedAction" />
  </div>
</template>

<script setup>
// Page Calendrier : vues année / mois, panneau du jour sélectionné, agenda latéral et fenêtres de
// création / modification de séance et de détail d'un événement. L'état et les données sont dans useCalendar.
import { ref, onMounted } from 'vue'
import { useCalendar } from '@/composables/useCalendar'
import CalendarYearView from '@/components/calendar/CalendarYearComponent.vue'
import CalendarMonthView from '@/components/calendar/CalendarMonthComponent.vue'
import CalendarDetailPanel from '@/components/calendar/CalendarDetailPanelComponent.vue'
import CalendarAgenda from '@/components/calendar/CalendarAgendaComponent.vue'
import CalendarCreateModal from '@/components/calendar/CalendarCreateModalComponent.vue'
import CalendarEventModal from '@/components/calendar/CalendarEventModalComponent.vue'
import CalendarProposalModal from '@/components/calendar/CalendarProposalModalComponent.vue'
import ConfirmActionModal from '@/components/ConfirmActionModal.vue'
import { provideConfirmAction } from '@/composables/useConfirmAction'
import { useRevisionSessionStore } from '@/stores/revisionSessions'
import '@/components/calendar/calendar.css'

const {
  view,
  currentYear,
  currentMonth,
  selectedDay,
  loading,
  trailingDays,
  load,
  refreshSessions,
  isToday,
  isWeekend,
  holidayOn,
  isSelected,
  hasEvent,
  getEvents,
  selectDay,
  closePanel,
  prevMonth,
  nextMonth,
  goToMonth,
} = useCalendar()

const selectedEvent = ref(null) // événement dont la fiche est ouverte
const showCreate = ref(false)
const showProposals = ref(false)
const createDay = ref(null) // jour proposé pour la nouvelle séance ({ y, m, d }) ou null
const editedSession = ref(null) // séance en cours de modification, null pour une création

const revisionStore = useRevisionSessionStore()
const { confirmModal, askConfirm, closeConfirmModal, runConfirmedAction } = provideConfirmAction()

// Depuis le bouton « + » (aucun jour) ou depuis le panneau d'un jour.
function openCreate(day = null) {
  createDay.value = day
  editedSession.value = null
  showCreate.value = true
}

function openEdit(session) {
  selectedEvent.value = null
  editedSession.value = session
  showCreate.value = true
}

function askDelete(session) {
  selectedEvent.value = null
  askConfirm(
    'Supprimer la séance',
    `La séance « ${session.name} » sera retirée du calendrier. Les cartes, les exercices et les résultats sont conservés.`,
    async () => {
      if (await revisionStore.deleteSession(session.id)) refreshSessions()
    }
  )
}

onMounted(load)
</script>

<style scoped>
.calendar-page {
  display: flex;
  height: 100vh;
  overflow: hidden;
  background: var(--surface-muted);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  color: var(--slate-900);
  border: 10px solid rgb(var(--accent));
  border-radius: 16px;
}

.cal-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.cal-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 24px 12px;
  background: rgb(var(--white));
  border-bottom: 0.5px solid var(--slate-200);
}

.view-toggle {
  margin-left: auto;
  display: flex;
  border: 0.5px solid var(--slate-200);
  border-radius: 8px;
  overflow: hidden;
}

.propose-btn {
  padding: 6px 14px;
  font-size: 13px;
  font-weight: 600;
  border: 1px solid rgb(var(--accent));
  border-radius: 8px;
  background: rgb(var(--white));
  color: rgb(var(--accent));
  cursor: pointer;
}

.view-toggle button {
  padding: 6px 14px;
  font-size: 13px;
  border: none;
  background: transparent;
  cursor: pointer;
  color: var(--slate-500);
  font-weight: 500;
  transition:
    background 0.15s,
    color 0.15s;
}

.view-toggle button.active {
  background: rgb(var(--accent));
  color: rgb(var(--white));
}

.cal-body {
  flex: 1;
  display: flex;
  overflow: hidden;
}

.cal-content {
  flex: 1;
  overflow-y: auto;
  padding: 20px 24px;
  min-width: 0;
}

@media (max-width: 600px) {
  .cal-header {
    padding: 12px;
    flex-wrap: wrap;
  }
  .cal-content {
    padding: 12px;
  }
}
</style>
