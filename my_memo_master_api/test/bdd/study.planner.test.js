// Tests fonctionnels de la proposition de séances : base SQLite en mémoire, couches réelles.

process.env.AUTH_JWT_SECRET = 'test-secret'
process.env.NODE_ENV = 'test'
process.env.VITE_FRONT_URL = 'http://localhost:5173'
process.env.DB_STORAGE = ':memory:'

jest.mock('../../jobs/fifo.cron', () => ({ startFifoCron: jest.fn() }))
jest.mock('../../jobs/reminder.worker', () => ({ startReminderWorker: jest.fn() }))
jest.mock('../../jobs/reminder.queue', () => ({ getReminderQueue: jest.fn(), closeReminderQueue: jest.fn() }))
jest.mock('../../jobs/kpiAlert.cron', () => ({ startKpiAlertCron: jest.fn() }))
jest.mock('../../helpers/logger', () => ({ info: jest.fn(), error: jest.fn(), warn: jest.fn() }))

const request = require('supertest')
const jwt = require('jsonwebtoken')
const app = require('../../app')
const db = require('../../models')

const BASE = '/api/v1/planning'
// Lundi : les 7 jours proposés vont du 2030-03-04 au 2030-03-10.
const MONDAY = '2030-03-04'
const day = (n) => `2030-03-${String(3 + n).padStart(2, '0')}`

let token
let userId
let groupId
let mathsSubject
let questionId

const get = (path, query) => request(app).get(`${BASE}${path}`).set('Authorization', `Bearer ${token}`).query(query || {})
const put = (body) => request(app).put(`${BASE}/preferences`).set('Authorization', `Bearer ${token}`).send(body)
const proposals = async (time = '08:00') => (await get('/proposals', { date: MONDAY, time })).body.data

const defaults = { days: [1, 2, 3, 4, 5, 6, 7], startTime: '18:00', endTime: '21:00', sessionMinutes: 30, maxPerDay: 1 }

async function createDeck(name, subjectId, cards) {
  const system = await db.LeitnerSystem.create({ name, idUser: userId, subjectId })
  const box = await db.LeitnerBox.create({ level: 1, intervall: 86400, color: 1, idSystem: system.idSystem })
  await db.LeitnerCard.bulkCreate(Array.from({ length: cards }, () => ({ idBox: box.idBox, idQuestion: questionId })))
  return system
}

async function createCourse(date, startTime, endTime, classGroupId = groupId) {
  const event = await db.CalendarEvent.create({ name: 'Cours', classGroupId, createdBy: userId })
  return db.EventOccurrence.create({ eventId: event.id, date, startTime, endTime })
}

beforeAll(async () => {
  await db.syncModels({ force: true })
  const role = await db.Role.create({ name: 'Étudiant' })
  const user = await db.User.create({
    name: 'Planificateur',
    email: 'planner@test.fr',
    password: 'x',
    roleId: role.roleId,
    hasValidatedEmail: true,
    createdAt: new Date(),
    updatedAt: new Date()
  })
  userId = user.userId
  token = jwt.sign({ id: userId }, 'test-secret', { expiresIn: '1d' })

  const group = await db.ClassGroup.create({ name: 'B3', createdBy: userId })
  groupId = group.id
  await db.ClassGroupUsers.create({ classGroupId: groupId, userId, role: 'student' })

  mathsSubject = (await db.Subject.create({ name: 'Maths' })).subjectId
  const historySubject = (await db.Subject.create({ name: 'Histoire' })).subjectId
  questionId = (await db.Question.create({ statement: 'Q', questionPosition: 0, type: 'text' })).idQuestion

  await createDeck('Histoire', historySubject, 40)
  await createDeck('Maths', mathsSubject, 10)
})

