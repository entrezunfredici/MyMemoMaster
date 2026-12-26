const dayjs = require('dayjs')

// ── Mocks ────────────────────────────────────────────────────────────────────
jest.mock('../../helpers/logger', () => ({ error: jest.fn(), warn: jest.fn() }))

const mockRevisionSession = { findAll: jest.fn() }
const mockLeitnerSystem = { findAll: jest.fn() }
const mockLeitnerBox = { findAll: jest.fn() }
const mockLeitnerCard = { findAll: jest.fn(), count: jest.fn() }

jest.mock('../../models', () => ({
  RevisionSession: mockRevisionSession,
  LeitnerSystem: mockLeitnerSystem,
  LeitnerBox: mockLeitnerBox,
  LeitnerCard: mockLeitnerCard
}))

const mockDeadlineService = { findAll: jest.fn() }
jest.mock('../../services/Deadline.service', () => mockDeadlineService)

const planningService = require('../../services/Planning.service')

const TODAY = dayjs().format('YYYY-MM-DD')
const TOMORROW = dayjs().add(1, 'day').format('YYYY-MM-DD')

// Helper : simule un utilisateur sans systèmes Leitner
function noLeitner() {
  mockLeitnerSystem.findAll.mockResolvedValue([])
  mockLeitnerBox.findAll.mockResolvedValue([])
}

beforeEach(() => jest.clearAllMocks())

// ── getLoad ───────────────────────────────────────────────────────────────────
describe('getLoad', () => {
  test('getLoad - aucune donnée - retourne des jours à zéro', async () => {
    mockRevisionSession.findAll.mockResolvedValue([])
    noLeitner()
    mockDeadlineService.findAll.mockResolvedValue([])

    const result = await planningService.getLoad(1, 3)

    expect(result).toHaveLength(3)
    expect(result[0]).toEqual({ date: TODAY, cardsDue: 0, sessions: 0, deadlines: 0, loadScore: 0 })
  })

  test('getLoad - sessions présentes - comptées par jour', async () => {
    mockRevisionSession.findAll.mockResolvedValue([
      { date: TODAY },
      { date: TODAY },
      { date: TOMORROW }
    ])
    noLeitner()
    mockDeadlineService.findAll.mockResolvedValue([])

    const result = await planningService.getLoad(1, 2)

    expect(result[0].sessions).toBe(2)
    expect(result[1].sessions).toBe(1)
    expect(result[0].loadScore).toBe(6) // 2 sessions × 3
  })

  test('getLoad - deadline dans la plage - comptée', async () => {
    mockRevisionSession.findAll.mockResolvedValue([])
    noLeitner()
    mockDeadlineService.findAll.mockResolvedValue([{ dueDate: TOMORROW, name: 'Rendu' }])

    const result = await planningService.getLoad(1, 2)

    expect(result[1].deadlines).toBe(1)
    expect(result[1].loadScore).toBe(5) // 1 deadline × 5
  })

  test('getLoad - cartes Leitner dues - comptées', async () => {
    mockRevisionSession.findAll.mockResolvedValue([])
    mockLeitnerSystem.findAll.mockResolvedValue([{ idSystem: 1 }])
    mockLeitnerBox.findAll.mockResolvedValue([{ idBox: 10, idSystem: 1 }])
    mockLeitnerCard.findAll.mockResolvedValue([
      { next_review_at: dayjs().toDate() }
    ])
    mockLeitnerCard.count.mockResolvedValue(3) // 3 cartes en retard
    mockDeadlineService.findAll.mockResolvedValue([])

    const result = await planningService.getLoad(1, 1)

    // 3 overdue + 1 due aujourd'hui = 4
    expect(result[0].cardsDue).toBe(4)
    expect(result[0].loadScore).toBe(4)
  })

  test('getLoad - erreur DeadlineService - non bloquante', async () => {
    mockRevisionSession.findAll.mockResolvedValue([])
    noLeitner()
    mockDeadlineService.findAll.mockRejectedValue(new Error('DB error'))

    const result = await planningService.getLoad(1, 1)

    expect(result).toHaveLength(1)
    expect(result[0].deadlines).toBe(0)
  })
})

