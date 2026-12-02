import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '@/helpers/api'
import { notif } from '@/helpers/notif'

export const usePlanningStore = defineStore('planning', () => {
  const priorities = ref({ overdue: [], today: [], upcoming: [] })
  const load = ref([])

  async function fetchPriorities() {
    try {
      const res = await api.get('/planning/priorities')
      if (res && res.status === 200) {
        priorities.value = res.data.data
      }
    } catch {
      notif.notify('Erreur lors du chargement des priorités.', 'error')
    }
  }

  async function fetchLoad(days = 14) {
    try {
      const res = await api.get('/planning/load', { days })
      if (res && res.status === 200) {
        load.value = res.data.data
      }
    } catch {
      notif.notify('Erreur lors du chargement de la charge de révision.', 'error')
    }
  }

  // Les trois appels suivants rendent null (ou false) en cas d'échec, après notification.
  async function request(call, errorMessage) {
    try {
      const res = await call()
      if (res?.status === 200) return res.data.data
      notif.notify(res?.data?.message || errorMessage, 'error')
    } catch {
      notif.notify(errorMessage, 'error')
    }
    return null
  }

  const fetchPreferences = () =>
    request(() => api.get('planning/preferences'), 'Erreur lors du chargement des disponibilités.')

  const savePreferences = (preferences) =>
    request(() => api.put('planning/preferences', preferences), "Erreur lors de l'enregistrement des disponibilités.")

  // La date et l'heure locales sont envoyées : le serveur n'est pas forcément dans le fuseau de l'étudiant.
  const fetchProposals = (now = new Date()) => {
    const pad = (n) => String(n).padStart(2, '0')
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`
    return request(() => api.get('planning/proposals', { date, time }), 'Erreur lors du calcul du plan de révision.')
  }

  return { priorities, load, fetchPriorities, fetchLoad, fetchPreferences, savePreferences, fetchProposals }
})
