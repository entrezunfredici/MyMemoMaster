// Points d'entrée du parcours de révision adaptative (C-07.08) : « Commencer ma révision » depuis la to-do et le
// détail d'une séance du calendrier. Une séance qui a déjà un parcours ouvert propose « Reprendre ma révision » et
// ouvre directement ce parcours ; sinon, un écran de préparation permet d'indiquer un chapitre nouveau et la durée.
import { useRouter } from 'vue-router'
import { useGuidedRevisionStore } from '@/stores/guidedRevision'

/** @returns {{ canGuide: Function, label: Function, launch: Function, loadOpenRuns: Function }} */
export function useStartGuidedRevision() {
  const router = useRouter()
  const store = useGuidedRevisionStore()

  /** Une séance se révise en parcours si elle n'est pas faite et lie au moins un système ou une série. */
  const canGuide = (session) => Boolean(session && !session.isDone && (session.idSystem || session.idTest))

  const label = (session) => (store.openRunFor(session.id) ? 'Reprendre ma révision' : 'Commencer ma révision')

  const launch = async (session) => {
    const open = store.openRunFor(session.id)
    if (open) {
      await router.push({ name: 'guided-revision', params: { runId: String(open.runId) } })
      return
    }
    await router.push({ name: 'guided-revision-start', params: { sessionId: String(session.id) } })
  }

  const loadOpenRuns = () => store.fetchOpenRuns()

  return { canGuide, label, launch, loadOpenRuns }
}
