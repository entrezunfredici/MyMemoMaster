const {
  RUN_STATUS,
  RUN_EVENT,
  STEP_STATUS,
  STEP_EVENT,
  TERMINAL_STEP_STATUSES,
  TERMINAL_RUN_STATUSES,
  nextRunStatus,
  nextStepStatus
} = require('../../helpers/adaptiveRevisionStateMachine')

describe('nextStepStatus', () => {
  it.each([
    [STEP_STATUS.OFFERED, STEP_EVENT.START, STEP_STATUS.IN_PROGRESS],
    [STEP_STATUS.OFFERED, STEP_EVENT.SKIP, STEP_STATUS.SKIPPED],
    [STEP_STATUS.OFFERED, STEP_EVENT.FAIL, STEP_STATUS.FAILED],
    [STEP_STATUS.IN_PROGRESS, STEP_EVENT.COMPLETE, STEP_STATUS.COMPLETED],
    [STEP_STATUS.IN_PROGRESS, STEP_EVENT.SKIP, STEP_STATUS.SKIPPED],
    [STEP_STATUS.IN_PROGRESS, STEP_EVENT.FAIL, STEP_STATUS.FAILED],
    [STEP_STATUS.IN_PROGRESS, STEP_EVENT.INTERRUPT, STEP_STATUS.INTERRUPTED]
  ])('nextStepStatus - %s puis %s - passe à %s', (current, event, expected) => {
    expect(nextStepStatus(current, event)).toEqual({ status: expected, changed: true })
  })

  it('nextStepStatus - événement déjà appliqué - retourne l\'état courant sans changement (idempotence)', () => {
    expect(nextStepStatus(STEP_STATUS.COMPLETED, STEP_EVENT.COMPLETE)).toEqual({ status: STEP_STATUS.COMPLETED, changed: false })
    expect(nextStepStatus(STEP_STATUS.SKIPPED, STEP_EVENT.SKIP)).toEqual({ status: STEP_STATUS.SKIPPED, changed: false })
    expect(nextStepStatus(STEP_STATUS.IN_PROGRESS, STEP_EVENT.START)).toEqual({ status: STEP_STATUS.IN_PROGRESS, changed: false })
  })

  it('nextStepStatus - terminer une étape non démarrée - lève une erreur 409', () => {
    expect(() => nextStepStatus(STEP_STATUS.OFFERED, STEP_EVENT.COMPLETE)).toThrow(expect.objectContaining({ statusCode: 409 }))
  })

  it('nextStepStatus - événement sur une étape terminée par un autre événement - lève une erreur 409', () => {
    expect(() => nextStepStatus(STEP_STATUS.COMPLETED, STEP_EVENT.SKIP)).toThrow(expect.objectContaining({ statusCode: 409 }))
    expect(() => nextStepStatus(STEP_STATUS.SKIPPED, STEP_EVENT.START)).toThrow(expect.objectContaining({ statusCode: 409 }))
  })

  it('nextStepStatus - état inconnu - lève une erreur 400 en français', () => {
    expect(() => nextStepStatus('inconnu', STEP_EVENT.START)).toThrow(expect.objectContaining({ statusCode: 400, message: expect.stringContaining('état inconnu') }))
  })

  it('TERMINAL_STEP_STATUSES - aucun état terminal n\'accepte de nouvel événement', () => {
    for (const status of TERMINAL_STEP_STATUSES) {
      for (const event of Object.values(STEP_EVENT)) {
        const result = (() => {
          try {
            return nextStepStatus(status, event)
          } catch (error) {
            return { error: error.statusCode }
          }
        })()
        // Soit rejeté (409), soit rejoué à l'identique (changed false) : jamais un changement d'état.
        expect(result.changed === true).toBe(false)
      }
    }
  })
})

describe('nextRunStatus', () => {
  it.each([
    [RUN_STATUS.ACTIVE, RUN_EVENT.PAUSE, RUN_STATUS.PAUSED],
    [RUN_STATUS.ACTIVE, RUN_EVENT.FINISH, RUN_STATUS.COMPLETED],
    [RUN_STATUS.ACTIVE, RUN_EVENT.ABANDON, RUN_STATUS.ABANDONED],
    [RUN_STATUS.PAUSED, RUN_EVENT.RESUME, RUN_STATUS.ACTIVE],
    [RUN_STATUS.PAUSED, RUN_EVENT.FINISH, RUN_STATUS.COMPLETED],
    [RUN_STATUS.PAUSED, RUN_EVENT.ABANDON, RUN_STATUS.ABANDONED]
  ])('nextRunStatus - %s puis %s - passe à %s', (current, event, expected) => {
    expect(nextRunStatus(current, event)).toEqual({ status: expected, changed: true })
  })

  it('nextRunStatus - clôture répétée - idempotente', () => {
    expect(nextRunStatus(RUN_STATUS.COMPLETED, RUN_EVENT.FINISH)).toEqual({ status: RUN_STATUS.COMPLETED, changed: false })
    expect(nextRunStatus(RUN_STATUS.ABANDONED, RUN_EVENT.ABANDON)).toEqual({ status: RUN_STATUS.ABANDONED, changed: false })
    expect(nextRunStatus(RUN_STATUS.PAUSED, RUN_EVENT.PAUSE)).toEqual({ status: RUN_STATUS.PAUSED, changed: false })
    expect(nextRunStatus(RUN_STATUS.ACTIVE, RUN_EVENT.RESUME)).toEqual({ status: RUN_STATUS.ACTIVE, changed: false })
  })

  it('nextRunStatus - reprendre un parcours terminé ou abandonné - lève une erreur 409', () => {
    expect(() => nextRunStatus(RUN_STATUS.COMPLETED, RUN_EVENT.RESUME)).toThrow(expect.objectContaining({ statusCode: 409 }))
    expect(() => nextRunStatus(RUN_STATUS.ABANDONED, RUN_EVENT.RESUME)).toThrow(expect.objectContaining({ statusCode: 409 }))
  })

  it('nextRunStatus - abandonner un parcours terminé - lève une erreur 409', () => {
    expect(() => nextRunStatus(RUN_STATUS.COMPLETED, RUN_EVENT.ABANDON)).toThrow(expect.objectContaining({ statusCode: 409 }))
  })

  it('nextRunStatus - mettre en pause un parcours terminé - lève une erreur 409', () => {
    expect(() => nextRunStatus(RUN_STATUS.COMPLETED, RUN_EVENT.PAUSE)).toThrow(expect.objectContaining({ statusCode: 409 }))
  })

  it('nextRunStatus - statut inconnu - lève une erreur 400', () => {
    expect(() => nextRunStatus('inconnu', RUN_EVENT.PAUSE)).toThrow(expect.objectContaining({ statusCode: 400 }))
  })

  it('TERMINAL_RUN_STATUSES - contient les parcours terminés et abandonnés', () => {
    expect(TERMINAL_RUN_STATUSES).toEqual([RUN_STATUS.COMPLETED, RUN_STATUS.ABANDONED])
  })
})
