import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import WhiteboardClassRightsComponent from '@/components/whiteboard/WhiteboardClassRightsComponent.vue'
import { whiteboardApi } from '@/helpers/whiteboardApi'
import { notif } from '@/helpers/notif'

vi.mock('@/helpers/whiteboardApi', () => ({
  whiteboardApi: { listPermissions: vi.fn(), grantPermission: vi.fn(), revokePermission: vi.fn() },
}))
vi.mock('@/helpers/notif', () => ({ notif: { notify: vi.fn() } }))

const GROUP = 7
const zone = (id, over = {}) => ({ id, name: id, isDefault: false, parentZoneId: null, zIndex: 0, ...over })
const ZONES = [
  zone('ex', { name: 'Exercice', zIndex: 1 }),
  zone('main', { name: 'Zone principale', isDefault: true }),
  zone('q1', { name: 'Question 1', parentZoneId: 'ex' }),
]
const classRule = (id, actions) => ({ id, subjectType: 'classGroup', subjectId: GROUP, actions })

const mountRights = async ({ rules = {}, zones = ZONES, ...props } = {}) => {
  whiteboardApi.listPermissions.mockImplementation((boardId, zoneId) =>
    Promise.resolve({ status: 200, data: { data: rules[zoneId] || [] } }),
  )
  const wrapper = mount(WhiteboardClassRightsComponent, {
    props: { boardId: 3, classGroupId: GROUP, zones, boardVisible: true, ...props },
  })
  await flushPromises()
  return wrapper
}
const rows = (w) => w.findAll('[data-testid="whiteboard-class-right"]')
const selectOf = (w, index) => rows(w)[index].find('select')

beforeEach(() => vi.clearAllMocks())

describe('WhiteboardClassRightsComponent', () => {
  it('liste les zones dans l\'ordre de l\'arbre avec le niveau de la classe', async () => {
    const w = await mountRights({ rules: { ex: [classRule(1, ['read', 'create']), { id: 2, subjectType: 'user', subjectId: 5, actions: ['read'] }] } })

    expect(rows(w).map((r) => r.find('label').text())).toEqual(['Tout le tableau', 'Exercice', 'Question 1'])
    expect([0, 1, 2].map((i) => selectOf(w, i).element.value)).toEqual(['read', 'draw', 'inherit'])
    expect(rows(w)[2].attributes('style')).toContain('margin-left: 1.25rem')
  })

  it('ouvre l\'écriture : enregistre la règle de la classe', async () => {
    const w = await mountRights()
    whiteboardApi.grantPermission.mockResolvedValue({ status: 201, data: { data: classRule(9, ['read', 'create']) } })

    await selectOf(w, 0).setValue('draw')
    await flushPromises()

    expect(whiteboardApi.grantPermission).toHaveBeenCalledWith(3, 'main', {
      subjectType: 'classGroup',
      subjectId: GROUP,
      actions: ['read', 'create'],
    })
    expect(notif.notify).toHaveBeenCalledWith('Droits de la classe enregistrés.', 'success')
  })

  it('revenir à « consulter » sur une zone racine retire la règle', async () => {
    const w = await mountRights({ rules: { main: [classRule(4, ['read', 'create'])] } })
    whiteboardApi.revokePermission.mockResolvedValue({ status: 200, data: {} })

    await selectOf(w, 0).setValue('read')
    await flushPromises()

    expect(whiteboardApi.revokePermission).toHaveBeenCalledWith(3, 'main', 4)
    expect(whiteboardApi.grantPermission).not.toHaveBeenCalled()
  })

  it('« consulter » sur une zone imbriquée enregistre une règle de lecture (prime sur la parente)', async () => {
    const w = await mountRights({ rules: { ex: [classRule(1, ['read', 'create'])] } })
    whiteboardApi.grantPermission.mockResolvedValue({ status: 201, data: { data: classRule(5, ['read']) } })

    await selectOf(w, 2).setValue('read')
    await flushPromises()

    expect(whiteboardApi.grantPermission).toHaveBeenCalledWith(3, 'q1', expect.objectContaining({ actions: ['read'] }))
  })

  it('échec de l\'API : message et retour au niveau précédent', async () => {
    const w = await mountRights()
    whiteboardApi.grantPermission.mockResolvedValue({ status: 409, data: { message: 'Ce tableau est archivé.' } })

    await selectOf(w, 0).setValue('edit')
    await flushPromises()

    expect(notif.notify).toHaveBeenCalledWith('Ce tableau est archivé.', 'error')
    expect(selectOf(w, 0).element.value).toBe('read')
  })

  it('règle personnalisée : affichée comme telle, non sélectionnable', async () => {
    const w = await mountRights({ rules: { main: [classRule(1, ['read', 'edit_content'])] } })
    const custom = selectOf(w, 0).find('option[value="custom"]')
    expect(custom.exists()).toBe(true)
    expect(custom.attributes('disabled')).toBeDefined()
    expect(selectOf(w, 0).element.value).toBe('custom')
  })

  it('tableau masqué ou archivé : avertissements ; archivé : menus désactivés', async () => {
    const w = await mountRights({ boardVisible: false, archived: true })
    expect(w.find('[data-testid="whiteboard-class-rights-hidden"]').exists()).toBe(true)
    expect(w.text()).toContain('archivé')
    expect(selectOf(w, 0).attributes('disabled')).toBeDefined()
  })

  it('droits illisibles : message d\'erreur', async () => {
    whiteboardApi.listPermissions.mockResolvedValue({ status: 403, data: {} })
    const w = mount(WhiteboardClassRightsComponent, { props: { boardId: 3, classGroupId: GROUP, zones: ZONES } })
    await flushPromises()
    expect(w.find('[role="alert"]').text()).toBe('Impossible de charger les droits de la classe.')
  })
})
