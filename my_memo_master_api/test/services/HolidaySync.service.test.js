const mockSchedules = []

jest.mock('../../models/index', () => ({
  instance: { sync: jest.fn() },
  HolidaySchedule: {
    findOne: jest.fn(({ where }) => Promise.resolve(mockSchedules.find((s) => s.zone === where.zone) || null)),
    create: jest.fn((data) => {
      const row = { ...data, update: jest.fn(async (patch) => Object.assign(row, patch)) }
      mockSchedules.push(row)
      return Promise.resolve(row)
    })
  }
}))
jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))

const dayjs = require('dayjs')
const service = require('../../services/HolidaySync.service')

// Dates de l'API : minuit local exprimé en UTC (été → 22:00 la veille, hiver → 23:00 la veille).
const row = (description, start, end) => ({ description, start_date: start, end_date: end })
const NOEL = row('Vacances de Noël', '2026-12-18T23:00:00+00:00', '2027-01-03T23:00:00+00:00')
const PONT = row("Pont de l'Ascension", '2027-05-06T22:00:00+00:00', '2027-05-06T22:00:00+00:00')
const ETE_DEBUT = row("Début des Vacances d'Été", '2028-07-03T22:00:00+00:00', '2028-07-03T22:00:00+00:00')

const respond = (results, ok = true, status = 200) =>
  Promise.resolve({ ok, status, json: () => Promise.resolve({ results }) })

describe('HolidaySync Service', () => {
  beforeEach(() => {
    mockSchedules.length = 0
    global.fetch = jest.fn()
  })
  afterAll(() => delete global.fetch)

  describe('_toPeriod', () => {
    it('convertit en dates locales et retire le jour de reprise', () => {
      expect(service._toPeriod(NOEL)).toEqual({ label: 'Noël', startDate: '2026-12-19', endDate: '2027-01-03' })
    })

    it('conserve un jour isolé (pont) tel quel', () => {
      expect(service._toPeriod(PONT)).toEqual({ label: "Pont de l'Ascension", startDate: '2027-05-07', endDate: '2027-05-07' })
    })

    it.each([
      ['Vacances de la Toussaint', 'Toussaint'],
      ["Vacances d'Hiver", 'Hiver'],
      ['Vacances de Printemps', 'Printemps'],
      ["Vacances d'Été", 'Été']
    ])('simplifie le libellé « %s »', (description, label) => {
      expect(service._toPeriod(row(description, NOEL.start_date, NOEL.end_date)).label).toBe(label)
    })

    it('ignore « Début des vacances d\'été » (reprise non publiée) et les lignes sans dates', () => {
      expect(service._toPeriod(ETE_DEBUT)).toBeNull()
      expect(service._toPeriod(row('Vacances de Noël', null, null))).toBeNull()
    })
  })

  describe('fetchZone', () => {
    it('interroge la ville représentative de la zone pour l\'année en cours et la suivante', async () => {
      global.fetch.mockReturnValue(respond([NOEL, ETE_DEBUT]))
      const periods = await service.fetchZone('A', dayjs('2026-12-02'))

      const url = decodeURIComponent(global.fetch.mock.calls[0][0].replace(/\+/g, ' '))
      expect(url).toContain('location="Lyon"')
      expect(url).toContain('annee_scolaire="2026-2027"')
      expect(url).toContain('annee_scolaire="2027-2028"')
      expect(periods).toEqual([{ label: 'Noël', startDate: '2026-12-19', endDate: '2027-01-03' }])
    })

    it('en juillet, l\'année scolaire en cours est celle qui a commencé l\'automne précédent', async () => {
      global.fetch.mockReturnValue(respond([]))
      await service.fetchZone('C', dayjs('2027-07-10'))
      const url = decodeURIComponent(global.fetch.mock.calls[0][0].replace(/\+/g, ' '))
      expect(url).toContain('annee_scolaire="2026-2027"')
      expect(url).toContain('annee_scolaire="2027-2028"')
    })

    it('lève une erreur si l\'API répond en erreur', async () => {
      global.fetch.mockReturnValue(respond([], false, 503))
      await expect(service.fetchZone('B')).rejects.toThrow('503')
    })
  })

  describe('syncAll', () => {
    it('crée les trois plannings officiels sur une base vide', async () => {
      global.fetch.mockImplementation(() => respond([NOEL]))
      const report = await service.syncAll()

      expect(report.map((r) => r.status)).toEqual(['updated', 'updated', 'updated'])
      expect(mockSchedules.map((s) => s.zone)).toEqual(['A', 'B', 'C'])
      expect(mockSchedules[0]).toMatchObject({ name: 'Zone A', periods: [expect.objectContaining({ label: 'Noël' })] })
    })

    it('met à jour un planning existant', async () => {
      mockSchedules.push({ zone: 'A', periods: [], update: jest.fn() })
      global.fetch.mockImplementation(() => respond([NOEL]))
      await service.syncAll()
      expect(mockSchedules[0].update).toHaveBeenCalledWith(expect.objectContaining({ periods: [expect.any(Object)] }))
    })

    it('une zone en échec garde ses périodes et n\'empêche pas les autres', async () => {
      const kept = [{ label: 'Noël', startDate: '2026-12-19', endDate: '2027-01-03' }]
      mockSchedules.push({ zone: 'A', periods: kept, update: jest.fn() })
      global.fetch
        .mockImplementationOnce(() => Promise.reject(new Error('réseau coupé')))
        .mockImplementation(() => respond([NOEL]))

      const report = await service.syncAll()
      expect(report[0]).toMatchObject({ zone: 'A', status: 'failed', error: 'réseau coupé' })
      expect(report[1].status).toBe('updated')
      expect(mockSchedules[0].update).not.toHaveBeenCalled()
      expect(mockSchedules[0].periods).toBe(kept)
    })

    it('une réponse vide n\'écrase pas les périodes connues', async () => {
      mockSchedules.push({ zone: 'A', periods: [{}], update: jest.fn() })
      global.fetch.mockImplementation(() => respond([]))
      const report = await service.syncAll()
      expect(report[0]).toEqual({ zone: 'A', status: 'unchanged', periods: 1 })
      expect(mockSchedules[0].update).not.toHaveBeenCalled()
    })
  })
})