describe('Disponibilités', () => {
  test('lecture - jamais enregistrées - valeurs par défaut', async () => {
    const res = await get('/preferences')
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual(defaults)
  })

  test.each([
    [{ days: [] }, 'Choisissez au moins un jour.'],
    [{ startTime: '25:00' }, "L'heure de début doit être au format HH:MM."],
    [{ sessionMinutes: 5 }, 'La durée doit être comprise entre 10 et 180 minutes.'],
    [{ maxPerDay: 9 }, 'Le maximum par jour doit être compris entre 1 et 4.'],
    [{ endTime: '18:10' }, 'La plage horaire doit contenir au moins une séance.']
  ])('enregistrement - %j - refusé', async (patch, message) => {
    const res = await put({ ...defaults, ...patch })
    expect(res.status).toBe(400)
    expect(res.body.errors.map((e) => e.msg)).toContain(message)
  })

  test('sans authentification - 401', async () => {
    expect((await request(app).get(`${BASE}/proposals`)).status).toBe(401)
  })

  test.each([
    ['time répété', 'time[]=08:00&time[]=09:00'],
    ['date répétée', `date[]=${MONDAY}&date[]=${MONDAY}`],
    ['time en objet', 'time[a]=08:00']
  ])('%s - 400 sans calcul (un paramètre doit être une valeur unique)', async (_label, queryString) => {
    const res = await request(app).get(`${BASE}/proposals?${queryString}`).set('Authorization', `Bearer ${token}`)
    expect(res.status).toBe(400)
  })
})

describe('Propositions', () => {
  test('sans examen - le paquet le plus chargé passe en premier, puis les systèmes se relaient, sans rien créer', async () => {
    const data = await proposals()

    // Les cartes révisées reviennent le lendemain (boîte 1) : chaque système a des séances les jours suivants,
    // et à rythme égal celui qui attend le plus longtemps passe avant l'autre.
    expect(data.proposals.map((p) => [p.date, p.name, p.cards])).toEqual([
      [day(1), 'Histoire', 40],
      [day(2), 'Maths', 10],
      [day(3), 'Histoire', 40],
      [day(4), 'Maths', 10],
      [day(5), 'Histoire', 40],
      [day(6), 'Maths', 10],
      [day(7), 'Histoire', 40]
    ])
    // 40 cartes à 30 s = 20 min ; 10 cartes = 5 min, relevées au minimum de 10 min.
    expect(data.proposals.slice(0, 2).map((p) => [p.startTime, p.endTime])).toEqual([
      ['18:00', '18:20'],
      ['18:00', '18:10']
    ])
    expect(data.unplacedCards).toBe(0)
    expect(await db.RevisionSession.count()).toBe(0)
  })

  test('heure actuelle dans la plage - démarre au quart d’heure suivant', async () => {
    const data = await proposals('19:02')
    expect(data.proposals[0]).toMatchObject({ date: day(1), startTime: '19:15' })
  })

  test('plage du jour terminée - commence le lendemain', async () => {
    const data = await proposals('22:00')
    expect(data.proposals[0].date).toBe(day(2))
  })

  test('cours sur le créneau - la séance est placée après, les cours d’un autre groupe sont ignorés', async () => {
    const other = await db.ClassGroup.create({ name: 'Autre', createdBy: userId })
    const mine = await createCourse(day(1), '17:00', '19:30')
    const foreign = await createCourse(day(2), '18:00', '21:00', other.id)

    const data = await proposals()

    expect(data.proposals[0]).toMatchObject({ date: day(1), startTime: '19:30' })
    expect(data.proposals[1]).toMatchObject({ date: day(2), startTime: '18:00' })
    await Promise.all([mine.destroy(), foreign.destroy()])
  })

  test('examen proche - la matière concernée passe en premier', async () => {
    const occurrence = await createCourse(day(4), '08:00', '10:00')
    const exercise = await db.Test.create({ name: 'Algèbre', subjectId: mathsSubject, userId })
    const deadline = await db.Deadline.create({
      name: 'DS maths', type: 'ds', occurrenceId: occurrence.id, dueDate: day(4), testId: exercise.testId, createdBy: userId
    })

    const data = await proposals()

    expect(data.proposals[0]).toMatchObject({ name: 'Maths', exam: { name: 'DS maths', dueDate: day(4) } })
    expect(data.proposals.find((p) => p.name === 'Histoire')).toMatchObject({ exam: null })
    await deadline.destroy()
    await occurrence.destroy()
  })

  test('séance déjà planifiée - ni doublon, ni dépassement du maximum du jour', async () => {
    const [first] = (await proposals()).proposals
    const session = await db.RevisionSession.create({
      userId, name: first.name, date: first.date, startTime: first.startTime, endTime: first.endTime, idSystem: first.idSystem
    })

    const data = await proposals()

    // Rien de plus le jour de la séance planifiée ; la suite du plan commence le lendemain.
    expect(data.proposals.some((p) => p.date === first.date)).toBe(false)
    expect(data.proposals[0]).toMatchObject({ date: day(2), name: 'Maths' })
    await session.destroy()
  })

  test('disponibilités restreintes - respecte les jours, la durée et signale les cartes sans créneau', async () => {
    // Mercredi uniquement, 10 minutes (20 cartes à 30 s), une séance.
    const saved = await put({ days: [3], startTime: '12:00', endTime: '13:00', sessionMinutes: 10, maxPerDay: 1 })
    expect(saved.status).toBe(200)
    expect((await get('/preferences')).body.data).toEqual(saved.body.data)

    const data = await proposals()

    expect(data.proposals).toEqual([expect.objectContaining({ date: day(3), startTime: '12:00', endTime: '12:10', cards: 20 })])
    expect(data.unplacedCards).toBe(30)
  })

  test('rythme observé - la durée suit l’historique de l’étudiant', async () => {
    await put(defaults)
    const [system] = await db.LeitnerSystem.findAll({ where: { name: 'Histoire' } })
    await db.LeitnerReviewSession.create({ userId, idSystem: system.idSystem, cardsReviewed: 10, durationSeconds: 100, completed: true })

    const data = await proposals()

    // 40 cartes à 10 s ≈ 7 min, relevées au minimum de 10 min.
    expect(data.proposals[0]).toMatchObject({ name: 'Histoire', cards: 40, startTime: '18:00', endTime: '18:10' })
  })
})

