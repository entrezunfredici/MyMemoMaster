// État du parcours de révision adaptative affiché par le bandeau, la page d'accueil du parcours et le bilan (C-07.08).
// Le serveur est la source de vérité : ce store ne décide rien, il relaie les appels, garde la dernière vue reçue et
// la date de réception (pour décompter le temps restant à l'écran). Aucune persistance : l'URL (?run=&step=) et
// GET /adaptive-revisions/open permettent de retrouver un parcours après un rechargement.
import { defineStore } from 'pinia'
import { adaptiveRevisionApi } from '@/helpers/adaptiveRevisionApi'
import { notif } from '@/helpers/notif'

export const useGuidedRevisionStore = defineStore('guidedRevision', {
  state: () => ({
    // Dernière vue du parcours renvoyée par l'API, et instant (ms) où elle a été reçue
    run: null,
    snapshotAt: 0,
    summary: null,
    openRuns: [],
    loading: false,
  }),

  getters: {
    isActive: (state) => state.run?.status === 'active',
    isPaused: (state) => state.run?.status === 'paused',
    isTerminal: (state) => ['completed', 'abandoned'].includes(state.run?.status),
    current: (state) => state.run?.nextActivity ?? null,
    /** Parcours ouvert (actif ou en pause) d'une séance planifiée, ou null. */
    openRunFor: (state) => (revisionSessionId) =>
      state.openRuns.find((run) => run.revisionSessionId === revisionSessionId) ?? null,
  },

  actions: {
    applyView(view) {
      this.run = view
      this.snapshotAt = Date.now()
    },

    /**
     * Temps restant à l'instant `now` : la vue reçue moins le temps écoulé depuis, tant que le parcours est actif.
     * Le temps écoulé n'est jamais négatif : un compteur d'écran initialisé avant la réponse du serveur ne doit pas
     * afficher plus de temps que celui annoncé.
     */
    remainingNow(now = Date.now()) {
      if (!this.run) return 0
      if (this.run.status !== 'active') return this.run.remainingSeconds
      const elapsed = Math.max(0, Math.floor((now - this.snapshotAt) / 1000))
      return Math.max(0, this.run.remainingSeconds - elapsed)
    },

    // Appel d'API commun : retourne les données, ou null (message déjà affiché). Un conflit de version (409 avec
    // `currentState`) resynchronise la vue au lieu de laisser l'écran périmé.
    async call(request, errorMessage, { okStatuses = [200] } = {}) {
      try {
        const resp = await request()
        if (resp && okStatuses.includes(resp.status)) return resp
        if (resp?.status === 409 && resp.data?.currentState) this.applyView(resp.data.currentState)
        notif.notify(resp?.data?.message || errorMessage, 'error')
        return null
      } catch {
        notif.notify(errorMessage, 'error')
        return null
      }
    },

    /** Charge la liste des parcours ouverts (échec silencieux : seul le libellé « Reprendre » en dépend). */
    async fetchOpenRuns() {
      try {
        const resp = await adaptiveRevisionApi.listOpen()
        this.openRuns = resp?.status === 200 && Array.isArray(resp.data) ? resp.data : []
      } catch {
        this.openRuns = []
      }
    },

    /**
     * Démarre un parcours pour une séance planifiée, ou retrouve celui qui est déjà ouvert.
     *
     * @param {number} revisionSessionId - Séance planifiée
     * @param {{ allocatedSeconds?: number, chapterIsNew?: boolean }} [options]
     * @returns {Promise<{ run: object, resumed: boolean }|null>} null si l'API refuse (message affiché)
     */
    async start(revisionSessionId, { allocatedSeconds, chapterIsNew } = {}) {
      const body = { revisionSessionId }
      if (allocatedSeconds) body.allocatedSeconds = allocatedSeconds
      if (chapterIsNew) body.chapterIsNew = true
      this.loading = true
      const resp = await this.call(() => adaptiveRevisionApi.start(body), 'Erreur lors du démarrage de la révision.', {
        okStatuses: [200, 201],
      })
      this.loading = false
      if (!resp) return null
      this.applyView(resp.data)
      return { run: resp.data, resumed: resp.data.resumed === true }
    },

    /**
     * Démarre une révision sans séance planifiée (cartes à réviser mais rien de prévu aujourd'hui) : le serveur crée la
     * séance du jour sur le système le plus chargé.
     *
     * @returns {Promise<{ run: object, resumed: boolean }|null>} null si l'API refuse (message affiché)
     */
    async startNow() {
      this.loading = true
      const resp = await this.call(() => adaptiveRevisionApi.startNow(), 'Erreur lors du démarrage de la révision.', {
        okStatuses: [200, 201],
      })
      this.loading = false
      if (!resp) return null
      this.applyView(resp.data)
      return { run: resp.data, resumed: resp.data.resumed === true }
    },

    /** @param {number} runId @returns {Promise<boolean>} true si l'état a été chargé */
    async load(runId) {
      this.loading = true
      const resp = await this.call(() => adaptiveRevisionApi.get(runId), 'Parcours de révision introuvable.')
      this.loading = false
      if (!resp) return false
      this.applyView(resp.data)
      return true
    },

    // Les transitions envoient la version connue : un autre onglet qui a avancé provoque un conflit géré par `call`.
    async transition(request, errorMessage) {
      const resp = await this.call(request, errorMessage)
      if (!resp) return false
      this.applyView(resp.data)
      return true
    },

    /**
     * Signe de vie : si le serveur a entre-temps mis le parcours en pause pour inactivité, la vue reçue le dit et
     * l'écran se met à jour. Échec silencieux (réseau coupé : la pause automatique fera son travail côté serveur).
     */
    async heartbeat() {
      if (!this.run || this.run.status !== 'active') return
      try {
        const resp = await adaptiveRevisionApi.heartbeat(this.run.runId)
        // Une réponse n'est appliquée que si c'est bien une vue du MÊME parcours : toute autre forme (corps vide, erreur
        // d'un proxy) ne doit jamais remplacer l'état affiché.
        const view = resp?.data
        if (resp?.status === 200 && view?.runId === this.run.runId && view.status && view.status !== this.run.status) {
          this.applyView(view)
        }
      } catch {
        // volontairement silencieux
      }
    },

    pause() {
      return this.transition(
        () => adaptiveRevisionApi.pause(this.run.runId, { expectedVersion: this.run.version }),
        'Erreur lors de la mise en pause du parcours.'
      )
    },

    resume() {
      return this.transition(
        () => adaptiveRevisionApi.resume(this.run.runId, { expectedVersion: this.run.version }),
        'Erreur lors de la reprise du parcours.'
      )
    },

    /** @param {'user_finished'|'time_limit'|'no_activity'} [endReason] */
    finish(endReason = 'user_finished') {
      return this.transition(
        () => adaptiveRevisionApi.finish(this.run.runId, { expectedVersion: this.run.version, endReason }),
        'Erreur lors de la clôture du parcours.'
      )
    },

    abandon() {
      return this.transition(
        () => adaptiveRevisionApi.abandon(this.run.runId, { expectedVersion: this.run.version }),
        "Erreur lors de l'abandon du parcours."
      )
    },

    /** Passe l'activité proposée : le serveur ne la reproposera pas et choisit la suite. */
    skipCurrent() {
      const step = this.run?.nextActivity
      if (!step) return Promise.resolve(false)
      return this.transition(
        () =>
          adaptiveRevisionApi.sendStepEvent(this.run.runId, step.stepId, {
            event: 'skip',
            expectedVersion: this.run.version,
          }),
        "Erreur lors du passage de l'activité."
      )
    },

    async fetchSummary(runId) {
      const resp = await this.call(() => adaptiveRevisionApi.summary(runId), 'Erreur lors de la lecture du bilan.')
      if (!resp) return false
      this.summary = resp.data
      return true
    },

    reset() {
      this.run = null
      this.snapshotAt = 0
      this.summary = null
    },
  },
})
