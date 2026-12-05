const { Response } = require('../models/index')

// Éléments partagés par l'export (écriture) et l'import (validation/fusion) des données personnelles.

// CHOIX: requête dédiée sur Response plutôt que l'include `Question.response`
// RAISON: cette association est un hasOne (un seul objet) alors qu'une question peut avoir
// plusieurs réponses (QCM) : l'include en perdrait et ne renvoie pas un tableau
async function loadResponsesByQuestion(questionIds, transaction) {
  const ids = [...new Set(questionIds.filter((id) => id != null))]
  const byQuestion = new Map()
  if (!ids.length) return byQuestion
  const rows = await Response.findAll({
    where: { idQuestion: ids },
    order: [['idResponse', 'ASC']],
    raw: true,
    transaction
  })
  for (const row of rows) {
    if (!byQuestion.has(row.idQuestion)) byQuestion.set(row.idQuestion, [])
    byQuestion.get(row.idQuestion).push({ content: row.content, correction: Boolean(row.correction) })
  }
  return byQuestion
}

// Format du fichier d'export.
module.exports = {
  EXPORT_FORMAT: 'mymemomaster-export',
  EXPORT_VERSION: 1,
  loadResponsesByQuestion
}
