import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import ClassWhiteboardsPanel from '@/components/classroom/ClassWhiteboardsPanel.vue'
import { CONFIRM_ACTION_KEY } from '@/composables/useConfirmAction'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { notif } from '@/helpers/notif'

vi.mock('@/helpers/whiteboardApi', () => ({
  whiteboardApi: { list: vi.fn(), create: vi.fn(), setVisible: vi.fn(), archive: vi.fn(), restore: vi.fn(), remove: vi.fn() },
}))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn() } }))

const RouterLinkStub = { props: ['to'], template: '<a :href="to"><slot /></a>' }
const board = (over = {}) => ({ id: 1, title: 'Optique', visibleAt: null, archivedAt: null, updatedAt: '2026-12-10T10:00:00Z', ...over })
const ok = (status = 200, data = {}) => ({ status, data: { data } })

const mountPanel = async ({ boards = [board()], canManage = true, search = '', askConfirm = vi.fn() } = {}) => {
  whiteboardApi.list.mockResolvedValue(ok(200, boards))
  const wrapper = mount(ClassWhiteboardsPanel, {
    props: { groupId: 7, canManage, search },
    global: {
      stubs: { 'router-link': RouterLinkStub },
      provide: canManage ? { [CONFIRM_ACTION_KEY]: askConfirm } : {},
    },
  })
  await flushPromises()
  return wrapper
}
const items = (w) => w.findAll('[data-testid="class-whiteboard-item"]')
const buttons = (row) => row.findAll('button').map((b) => b.text())

beforeEach(() => vi.clearAllMocks())

describe('ClassWhiteboardsPanel - enseignant', () => {
  it('charge les tableaux du groupe et affiche leur statut de visibilité', async () => {
    const w = await mountPanel({ boards: [board(), board({ id: 2, title: 'Ondes', visibleAt: '2026-12-11T08:00:00Z' })] })

    expect(whiteboardApi.list).toHaveBeenCalledWith({ classGroupId: 7, archived: false })
    const statuses = w.findAll('[data-testid="class-whiteboard-status"]').map((s) => s.text())
    expect(statuses).toEqual(['Masqué aux élèves', 'Visible des élèves'])
    expect(buttons(items(w)[0])).toEqual(['Rendre visible', 'Archiver'])
    expect(buttons(items(w)[1])).toEqual(['Masquer', 'Archiver'])
    expect(items(w)[0].find('a').attributes('href')).toBe('/whiteboards/1')
  })

  it('crée un tableau dans le groupe puis recharge la liste', async () => {
    const w = await mountPanel({ boards: [] })
    whiteboardApi.create.mockResolvedValue(ok(201, board()))

    await w.find('[data-testid="class-whiteboard-title"]').setValue('Nouveau cours')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(whiteboardApi.create).toHaveBeenCalledWith({ title: 'Nouveau cours', classGroupId: 7 })
    expect(whiteboardApi.list).toHaveBeenCalledTimes(2)
  })

  it('création refusée : affiche le message de l\'API', async () => {
    const w = await mountPanel({ boards: [] })
    whiteboardApi.create.mockResolvedValue({ status: 403, data: { message: 'Seuls les enseignants du groupe peuvent y créer un tableau.' } })

    await w.find('[data-testid="class-whiteboard-title"]').setValue('X')
    await w.find('form').trigger('submit')
    await flushPromises()

    expect(notif.notify).toHaveBeenCalledWith('Seuls les enseignants du groupe peuvent y créer un tableau.', 'error')
  })

  it('rend visible un tableau masqué, masque un tableau visible', async () => {
    const w = await mountPanel({ boards: [board(), board({ id: 2, visibleAt: '2026-12-11T08:00:00Z' })] })
    whiteboardApi.setVisible.mockResolvedValue(ok())

    await items(w)[0].findAll('button')[0].trigger('click')
    await flushPromises()
    await items(w)[1].findAll('button')[0].trigger('click')
    await flushPromises()

    expect(whiteboardApi.setVisible.mock.calls).toEqual([[1, true], [2, false]])
  })

  it('archives : restaurer ou supprimer après confirmation', async () => {
    const askConfirm = vi.fn()
    const w = await mountPanel({ boards: [board({ archivedAt: '2026-12-12T00:00:00Z' })], askConfirm })

    expect(buttons(items(w)[0])).toEqual(['Restaurer', 'Supprimer'])
    await items(w)[0].findAll('button')[1].trigger('click')
    expect(whiteboardApi.remove).not.toHaveBeenCalled()
    expect(askConfirm).toHaveBeenCalledTimes(1)

    whiteboardApi.remove.mockResolvedValue(ok())
    await askConfirm.mock.calls[0][2]()
    expect(whiteboardApi.remove).toHaveBeenCalledWith(1)
  })

  it('recharge quand le groupe change', async () => {
    const w = await mountPanel()
    await w.setProps({ groupId: 8 })
    await flushPromises()
    expect(whiteboardApi.list).toHaveBeenLastCalledWith({ classGroupId: 8, archived: false })
  })
})

describe('ClassWhiteboardsPanel - élève', () => {
  it('consultation seule : ni création, ni statut, ni action', async () => {
    const w = await mountPanel({ canManage: false, boards: [board({ visibleAt: '2026-12-11T08:00:00Z' })] })

    expect(w.find('form').exists()).toBe(false)
    expect(w.find('[data-testid="class-whiteboard-status"]').exists()).toBe(false)
    expect(items(w)[0].findAll('button')).toHaveLength(0)
    expect(items(w)[0].find('a').attributes('href')).toBe('/whiteboards/1')
  })

  it('filtre par la recherche de la page et affiche un message si rien ne correspond', async () => {
    const w = await mountPanel({ canManage: false, boards: [board(), board({ id: 2, title: 'Ondes' })], search: 'ond' })
    expect(items(w).map((i) => i.find('a').text())).toEqual(['Ondes'])

    await w.setProps({ search: 'chimie' })
    expect(w.find('[data-testid="class-whiteboards-empty"]').text()).toBe('Aucun tableau correspondant.')
  })

  it('liste vide ou réponse inattendue : message d\'attente', async () => {
    whiteboardApi.list.mockResolvedValue({ status: 200, data: { data: null } })
    const w = mount(ClassWhiteboardsPanel, { props: { groupId: 7 }, global: { stubs: { 'router-link': RouterLinkStub } } })
    await flushPromises()
    expect(w.find('[data-testid="class-whiteboards-empty"]').text()).toBe('Aucun tableau partagé pour le moment.')
  })
})
