const jwt = require('jsonwebtoken')

process.env.AUTH_JWT_SECRET = 'test-secret'
const planToken = require('../../helpers/planPreviewToken')

const proposals = [
  { proposalId: 'p1', date: '2030-03-04', startTime: '18:00', endTime: '18:20', idSystem: 3, name: 'Histoire', cards: 40, exam: { name: 'DS' }, extra: 'ignoré' },
  { proposalId: 'p2', date: '2030-03-05', startTime: '18:00', endTime: '18:10', idSystem: 4, name: 'Maths', cards: 10 }
]

describe('planPreviewToken', () => {
  test("aller-retour - retrouve les propositions de l'utilisateur, sans champ superflu", () => {
    const { proposals: back } = planToken.verify(7, planToken.sign(7, proposals))
    expect(back).toHaveLength(2)
    expect(back[0]).toEqual({ proposalId: 'p1', date: '2030-03-04', startTime: '18:00', endTime: '18:20', idSystem: 3, name: 'Histoire', cards: 40 })
  })

  test("le fuseau de l'aperçu est signé dans le jeton ; absent ou invalide, il vaut null", () => {
    expect(planToken.verify(7, planToken.sign(7, proposals, { zone: 'Europe/Paris' })).zone).toBe('Europe/Paris')
    expect(planToken.verify(7, planToken.sign(7, proposals)).zone).toBeNull()
    expect(planToken.verify(7, planToken.sign(7, proposals, { zone: 'Pas/UneZone' })).zone).toBeNull()
  })

  test("aperçu d'un autre utilisateur - refusé comme un aperçu invalide (pas de fuite)", () => {
    expect(() => planToken.verify(8, planToken.sign(7, proposals))).toThrow(expect.objectContaining({ statusCode: 400 }))
  })

  test('jeton modifié ou illisible - 400', () => {
    const token = planToken.sign(7, proposals)
    const [header, payload, signature] = token.split('.')
    const forged = Buffer.from(JSON.stringify({ uid: 7, proposals: [{ ...proposals[0], startTime: '03:00' }] })).toString('base64url')
    expect(() => planToken.verify(7, `${header}.${forged}.${signature}`)).toThrow(expect.objectContaining({ statusCode: 400 }))
    expect(() => planToken.verify(7, `${header}.${payload}.AAAA`)).toThrow(expect.objectContaining({ statusCode: 400 }))
    expect(() => planToken.verify(7, 'n-importe-quoi')).toThrow(expect.objectContaining({ statusCode: 400 }))
  })

  test('jeton expiré - 409 avec un message qui demande de recalculer', () => {
    const expired = planToken.sign(7, proposals, { ttlSeconds: -10 })
    expect(() => planToken.verify(7, expired)).toThrow(expect.objectContaining({ statusCode: 409, message: expect.stringContaining('expiré') }))
  })

  test("un jeton d'accès de l'authentification n'est pas accepté comme aperçu, ni l'inverse", () => {
    const accessToken = jwt.sign({ id: 7 }, 'test-secret', { expiresIn: '1d' })
    expect(() => planToken.verify(7, accessToken)).toThrow(expect.objectContaining({ statusCode: 400 }))
    expect(() => jwt.verify(planToken.sign(7, proposals), 'test-secret')).toThrow()
  })
})