// ── getPriorities ─────────────────────────────────────────────────────────────
describe('getPriorities', () => {
  test('getPriorities - aucune donnée - retourne des catégories vides', async () => {
    mockDeadlineService.findAll.mockResolvedValue([])
    mockRevisionSession.findAll.mockResolvedValue([])
    noLeitner()

    const result = await planningService.getPriorities(1)

    expect(result.overdue).toEqual([])
    expect(result.today).toEqual([])
    expect(result.upcoming).toEqual([])
  })

  test('getPriorities - deadline en retard - dans overdue avec daysOverdue', async () => {
    const overdueDate = dayjs().subtract(3, 'day').format('YYYY-MM-DD')
    mockDeadlineService.findAll.mockResolvedValue([{ id: 1, name: 'Rendu', dueDate: overdueDate, dueTime: null }])
    mockRevisionSession.findAll.mockResolvedValue([])
    noLeitner()

    const result = await planningService.getPriorities(1)

    expect(result.overdue).toHaveLength(1)
    expect(result.overdue[0].daysOverdue).toBe(3)
    expect(result.overdue[0].type).toBe('deadline')
  })

  test('getPriorities - deadline aujourd\'hui - dans today', async () => {
    mockDeadlineService.findAll.mockResolvedValue([{ id: 2, name: 'DS', dueDate: TODAY, dueTime: '10:00' }])
    mockRevisionSession.findAll.mockResolvedValue([])
    noLeitner()

    const result = await planningService.getPriorities(1)

    expect(result.today.find((i) => i.type === 'deadline')).toBeDefined()
    expect(result.today[0].name).toBe('DS')
  })

  test('getPriorities - session aujourd\'hui - dans today', async () => {
    mockDeadlineService.findAll.mockResolvedValue([])
    mockRevisionSession.findAll
      .mockResolvedValueOnce([{ id: 1, name: 'Maths', startTime: '09:00', endTime: '11:00' }]) // today
      .mockResolvedValueOnce([]) // upcoming
    noLeitner()

    const result = await planningService.getPriorities(1)

    expect(result.today.find((i) => i.type === 'revision_session')).toBeDefined()
  })

  test('getPriorities - session à venir - dans upcoming avec daysUntil', async () => {
    mockDeadlineService.findAll.mockResolvedValue([])
    mockRevisionSession.findAll
      .mockResolvedValueOnce([]) // today
      .mockResolvedValueOnce([{ id: 2, name: 'Physique', date: TOMORROW, startTime: '14:00' }]) // upcoming
    noLeitner()

    const result = await planningService.getPriorities(1)

    // Les séances déjà faites sont écartées, aujourd'hui comme à venir.
    for (const [query] of mockRevisionSession.findAll.mock.calls.slice(-2)) expect(query.where.isDone).toBe(false)

    expect(result.upcoming.find((i) => i.type === 'revision_session')).toBeDefined()
    expect(result.upcoming[0].daysUntil).toBe(1)
  })

  test('getPriorities - cartes Leitner dues - dans today avec type leitner', async () => {
    mockDeadlineService.findAll.mockResolvedValue([])
    mockRevisionSession.findAll.mockResolvedValue([])
    mockLeitnerSystem.findAll.mockResolvedValue([{ idSystem: 1, name: 'Histoire' }])
    mockLeitnerBox.findAll.mockResolvedValue([{ idBox: 10, idSystem: 1 }])
    mockLeitnerCard.count.mockResolvedValue(5)

    const result = await planningService.getPriorities(1)

    const leitnerItem = result.today.find((i) => i.type === 'leitner')
    expect(leitnerItem).toBeDefined()
    expect(leitnerItem.cardsDue).toBe(5)
    expect(leitnerItem.name).toBe('Histoire')
  })

  test('getPriorities - today trié deadlines > sessions > leitner', async () => {
    mockDeadlineService.findAll.mockResolvedValue([{ id: 1, name: 'Rendu', dueDate: TODAY, dueTime: null }])
    mockRevisionSession.findAll
      .mockResolvedValueOnce([{ id: 2, name: 'Révision', startTime: '10:00', endTime: '12:00' }])
      .mockResolvedValueOnce([])
    mockLeitnerSystem.findAll.mockResolvedValue([{ idSystem: 1, name: 'Bio' }])
    mockLeitnerBox.findAll.mockResolvedValue([{ idBox: 5, idSystem: 1 }])
    mockLeitnerCard.count.mockResolvedValue(3)

    const result = await planningService.getPriorities(1)

    expect(result.today[0].type).toBe('deadline')
    expect(result.today[1].type).toBe('revision_session')
    expect(result.today[2].type).toBe('leitner')
  })

  // Trois systèmes avec des cartes dues : Maths (matière 1), Histoire (2), Anglais (sans matière).
  function threeSystems(counts) {
    mockRevisionSession.findAll.mockResolvedValue([])
    mockLeitnerSystem.findAll.mockResolvedValue([
      { idSystem: 1, name: 'Maths', subjectId: 1 },
      { idSystem: 2, name: 'Histoire', subjectId: 2 },
      { idSystem: 3, name: 'Anglais', subjectId: null }
    ])
    mockLeitnerBox.findAll.mockResolvedValue([
      { idBox: 10, idSystem: 1 },
      { idBox: 20, idSystem: 2 },
      { idBox: 30, idSystem: 3 }
    ])
    counts.forEach((c) => mockLeitnerCard.count.mockResolvedValueOnce(c))
  }
  const inDays = (n) => dayjs().add(n, 'day').format('YYYY-MM-DD')
  const exam = (name, subjectId, days, type = 'ds') => ({ id: name, name, type, dueDate: inDays(days), test: { subjectId } })
  const leitnerItems = (result) => result.today.filter((i) => i.type === 'leitner')

  test('getPriorities - examens proches - cartes triées par urgence avec exam renseigné', async () => {
    mockDeadlineService.findAll.mockResolvedValue([exam('DS maths', 1, 10), exam('DS histoire', 2, 3)])
    threeSystems([4, 2, 50])

    const items = leitnerItems(await planningService.getPriorities(1))

    expect(items.map((i) => i.name)).toEqual(['Histoire', 'Maths', 'Anglais'])
    expect(items[0].exam).toEqual({ name: 'DS histoire', type: 'ds', dueDate: inDays(3), dueTime: null, daysUntil: 3 })
    expect(items[2].exam).toBeNull()
  })

  test('getPriorities - même date - le DS passe avant le devoir', async () => {
    mockDeadlineService.findAll.mockResolvedValue([exam('Devoir maths', 1, 5, 'devoir'), exam('DS histoire', 2, 5)])
    threeSystems([9, 1, 0])

    const items = leitnerItems(await planningService.getPriorities(1))

    expect(items.map((i) => i.name)).toEqual(['Histoire', 'Maths'])
  })

  test('getPriorities - échéance hors fenêtre, passée ou sans exercice - tri par cartes dues', async () => {
    mockDeadlineService.findAll.mockResolvedValue([
      exam('Lointain', 1, 15),
      exam('Passé', 2, -1),
      { id: 'x', name: 'Sans exercice', type: 'ds', dueDate: inDays(1), test: null }
    ])
    threeSystems([2, 7, 5])

    const items = leitnerItems(await planningService.getPriorities(1))

    expect(items.map((i) => i.name)).toEqual(['Histoire', 'Anglais', 'Maths'])
    expect(items.every((i) => i.exam === null)).toBe(true)
  })

  test('getPriorities - plusieurs échéances par matière - retient la plus proche, J+14 inclus', async () => {
    mockDeadlineService.findAll.mockResolvedValue([exam('Tard', 1, 14), exam('Proche', 1, 2), exam('Limite', 2, 14)])
    threeSystems([1, 1, 0])

    const items = leitnerItems(await planningService.getPriorities(1))

    expect(items.map((i) => i.exam.name)).toEqual(['Proche', 'Limite'])
  })

  test('getPriorities - erreur DeadlineService - non bloquante', async () => {
    mockDeadlineService.findAll.mockRejectedValue(new Error('DB error'))
    mockRevisionSession.findAll.mockResolvedValue([])
    noLeitner()

    const result = await planningService.getPriorities(1)

    expect(result.overdue).toEqual([])
    expect(result.today).toEqual([])
  })
})

