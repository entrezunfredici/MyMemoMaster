/**
 * Worker des rappels : envoi, relances après un échec passager, échec définitif.
 * BullMQ est remplacé par une doublure qui expose le traitement et les écouteurs enregistrés par le worker.
 */
const mockWorker = { process: null, handlers: {}, close: jest.fn().mockResolvedValue(undefined) }

jest.mock('bullmq', () => ({
  Worker: jest.fn().mockImplementation((name, process) => {
    mockWorker.process = process
    return {
      on: (event, handler) => {
        mockWorker.handlers[event] = handler
      },
      close: mockWorker.close
    }
  })
}))
jest.mock('../../models', () => ({
  Reminder: { findByPk: jest.fn(), update: jest.fn() },
  User: {},
  Deadline: { findByPk: jest.fn() },
  RevisionSession: { findByPk: jest.fn() }
}))
jest.mock('../../helpers/sendEmail', () => jest.fn())
jest.mock('../../helpers/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() }))

const { Reminder, Deadline } = require('../../models')
const sendEmail = require('../../helpers/sendEmail')
const logger = require('../../helpers/logger')
const { startReminderWorker, closeReminderWorker } = require('../../jobs/reminder.worker')

/** Rappel en base, dont `update` modifie réellement l'état (comme une ligne Sequelize). */
function pendingReminder(overrides = {}) {
  const row = {
    id: 7,
    status: 'pending',
    entityType: 'deadline',
    entityId: 3,
    user: { name: 'Léa', email: 'lea@example.test' },
    ...overrides
  }
  row.update = jest.fn(async (values) => Object.assign(row, values))
  Reminder.findByPk.mockResolvedValue(row)
  Reminder.update.mockImplementation(async (values) => Object.assign(row, values))
  return row
}

const job = (overrides = {}) => ({
  id: 'reminder-7',
  data: { reminderId: 7 },
  attemptsMade: 1,
  opts: { attempts: 3 },
  ...overrides
})

beforeEach(() => {
  jest.clearAllMocks()
  sendEmail.mockReset().mockResolvedValue(undefined)
  Deadline.findByPk.mockResolvedValue({ name: 'Partiel', dueDate: '2026-12-28' })
  startReminderWorker()
})

afterEach(() => closeReminderWorker())

describe('traitement', () => {
  it('traitement - rappel en attente - envoie le mail et passe à « sent »', async () => {
    const row = pendingReminder()
    await mockWorker.process(job())
    expect(sendEmail).toHaveBeenCalledWith(
      expect.stringContaining('Partiel'),
      expect.any(String),
      'lea@example.test'
    )
    expect(row.status).toBe('sent')
  })

  it.each(['sent', 'cancelled', 'failed'])('traitement - rappel « %s » - aucun envoi', async (status) => {
    pendingReminder({ status })
    await mockWorker.process(job())
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('traitement - rappel supprimé - ignoré sans erreur', async () => {
    Reminder.findByPk.mockResolvedValue(null)
    await expect(mockWorker.process(job())).resolves.toBeUndefined()
    expect(sendEmail).not.toHaveBeenCalled()
  })
})

describe('échec d’envoi', () => {
  it('failed - une relance est prévue - le rappel reste « pending »', async () => {
    const row = pendingReminder()
    await mockWorker.handlers.failed(job(), new Error('SMTP indisponible'))
    expect(Reminder.update).not.toHaveBeenCalled()
    expect(row.status).toBe('pending')
    expect(logger.warn).toHaveBeenCalledWith(expect.stringMatching(/1\/3.*SMTP indisponible/))
  })

  it('failed - panne passagère - la relance envoie le rappel', async () => {
    const row = pendingReminder()
    const error = new Error('SMTP indisponible')
    sendEmail.mockRejectedValueOnce(error)

    await expect(mockWorker.process(job())).rejects.toThrow('SMTP indisponible')
    await mockWorker.handlers.failed(job(), error)
    await mockWorker.process(job())

    expect(sendEmail).toHaveBeenCalledTimes(2)
    expect(row.status).toBe('sent')
  })

  it('failed - tentatives épuisées - le rappel passe à « failed » et la cause est journalisée', async () => {
    const row = pendingReminder()
    await mockWorker.handlers.failed(job({ attemptsMade: 3, finishedOn: 1 }), new Error('SMTP indisponible'))
    expect(Reminder.update).toHaveBeenCalledWith({ status: 'failed' }, { where: { id: 7 } })
    expect(row.status).toBe('failed')
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('SMTP indisponible'))
  })

  it('failed - erreur non relançable dès la première tentative - le rappel passe à « failed »', async () => {
    const row = pendingReminder()
    await mockWorker.handlers.failed(job({ attemptsMade: 1, finishedOn: 1 }), new Error('définitive'))
    expect(row.status).toBe('failed')
  })

  it('failed - job absent - ne lève pas d’erreur', async () => {
    await expect(mockWorker.handlers.failed(undefined, new Error('job perdu'))).resolves.toBeUndefined()
    expect(Reminder.update).not.toHaveBeenCalled()
  })

  it('failed - base indisponible à l’échec définitif - erreur journalisée, pas propagée', async () => {
    Reminder.update.mockRejectedValue(new Error('base indisponible'))
    await expect(
      mockWorker.handlers.failed(job({ finishedOn: 1 }), new Error('SMTP'))
    ).resolves.toBeUndefined()
    expect(logger.error).toHaveBeenCalledTimes(2)
  })
})
