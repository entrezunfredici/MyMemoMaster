import { describe, it, expect, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import WhiteboardZonesComponent from '@/components/whiteboard/WhiteboardZonesComponent.vue'

const zone = (id, over = {}) => ({ id, name: id, isDefault: false, parentZoneId: null, zIndex: 0, x: 10, y: 20, width: 300, height: 200, ...over })
const ZONES = [zone('main', { name: 'Zone principale', isDefault: true }), zone('exo', { name: 'Exercice', zIndex: 1 }), zone('q1', { name: 'Question 1', parentZoneId: 'exo' })]

const mountZones = (props = {}) =>
  mount(WhiteboardZonesComponent, {
    props: { zones: ZONES, rename: vi.fn().mockResolvedValue(true), place: vi.fn().mockResolvedValue(true), remove: vi.fn().mockResolvedValue(true), ...props },
  })
const rows = (w) => w.findAll('[data-testid="whiteboard-zone-row"]')

describe('WhiteboardZonesComponent', () => {
  it('liste les zones encadrées (pas la zone par défaut), indentées selon l\'arbre', () => {
    const w = mountZones()
    expect(rows(w).map((r) => r.find('input[type="text"]').element.value)).toEqual(['Exercice', 'Question 1'])
    expect(rows(w)[1].attributes('style')).toContain('margin-left: 1.25rem')
  })

  it('aucune zone encadrée : explique comment en créer', () => {
    const w = mountZones({ zones: [ZONES[0]] })
    expect(w.find('[data-testid="whiteboard-zones-empty"]').exists()).toBe(true)
  })

  it('renommer : appelle la page ; refus : le champ reprend le nom enregistré', async () => {
    const rename = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    const w = mountZones({ rename })
    const input = rows(w)[0].find('input[type="text"]')

    await input.setValue('Exercice 1')
    expect(rename).toHaveBeenCalledWith('exo', 'Exercice 1')

    await input.setValue('Refusé')
    await flushPromises()
    expect(input.element.value).toBe('Exercice')
  })

  it('supprimer demande confirmation ; annuler ne supprime rien', async () => {
    const remove = vi.fn().mockResolvedValue(true)
    const w = mountZones({ remove })

    await rows(w)[0].find('button[aria-label="Supprimer la zone Exercice"]').trigger('click')
    expect(rows(w)[0].find('[role="alert"]').text()).toContain('les zones qu\'elle contient')
    await rows(w)[0].findAll('[role="alert"] button')[1].trigger('click')
    expect(remove).not.toHaveBeenCalled()

    await rows(w)[0].find('button[aria-label="Supprimer la zone Exercice"]').trigger('click')
    await rows(w)[0].findAll('[role="alert"] button')[0].trigger('click')
    expect(remove).toHaveBeenCalledWith('exo')
  })

  it('tableau archivé : champs et boutons désactivés', () => {
    const w = mountZones({ disabled: true })
    expect(rows(w)[0].find('input').attributes('disabled')).toBeDefined()
    expect(rows(w)[0].find('button').attributes('disabled')).toBeDefined()
  })

  it('position et taille saisies au clavier : la zone est placée avec le nouveau rectangle', async () => {
    const place = vi.fn().mockResolvedValue(true)
    const w = mountZones({ place })

    await rows(w)[0].find('[data-testid="zone-x"]').setValue('120')
    await rows(w)[0].find('[data-testid="zone-height"]').setValue('250')

    expect(place.mock.calls).toEqual([
      ['exo', { x: 120, y: 20, width: 300, height: 200 }],
      ['exo', { x: 10, y: 20, width: 300, height: 250 }],
    ])
    expect(rows(w)[0].find('legend').text()).toBe('Position et taille de Exercice')
  })

  it('saisie invalide (vide, taille trop petite) : message, valeur rétablie, rien d\'envoyé', async () => {
    const place = vi.fn()
    const w = mountZones({ place })
    const width = rows(w)[0].find('[data-testid="zone-width"]')

    await width.setValue('5')
    expect(rows(w)[0].find('[role="alert"]').text()).toBe('La largeur et la hauteur valent au moins 20.')
    expect(width.element.value).toBe('300')

    await rows(w)[0].find('[data-testid="zone-y"]').setValue('')
    expect(rows(w)[0].find('[role="alert"]').text()).toBe('Saisissez un nombre.')
    expect(place).not.toHaveBeenCalled()
  })

  it('refus du serveur : la valeur enregistrée revient dans le champ', async () => {
    const w = mountZones({ place: vi.fn().mockResolvedValue(false) })
    const x = rows(w)[0].find('[data-testid="zone-x"]')
    await x.setValue('999')
    await flushPromises()
    expect(x.element.value).toBe('10')
  })
})
