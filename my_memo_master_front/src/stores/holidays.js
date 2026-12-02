import { defineStore } from 'pinia'
import { api } from '@/helpers/api'

// Vacances scolaires affichées dans le calendrier de l'utilisateur (établissements de ses groupes).
export const useHolidayStore = defineStore('holidays', {
  state: () => ({
    // [{ label, startDate, endDate }] — dates AAAA-MM-JJ, bornes incluses
    periods: [],
  }),

  actions: {
    // Pas de notification en cas d'échec : l'absence de vacances ne doit pas gêner l'ouverture du calendrier.
    async fetchMine() {
      const resp = await api.get('holiday-schedules/mine')
      if (resp?.status !== 200) return false
      this.periods = resp.data.data ?? []
      return true
    },
  },
})
