import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import WhiteboardsPage from '@/pages/WhiteboardsPage.vue'
import { whiteboardApi } from '@/helpers/whiteboardApi'

vi.mock('@/helpers/whiteboardApi', () => ({
  whiteboardApi: { list: vi.fn(), create: vi.fn(), archive: vi.fn(), restore: vi.fn(), duplicate: vi.fn(), remove: vi.fn() },
}))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn() } }))

const RouterLinkStub = { props: ['to'], template: '<a :href="to"><slot /></a>' }
const item = (over = {}) => ({ id: 1, title: 'Physique', isOwner: true, archivedAt: null, updatedAt: '2026-12-01T10:00:00Z', ...over })

const mountPage = async (boards = [item()]) => {
  whiteboardApi.list.mockResolvedValue({ status: 200, data: { data: boards } })
  const wrapper = mount(WhiteboardsPage, {
    global: { stubs: { 'router-link': RouterLinkStub, LoaderComponent: true, ModalComponent: true } },
  })
  await flushPromises()
  return wrapper
}

beforeEach(() => vi.clearAllMocks())

describe('WhiteboardsPage', () => {
  it('affiche les tableaux avec leur statut de propriété', async () => {
    const wrapper = await mountPage([item(), item({ id: 2, title: 'Chimie', isOwner: false })])
    const rows = wrapper.findAll('[data-testid="whiteboard-item"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('propriétaire')
    expect(rows[1].text()).toContain('Partagé avec vous')
    // un tableau partagé n'offre aucune action de gestion
    expect(rows[1].findAll('button')).toHaveLength(0)
  })

  it("affiche un message quand il n'y a aucun tableau", async () => {
    const wrapper = await mountPage([])
    expect(wrapper.find('[data-testid="whiteboard-empty"]').exists()).toBe(true)
  })

  it('crée un tableau puis recharge la liste', async () => {
    const wrapper = await mountPage([])
    whiteboardApi.create.mockResolvedValue({ status: 201, data: { data: item() } })
    await wrapper.find('[data-testid="whiteboard-title"]').setValue('Nouveau')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(whiteboardApi.create).toHaveBeenCalledWith({ title: 'Nouveau' })
    expect(whiteboardApi.list).toHaveBeenCalledTimes(2)
  })

  it("propose restaurer et supprimer sur un tableau archivé, avec confirmation", async () => {
    const wrapper = await mountPage([item({ archivedAt: '2026-12-02T00:00:00Z' })])
    const labels = wrapper.findAll('[data-testid="whiteboard-item"] button').map((b) => b.text())
    expect(labels).toEqual(['Dupliquer', 'Restaurer', 'Supprimer'])
    await wrapper.findAll('[data-testid="whiteboard-item"] button')[2].trigger('click')
    expect(whiteboardApi.remove).not.toHaveBeenCalled()
  })
})
