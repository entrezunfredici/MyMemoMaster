const { addInterval } = require('../../services/time.service')

describe('time.service — addInterval', () => {
  const base = new Date('2026-12-07T10:00:00.000Z')

  test.each([
    ['second', 1, 1000],
    ['minute', 2, 2 * 60 * 1000],
    ['hour', 3, 3 * 3600 * 1000],
    ['day', 1, 86400 * 1000],
    ['week', 2, 14 * 86400 * 1000]
  ])('ajoute %s × %i', (unit, amount, ms) => {
    expect(addInterval(base, { amount, unit }).getTime()).toBe(base.getTime() + ms)
  })

  test('ne modifie pas la date d’origine et renvoie une nouvelle Date', () => {
    const copy = base.getTime()
    const result = addInterval(base, { amount: 1, unit: 'day' })
    expect(result).not.toBe(base)
    expect(base.getTime()).toBe(copy)
  })

  test('quantité nulle : même instant', () => {
    expect(addInterval(base, { amount: 0, unit: 'hour' }).getTime()).toBe(base.getTime())
  })

  test('quantité négative : recule dans le temps', () => {
    expect(addInterval(base, { amount: -1, unit: 'day' }).getTime()).toBe(base.getTime() - 86400000)
  })

  test('unité inconnue : erreur explicite', () => {
    expect(() => addInterval(base, { amount: 1, unit: 'month' })).toThrow('Unsupported unit: month')
  })

  test('unité absente : erreur', () => {
    expect(() => addInterval(base, { amount: 1 })).toThrow('Unsupported unit')
  })
})