describe('Rythme selon la maîtrise', () => {
  // Boîtes de niveau 1 à 5 ; `cards` = cartes dues par niveau (null = jamais révisées, donc dues aujourd'hui).
  // `notDue` : cartes de plus en boîte 5, pas dues avant la fin de l'horizon (elles comptent dans la taille du système).
  async function createLeveledDeck(name, subjectId, cardsByLevel, notDue = 0) {
    const system = await db.LeitnerSystem.create({ name, idUser: userId, subjectId })
    for (let level = 1; level <= 5; level += 1) {
      const box = await db.LeitnerBox.create({ level, intervall: 86400 * level, color: level, idSystem: system.idSystem })
      const count = cardsByLevel[level] || 0
      if (count) await db.LeitnerCard.bulkCreate(Array.from({ length: count }, () => ({ idBox: box.idBox, idQuestion: questionId })))
      if (level === 5 && notDue) {
        await db.LeitnerCard.bulkCreate(
          Array.from({ length: notDue }, () => ({ idBox: box.idBox, idQuestion: questionId, next_review_at: new Date('2030-04-01') }))
        )
      }
    }
    return system
  }

  async function removeDeck(system) {
    const boxes = await db.LeitnerBox.findAll({ where: { idSystem: system.idSystem } })
    await db.LeitnerCard.destroy({ where: { idBox: boxes.map((b) => b.idBox) } })
    await db.LeitnerBox.destroy({ where: { idSystem: system.idSystem } })
    await system.destroy()
  }

  const names = (data) => data.proposals.map((p) => [p.date, p.name])
  let physics

  beforeAll(async () => {
    await put(defaults)
    physics = (await db.Subject.create({ name: 'Physique' })).subjectId
  })

  test('système maîtrisé - proposé une fois, après les matières peu maîtrisées même avec plus de cartes', async () => {
    const mastered = await createLeveledDeck('Anglais', physics, { 5: 30 })

    const data = await proposals()

    // Histoire (40) et Maths (10) sont en boîte 1 : prioritaires malgré les 30 cartes d'Anglais, qui n'a qu'une
    // séance (ses cartes ne reviennent pas avant 5 jours) ; Histoire et Maths reprennent ensuite chaque jour.
    expect(names(data).slice(0, 3)).toEqual([[day(1), 'Histoire'], [day(2), 'Maths'], [day(3), 'Anglais']])
    expect(data.proposals.filter((p) => p.name === 'Anglais')).toHaveLength(1)
    expect(data.deferredCards).toBe(0)
    await removeDeck(mastered)
  })

  test('système maîtrisé avec peu de cartes dues - reporté, pas compté comme sans créneau', async () => {
    const mastered = await createLeveledDeck('Anglais', physics, { 5: 6 }, 20)

    const data = await proposals()

    expect(names(data).slice(0, 2)).toEqual([[day(1), 'Histoire'], [day(2), 'Maths']])
    expect(data.proposals.some((p) => p.name === 'Anglais')).toBe(false)
    expect(data.deferredCards).toBe(6)
    expect(data.unplacedCards).toBe(0)
    await removeDeck(mastered)
  })

  test('petit système maîtrisé - le seuil de cartes ne dépasse pas sa taille, il est tout de même planifié', async () => {
    const small = await createLeveledDeck('Anglais', physics, { 5: 3 })
    const data = await proposals()
    expect(names(data)).toContainEqual([day(3), 'Anglais'])
    expect(data.deferredCards).toBe(0)
    await removeDeck(small)
  })

  test('maîtrise moyenne - 5 cartes dues suffisent', async () => {
    const medium = await createLeveledDeck('Anglais', physics, { 3: 5 })
    const data = await proposals()
    expect(names(data)).toContainEqual([day(3), 'Anglais'])
    await removeDeck(medium)
  })

  test('révisé la veille - un système maîtrisé attend une semaine, un système faible revient', async () => {
    const mastered = await createLeveledDeck('Anglais', physics, { 5: 30 })
    const weak = await createLeveledDeck('Chimie', physics, { 1: 20 })
    // Dernière révision = révision réellement faite (session Leitner), pas séance planifiée.
    const reviews = await db.LeitnerReviewSession.bulkCreate(
      [mastered, weak].map((system) => ({
        userId, idSystem: system.idSystem, cardsReviewed: 10, durationSeconds: 300, completedAt: new Date('2030-03-03T18:00:00')
      }))
    )
    // Plusieurs séances par jour : les autres systèmes ne masquent pas le rythme testé.
    await put({ ...defaults, maxPerDay: 4 })

    const data = await proposals()

    const anglais = data.proposals.filter((p) => p.name === 'Anglais').map((p) => p.date)
    const chimie = data.proposals.filter((p) => p.name === 'Chimie').map((p) => p.date)
    expect(anglais).toEqual([day(7)]) // dimanche 3 mars + 7 jours
    // faible : dès le lendemain, puis au rythme des boîtes (cartes supposées réussies : boîte 2 → 2 jours, boîte 3 → 3 jours)
    expect(chimie).toEqual([1, 3, 6].map(day))

    await Promise.all(reviews.map((r) => r.destroy()))
    await Promise.all([removeDeck(mastered), removeDeck(weak)])
    await put(defaults)
  })

  test("séance planifiée jamais faite - une séance d'hier ne compte pas comme révision", async () => {
    const mastered = await createLeveledDeck('Anglais', physics, { 5: 30 })
    const missed = await db.RevisionSession.create({
      userId, name: 'Anglais', date: '2030-03-03', startTime: '18:00', endTime: '18:30', idSystem: mastered.idSystem
    })

    const data = await proposals()

    // Rien n'a été révisé : Anglais est proposé dès que son tour vient, sans attendre 7 jours.
    expect(data.proposals.some((p) => p.name === 'Anglais' && p.date === day(3))).toBe(true)
    await missed.destroy()
    await removeDeck(mastered)
  })

  test("séance du jour dont l'heure est passée et non faite - ses cartes sont replanifiées", async () => {
    const [first] = (await proposals()).proposals
    const session = await db.RevisionSession.create({
      userId, name: first.name, date: day(1), startTime: '10:00', endTime: '10:30', idSystem: first.idSystem
    })

    const data = await proposals('12:00')

    expect(data.proposals[0]).toMatchObject({ date: day(1), name: first.name })
    await session.destroy()
  })

  test("séance du jour faite - elle occupe le créneau du jour et ne réserve plus de cartes", async () => {
    const [first] = (await proposals()).proposals
    const session = await db.RevisionSession.create({
      userId, name: first.name, date: day(1), startTime: '10:00', endTime: '10:30', idSystem: first.idSystem, isDone: true
    })

    const data = await proposals('12:00')

    expect(data.proposals.some((p) => p.date === day(1))).toBe(false) // maxPerDay = 1 déjà atteint
    await session.destroy()
  })

  test('cartes en trop pour une séance - une deuxième séance le même jour quand il reste des créneaux', async () => {
    const big = await createLeveledDeck('Anglais', physics, { 1: 100 })
    // 10 minutes à 30 s par carte = 20 cartes par séance ; 100 cartes → plusieurs séances le premier jour.
    await put({ ...defaults, sessionMinutes: 10, maxPerDay: 4 })

    const data = await proposals()

    const first = data.proposals.filter((p) => p.name === 'Anglais' && p.date === day(1))
    expect(first.length).toBeGreaterThan(1)
    expect(first.reduce((sum, p) => sum + p.cards, 0)).toBeLessThanOrEqual(100)
    expect(new Set(first.map((p) => p.startTime)).size).toBe(first.length) // créneaux distincts
    await removeDeck(big)
    await put(defaults)
  })

  test("examen proche - le système maîtrisé n'attend plus ni le seuil de cartes ni le délai", async () => {
    const mastered = await createLeveledDeck('Anglais', physics, { 5: 6 })
    const occurrence = await createCourse(day(4), '08:00', '10:00')
    const exercise = await db.Test.create({ name: 'Oral', subjectId: physics, userId })
    const deadline = await db.Deadline.create({
      name: 'DS anglais', type: 'ds', occurrenceId: occurrence.id, dueDate: day(4), testId: exercise.testId, createdBy: userId
    })

    const data = await proposals()

    expect(data.proposals[0]).toMatchObject({ date: day(1), name: 'Anglais', cards: 6, exam: { name: 'DS anglais' } })
    await deadline.destroy()
    await occurrence.destroy()
    await removeDeck(mastered)
  })

  test('créneaux insuffisants - les cartes voulues mais non placées restent « sans créneau »', async () => {
    await put({ ...defaults, days: [3], maxPerDay: 1 })
    const data = await proposals()
    expect(data.proposals).toHaveLength(1)
    expect(data.unplacedCards).toBeGreaterThan(0)
    await put(defaults)
  })
})


