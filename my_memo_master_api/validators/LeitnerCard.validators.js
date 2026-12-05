const { body } = require('express-validator')

exports.addCard = [
  body('idQuestion').isInt({ min: 1 }).withMessage('idQuestion doit être un entier positif'),
  body('idSystem').isInt({ min: 1 }).withMessage('idSystem doit être un entier positif'),
  body('mindMapNodeId')
    .optional({ nullable: true })
    .isString()
    .withMessage('mindMapNodeId doit être une chaîne')
    .trim()
    .isLength({ min: 1, max: 64 })
    .withMessage('mindMapNodeId doit contenir entre 1 et 64 caractères')
]

exports.updateCard = [
  body('idQuestion').isInt({ min: 1 }).withMessage('idQuestion doit être un entier positif'),
  body('mindMapNodeId')
    .optional({ nullable: true })
    .isString()
    .withMessage('mindMapNodeId doit être une chaîne')
    .trim()
    .isLength({ min: 1, max: 64 })
    .withMessage('mindMapNodeId doit contenir entre 1 et 64 caractères')
]

exports.correctResponse = [
  body('cardId').isInt({ min: 1 }).withMessage('cardId doit être un entier positif'),
  // Mode libre : réponse obligatoire. Parcours adaptatif (runId) : l'étudiant peut valider sans réponse (« je ne sais
  // pas ») ; la carte compte alors comme traitée et comme ratée. Le champ doit rester une chaîne.
  body('studentAnswer')
    .custom((value, { req }) => {
      if (typeof value !== 'string') throw new Error("La réponse de l'étudiant est requise")
      if (value.trim() === '' && !req.body.runId) throw new Error("La réponse de l'étudiant est requise")
      return true
    })
    .trim(),
  // Facultatif : parcours de révision adaptative auquel rattacher la réponse (journal de tentatives).
  body('runId').optional().isInt({ min: 1 }).withMessage('runId doit être un entier positif').toInt()
]
