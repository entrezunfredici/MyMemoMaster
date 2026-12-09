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

  // La date et l'heure locales sont envoyées avec le fuseau du navigateur : le serveur n'est pas forcément dans le
  // fuseau de l'étudiant. Si un fuseau est déjà enregistré côté serveur (réglages de gamification), il fait foi.
  const fetchProposals = (now = new Date()) => {
    const pad = (n) => String(n).padStart(2, '0')
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`
    const params = { date, time }
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (timeZone) params.timeZone = timeZone
    return request(() => api.get('planning/proposals', params), 'Erreur lors du calcul du plan de révision.')
  }

  // Confirmation en lot, tout ou rien : toutes les séances choisies sont créées ou aucune. `idempotencyKey` permet de
  // renvoyer la même requête sans doublon. Rend { ok, sessions, replayed } ou { ok: false, status, message, conflicts } :
  // un 409 porte le diagnostic créneau par créneau (`conflicts`), l'interface propose alors de recalculer.
  async function confirmPlan({ planId, selectedProposalIds, idempotencyKey }) {
    const fallback = 'Erreur lors de la confirmation du plan de révision.'
    try {
      const res = await api.post('planning/confirm', { planId, selectedProposalIds, idempotencyKey })
      if (res?.status === 200 || res?.status === 201) {
        return { ok: true, sessions: res.data?.data?.sessions ?? [], replayed: !!res.data?.data?.replayed }
      }
      return { ok: false, status: res?.status, message: res?.data?.message || fallback, conflicts: res?.data?.conflicts ?? [] }
    } catch {
      return { ok: false, message: fallback, conflicts: [] }
    }
  }

  return { priorities, load, fetchPriorities, fetchLoad, fetchPreferences, savePreferences, fetchProposals, confirmPlan }
})