// ── Échéances par matière, résolues jour par jour (SP-03) ────────────────────
describe('_examsListBySubject / _examFor', () => {
  const deadline = (name, dueDate, dueTime, subjectId = 7) => ({ name, type: 'ds', dueDate, dueTime, test: { subjectId } })
  const examsOf = (...deadlines) => planningService._examsListBySubject(deadlines).get(7)

  it('conserve toutes les échéances de la matière, triées par date puis heure, heure au format HH:MM', () => {
    const list = examsOf(deadline('B', '2030-03-10', '14:00:00'), deadline('A', '2030-03-05', null), deadline('C', '2030-03-10', '09:00:00'))
    expect(list.map((e) => e.name)).toEqual(['A', 'C', 'B'])
    expect(list[1].dueTime).toBe('09:00')
    expect(list[0].dueTime).toBeNull()
  })

  it('ignore une échéance sans exercice (donc sans matière)', () => {
    const map = planningService._examsListBySubject([{ name: 'X', type: 'ds', dueDate: '2030-03-05', dueTime: null, test: null }])
    expect(map.size).toBe(0)
  })

  it("retient l'échéance suivante une fois la première passée", () => {
    const list = examsOf(deadline('Premier', '2030-03-05', null), deadline('Second', '2030-03-09', null))
    expect(planningService._examFor(list, '2030-03-04')).toMatchObject({ name: 'Premier', daysUntil: 1 })
    expect(planningService._examFor(list, '2030-03-05')).toMatchObject({ name: 'Second', daysUntil: 4 })
    expect(planningService._examFor(list, '2030-03-09')).toBeNull()
  })

  it("le jour même, une échéance sans heure n'est pas une préparation (fin de préparation la veille)", () => {
    expect(planningService._examFor(examsOf(deadline('Jour J', '2030-03-05', null)), '2030-03-05')).toBeNull()
  })

  it("le jour même, une échéance avec une heure reste une préparation, l'heure est conservée", () => {
    expect(planningService._examFor(examsOf(deadline('Jour J', '2030-03-05', '09:00:00')), '2030-03-05')).toMatchObject({
      name: 'Jour J',
      dueTime: '09:00',
      daysUntil: 0
    })
  })

  it("ignore une échéance hors de la fenêtre de 14 jours, mesurée depuis le jour de la séance", () => {
    const list = examsOf(deadline('Loin', '2030-03-30', null))
    expect(planningService._examFor(list, '2030-03-10')).toBeNull()
    expect(planningService._examFor(list, '2030-03-16')).toMatchObject({ daysUntil: 14 })
  })

  it('sans échéance : null', () => {
    expect(planningService._examFor(undefined, '2030-03-05')).toBeNull()
  })
})
