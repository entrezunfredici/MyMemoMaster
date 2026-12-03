import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import MindmapBoxLegend from '@/components/mindmap/MindmapBoxLegend.vue'
import { useMindMapBuilderStore } from '@/stores/mindmapBuilder'

describe('MindmapBoxLegend', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('aucune carte liée - rien à légender, la légende est absente', () => {
    const wrapper = mount(MindmapBoxLegend)
    expect(wrapper.find('[data-testid="mindmap-box-legend"]').exists()).toBe(false)
  })

  it('explique que la couleur est la boîte Leitner et non le score de la séance', () => {
    useMindMapBuilderStore().boxLegend = [{ level: 1, color: '#e40101' }]
    const wrapper = mount(MindmapBoxLegend)
    expect(wrapper.text()).toContain('boîte Leitner de sa flashcard')
    expect(wrapper.text()).toContain('Ce n’est pas votre score de la séance')
  })

  it('une entrée par boîte, avec son libellé en texte et sa couleur', () => {
    useMindMapBuilderStore().boxLegend = [
      { level: 1, color: '#e40101' },
      { level: 2, color: '#fb9609' },
    ]
    const wrapper = mount(MindmapBoxLegend)
    const items = wrapper.findAll('li')
    expect(items.map((i) => i.text())).toEqual(['Boîte 1', 'Boîte 2'])
    expect(items[0].find('span').attributes('aria-hidden')).toBe('true')
    expect(items[0].find('span').attributes('style')).toContain('background')
  })

  it('la région est nommée par son titre (RGAA)', () => {
    useMindMapBuilderStore().boxLegend = [{ level: 3, color: '#01b207' }]
    const wrapper = mount(MindmapBoxLegend)
    const region = wrapper.find('section')
    expect(region.attributes('aria-labelledby')).toBe('box-legend-title')
    expect(wrapper.find('#box-legend-title').text()).toBe('Couleurs des nœuds')
  })
})