describe('Échéances (heure, examens multiples) et fuseau', () => {
  const dayjs = require('dayjs')
  const planner = require('../../services/StudyPlanner.service')

  let examSeq = 0
  // Crée une échéance sur la matière Maths ; retourne une fonction de nettoyage.
  async function addExam(name, dueDate, dueTime = null) {
    examSeq += 1
    const occurrence = await createCourse(dueDate, '07:00', '08:00')
    const exercise = await db.Test.create({ name: `Exercice ${examSeq}`, subjectId: mathsSubject, userId })
    const deadline = await db.Deadline.create({
      name, type: 'ds', occurrenceId: occurrence.id, dueDate, dueTime, testId: exercise.testId, createdBy: userId
    })
    return async () => {
      await deadline.destroy()
      await occurrence.destroy()
    }
  }

  beforeAll(async () => {
    await put(defaults)
  })

  test("examen le jour même à 19:00 - la séance de préparation se termine avant l'heure de l'échéance", async () => {
    const cleanup = await addExam('DS maths', day(1), '19:00')
    const data = await proposals()

    const maths = data.proposals.find((p) => p.date === day(1) && p.name === 'Maths')
    expect(maths).toMatchObject({ startTime: '18:00', exam: { name: 'DS maths', dueTime: '19:00' } })
    expect(maths.endTime <= '19:00').toBe(true)
    await cleanup()
  })

  test("examen le jour même, créneau trop court avant l'heure - aucune préparation proposée après l'examen", async () => {
    const cleanup = await addExam('DS maths', day(1), '18:05') // une séance Maths dure au moins 10 min : 18:00–18:10 dépasserait
    const data = await proposals()

    expect(data.proposals.some((p) => p.date === day(1) && p.name === 'Maths')).toBe(false)
    expect(data.proposals.some((p) => p.exam?.name === 'DS maths' && p.date === day(1))).toBe(false)
    await cleanup()
  })

  test("examen sans heure le jour même - non proposé comme préparation ce jour-là (préparation finie la veille)", async () => {
    const cleanup = await addExam('DS sans heure', day(1))
    const data = await proposals()

    expect(data.proposals.filter((p) => p.exam?.name === 'DS sans heure')).toEqual([])
    await cleanup()
  })

  test("deux examens de la matière - une fois le premier passé, c'est le suivant qui compte", async () => {
    const cleanups = [await addExam('DS 1', day(1)), await addExam('DS 2', day(3))]
    const data = await proposals()

    const early = data.proposals.filter((p) => p.name === 'Maths' && p.date <= day(2))
    expect(early.length).toBeGreaterThan(0)
    expect(early.every((p) => p.exam?.name === 'DS 2')).toBe(true)
    // Après le deuxième examen, plus aucune échéance : les séances Maths ne portent plus d'examen.
    expect(data.proposals.filter((p) => p.name === 'Maths' && p.date > day(3)).every((p) => p.exam === null)).toBe(true)
    await Promise.all(cleanups.map((c) => c()))
  })

  test('paramètre timeZone invalide - 400 ; fuseau valide - 200', async () => {
    expect((await get('/proposals', { timeZone: 'Pays/Inconnu' })).status).toBe(400)
    expect((await get('/proposals', { timeZone: 'Europe/Paris', date: MONDAY, time: '08:00' })).status).toBe(200)
    expect((await get('/proposals', { timeZone: ['Europe/Paris', 'Asia/Tokyo'] })).status).toBe(400)
  })

  test("fuseau enregistré (gamification) - l'horloge du serveur fait foi, la date envoyée par le client est ignorée", async () => {
    const zone = 'Pacific/Kiritimati' // UTC+14 : le jour local diffère souvent de celui du serveur
    await db.UserGamificationSettings.create({ userId, timezone: zone })
    const localToday = dayjs().tz(zone).format('YYYY-MM-DD')

    const data = (await get('/proposals', { date: MONDAY, time: '08:00' })).body.data

    expect(data.proposals.length).toBeGreaterThan(0)
    expect(data.proposals.every((p) => p.date !== MONDAY)).toBe(true)
    // Au plus le lendemain du jour local (plage 18h–21h déjà passée aujourd'hui) : pas la date 2030 du client.
    expect(data.proposals[0].date <= dayjs(localToday).add(1, 'day').format('YYYY-MM-DD')).toBe(true)
    await db.UserGamificationSettings.destroy({ where: { userId } })
  })

  test('date de rappel lue dans le fuseau de l’étudiant - une carte due à 23h30 UTC change de jour selon le fuseau', async () => {
    const system = await db.LeitnerSystem.create({ name: 'Fuseau', idUser: userId, subjectId: mathsSubject })
    const box = await db.LeitnerBox.create({ level: 1, intervall: 86400, color: 1, idSystem: system.idSystem })
    await db.LeitnerCard.create({ idBox: box.idBox, idQuestion: questionId, next_review_at: new Date('2030-03-05T23:30:00Z') })

    const dueOn = async (zone, date) => {
      const decks = await planner._findDueCards(userId, dayjs('2030-03-04'), dayjs('2030-03-10'), zone)
      return decks.find((d) => d.name === 'Fuseau').countDue(date)
    }
    expect(await dueOn('Europe/Paris', '2030-03-05')).toBe(0) // 00h30 le 6 à Paris
    expect(await dueOn('Europe/Paris', '2030-03-06')).toBe(1)
    expect(await dueOn('America/New_York', '2030-03-05')).toBe(1) // 18h30 le 5 à New York
    expect(await dueOn(null, '2030-03-10')).toBe(1)

    await db.LeitnerCard.destroy({ where: { idBox: box.idBox } })
    await box.destroy()
    await system.destroy()
  })
})
