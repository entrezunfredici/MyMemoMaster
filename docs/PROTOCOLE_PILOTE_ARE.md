# Protocole de pilote — Révision guidée (ARE)

> Document de travail pour le ticket C-07.09 (pilote avec des étudiants volontaires, spec §12.2).
> À lire une fois en entier, puis à suivre dans l'ordre. Rien ici n'est à faire avant d'avoir trouvé au moins 3 volontaires.

## 1. Ce qu'on veut savoir

On ne cherche **pas** à prouver que la révision guidée fait mieux retenir (il faudrait des dizaines d'étudiants et plusieurs semaines). On cherche à répondre à 5 questions simples :

| # | Question | Comment on le saura |
|---|---|---|
| 1 | L'étudiant comprend-il ce que le parcours lui propose, sans aide ? | Observation + questionnaire (§6) |
| 2 | Va-t-il au bout de sa séance, ou la quitte-t-il ? À quel moment ? | Requêtes SQL (§7), requêtes 1, 2 et 4 |
| 3 | Les activités proposées lui semblent-elles utiles et bien dosées ? | Questionnaire + requête 3 (activités passées ou abandonnées) |
| 4 | Y a-t-il des bugs ou des blocages techniques ? | Grille d'observation (§5) |
| 5 | Les règles actuelles (seuils, validation de la séance) sont-elles perçues comme justes ? | Questionnaire, questions 9 et 10 |

**Un pilote réussi n'est pas un pilote où tout va bien** : c'est un pilote qui trouve les problèmes avant le vrai lancement.

## 2. Qui, combien, quand

- **3 à 8 volontaires** suffisent : à partir de 5, on revoit presque toujours les mêmes problèmes d'usage.
- **Profil** : étudiants qui ont vraiment quelque chose à réviser en ce moment (un partiel, un chapitre en cours). Un étudiant sans révision réelle à faire jouera la comédie.
- **Mélange conseillé** : 2 ou 3 personnes qui connaissent déjà l'appli et 2 ou 3 qui ne la connaissent pas. Ce sont les nouveaux qui montrent les vrais blocages.
- **Durée** : une séance observée de 30 à 40 minutes par personne, puis un retour 7 jours plus tard (optionnel, voir §8).
- **Pas de groupe** : une personne à la fois, pour que chacun ait un vrai avis et ne copie pas son voisin.

## 3. Où les trouver (pour quelqu'un qui n'aime pas communiquer)

Le plus efficace est d'**écrire à des personnes précises**, pas de faire une annonce générale. Quelques pistes, de la plus facile à la plus difficile :

1. **Vos proches directs** : camarades de promo, collègues, amis en études. Un message privé marche mieux qu'un message de groupe.
2. **Un groupe de promo ou un serveur Discord d'école** : un seul message court (modèle B), une seule fois, avec un créneau précis à proposer.
3. **Un enseignant bienveillant** : lui demander s'il peut relayer à 5 minutes de la fin d'un cours.
4. **Les inscrits actuels de l'appli** (page d'administration) : leur écrire directement, ils connaissent déjà le produit.

**Règles qui augmentent beaucoup les réponses :**
- Proposer **deux créneaux précis** (« mardi 18 h ou jeudi 12 h 30 ? ») plutôt que « quand tu veux ».
- Dire **combien de temps** ça prend (30 minutes) et **ce qu'on leur demande** (réviser comme d'habitude).
- Dire que **c'est l'appli qu'on teste, pas eux**.
- Relancer **une seule fois** après 3 jours, sans insister.
- Prévoir un petit remerciement si possible (un café, un lien vers un contenu utile, une mention dans les remerciements). Ce n'est pas obligatoire.

### Modèle A — message privé

> Salut [prénom] ! Je teste une nouvelle fonction de mon appli de révision (MyMemoMaster) : elle te guide pendant une séance (cartes, exercices) en fonction de ce que tu sais déjà. J'ai besoin de quelques personnes pour l'essayer 30 minutes sur de vraies révisions, et me dire ce qui est clair ou pas. C'est l'appli que je teste, pas toi 🙂 Tu serais dispo mardi 18 h ou jeudi 12 h 30 ?

### Modèle B — message de groupe

> Je cherche 5 volontaires pour tester 30 minutes une fonction de mon appli de révision (MyMemoMaster) : une séance guidée qui choisit quoi réviser. Il suffit d'avoir un chapitre à réviser. Écrivez-moi en privé avec un créneau qui vous arrange, je vous donne le lien et je reste avec vous (ou en visio). Merci d'avance !

### Modèle C — relance (une seule)

> Petit rappel pour mon test de 30 minutes, il me reste encore [2] places. Si tu es partant(e), dis-moi simplement un créneau, sinon pas de souci 🙂

## 4. Avant la séance (checklist, 15 minutes)

- [ ] L'appli de test est en ligne et à jour (la version avec la règle de validation du 2026-12-05).
- [ ] Un compte par volontaire, avec un **pseudonyme** (P1, P2, P3…) : noter dans un tableau **privé** (hors dépôt) qui est P1, P2… et son identifiant utilisateur.
- [ ] Chaque volontaire a **au moins un système de cartes** et si possible **un exercice** sur le chapitre qu'il révise (sinon le parcours n'aura rien d'utile à proposer : c'est un cas à tester, mais pas pour la première séance).
- [ ] Une **séance de révision planifiée aujourd'hui** dans son calendrier (c'est le point d'entrée du parcours).
- [ ] Un navigateur à jour, et un téléphone si l'on veut aussi tester le mobile.
- [ ] Enregistrement d'écran **seulement avec accord explicite** (sinon, juste des notes).
- [ ] Le questionnaire du §6 ouvert dans un onglet.

**Information à donner à chaque volontaire (à l'oral ou par écrit) :**
- Ce qui est collecté : ses réponses aux cartes, la durée, les étapes faites ou passées. **Pas son nom dans les résultats** : on parle de « P3 ».
- C'est volontaire, il peut arrêter à tout moment et demander l'effacement de son compte de test.
- Les données ne servent qu'à améliorer l'appli.

## 5. Pendant la séance (script de 30 minutes)

| Minutes | Ce qu'on fait | Ce que vous dites / faites |
|---|---|---|
| 0–3 | Accueil | Rappeler : « C'est l'appli qu'on teste, pas toi. Dis à voix haute ce que tu penses, même si c'est bête. » |
| 3–5 | Consigne unique | « Tu as une séance de révision prévue aujourd'hui. Lance-la comme tu le ferais chez toi. » **Ne rien expliquer d'autre.** |
| 5–30 | Séance libre | **Se taire et observer.** N'aider que si l'étudiant est bloqué plus d'une minute, et le noter comme un blocage. |
| 30–40 | Retour à chaud | Poser le questionnaire du §6, puis 2 questions ouvertes à l'oral. |

**Ce qu'il ne faut pas faire** : expliquer l'interface avant, suggérer une réponse, défendre l'appli quand l'étudiant la critique. Chaque critique est une information précieuse.

### Grille d'observation (à remplir pendant que l'étudiant joue)

Une feuille par volontaire. Cocher et noter l'heure approximative.

| À observer | Oui / Non | Remarque (mot de l'étudiant, heure) |
|---|---|---|
| Trouve seul le bouton pour lancer la séance | | |
| Comprend pourquoi l'appli lui propose cette première activité | | |
| Règle la durée sans hésitation | | |
| Comprend le bandeau en haut (Continuer / Passer / Pause / Terminer) | | |
| Utilise « Je ne sais pas » quand il ne connaît pas la réponse (ou hésite à valider vide) | | |
| Comprend la différence entre « Passer » et « Terminer » | | |
| Lit le bilan de fin | | |
| Comprend pourquoi sa séance est (ou n'est pas) validée dans le calendrier | | |
| Quitte la page en cours de route (onglet fermé, retour arrière, pause) | | |
| Message d'erreur, écran blanc, lenteur anormale | | |
| Moment d'ennui, d'agacement ou d'incompréhension visible | | |
| Moment où il sourit ou dit « ah oui, c'est pratique » | | |

**Les 3 cas à tester exprès chez au moins un volontaire chacun :**
1. Il **clique sur « Terminer » avant la fin** : le message doit dire ce qu'il restait à faire (règle du 2026-12-05).
2. Il **met en pause puis revient plus tard** (ou ferme l'onglet) : le parcours doit être retrouvé, pas recréé.
3. Il **laisse des cartes sans réponse** avec « Je ne sais pas » : la carte doit être comptée comme traitée et ratée.

## 6. Questionnaire (5 minutes, juste après la séance)

Échelle pour les questions 1 à 8 : **1 = pas du tout d'accord … 5 = tout à fait d'accord.**

| # | Affirmation | 1–5 |
|---|---|---|
| 1 | J'ai compris tout de suite ce que l'appli me proposait de faire. | |
| 2 | J'ai pu me débrouiller seul(e), sans aide. | |
| 3 | Les activités proposées (cartes, carte mentale, exercices) étaient dans un ordre logique. | |
| 4 | Le temps proposé pour chaque activité était adapté. | |
| 5 | Cette séance m'a semblé plus utile que de réviser « à ma façon ». | |
| 6 | Je n'ai pas eu l'impression de perdre du temps. | |
| 7 | J'ai eu confiance dans ce que l'appli me recommandait. | |
| 8 | Je referais une séance guidée pour mes prochaines révisions. | |

Questions ouvertes :

| # | Question | Réponse |
|---|---|---|
| 9 | Ta séance a été validée (ou non) dans ton calendrier. Est-ce que ça te paraît juste ? Pourquoi ? | |
| 10 | Y a-t-il un moment où tu as voulu faire autre chose que ce que l'appli proposait ? Quoi ? | |
| 11 | Qu'est-ce qui t'a le plus gêné(e) ? | |
| 12 | Qu'est-ce que tu as le plus aimé ? | |
| 13 | Si tu pouvais changer une seule chose, ce serait quoi ? | |

**Comment lire les scores** : moyenne ≥ 4 sur une question = point solide ; entre 3 et 4 = à surveiller ; < 3 = à corriger avant de généraliser. Avec 5 personnes, **ne pas faire de pourcentages** : raisonner en « 3 personnes sur 5 ».

## 7. Mesures automatiques (requêtes SQL)

Ces requêtes lisent des données **déjà enregistrées** par le moteur (aucun code à ajouter). À lancer en **lecture seule** sur la base, par exemple dans pgAdmin. Remplacer `(11, 12, 13)` par les identifiants utilisateur des volontaires, partout.

> **Limite à connaître** : une carte validée avec « Je ne sais pas » est enregistrée comme une réponse fausse, sans trace distincte. On ne peut donc pas compter les « je ne sais pas » à part. Si c'est important pour la suite, il faudra ajouter une colonne (à décider après le pilote).

### Requête 1 — Vue d'ensemble : combien de parcours, comment ils se terminent, combien valident le créneau

```sql
SELECT r.status,
       r."endReason",
       COUNT(*) AS parcours,
       SUM(CASE WHEN s."isDone" THEN 1 ELSE 0 END) AS creneaux_valides
FROM "AdaptiveRevisionRun" r
LEFT JOIN "RevisionSession" s ON s.id = r."revisionSessionId"
WHERE r."userId" IN (11, 12, 13)
GROUP BY r.status, r."endReason"
ORDER BY parcours DESC;
```

Lecture : `completed` + `user_finished` avec créneau validé = séance menée au bout. `completed` + créneau non validé = terminée trop tôt. `abandoned` = quittée. `paused` = encore en pause.

### Requête 2 — Détail de chaque parcours (une ligne par séance)

```sql
SELECT r.id AS parcours,
       r."userId" AS utilisateur,
       r.status,
       r."endReason",
       r."allocatedSeconds" / 60 AS minutes_prevues,
       r."activeElapsedSeconds" / 60 AS minutes_actives,
       (SELECT COUNT(*) FROM "AdaptiveRevisionStep" st
         WHERE st."runId" = r.id AND st.status = 'completed') AS etapes_terminees,
       (SELECT COUNT(DISTINCT a."idCard") FROM "LeitnerAttempt" a
         WHERE a."runId" = r.id) AS cartes_validees,
       (SELECT SUM(CASE WHEN a."isCorrect" THEN 1 ELSE 0 END) FROM "LeitnerAttempt" a
         WHERE a."runId" = r.id) AS reussites,
       CASE WHEN s."isDone" THEN 'oui' ELSE 'non' END AS creneau_valide
FROM "AdaptiveRevisionRun" r
LEFT JOIN "RevisionSession" s ON s.id = r."revisionSessionId"
WHERE r."userId" IN (11, 12, 13)
ORDER BY r."startedAt";
```

Lecture : comparer `minutes_prevues` et `minutes_actives` (le temps alloué est-il réaliste ?) et `cartes_validees` à ce qui était proposé.

### Requête 3 — Quelles activités sont suivies, passées, interrompues

```sql
SELECT st."activityType" AS activite,
       COUNT(*) AS proposees,
       SUM(CASE WHEN st.status = 'completed'   THEN 1 ELSE 0 END) AS terminees,
       SUM(CASE WHEN st.status = 'skipped'     THEN 1 ELSE 0 END) AS passees,
       SUM(CASE WHEN st.status = 'interrupted' THEN 1 ELSE 0 END) AS interrompues,
       SUM(CASE WHEN st.status = 'failed'      THEN 1 ELSE 0 END) AS invalidees,
       SUM(CASE WHEN st.status = 'offered'     THEN 1 ELSE 0 END) AS jamais_demarrees
FROM "AdaptiveRevisionStep" st
JOIN "AdaptiveRevisionRun" r ON r.id = st."runId"
WHERE r."userId" IN (11, 12, 13)
GROUP BY st."activityType"
ORDER BY proposees DESC;
```

Lecture : une activité très souvent **passée** n'est pas jugée utile ou arrive au mauvais moment. Un refus n'est pas forcément une erreur de l'algorithme (spec §14) : à croiser avec les réponses aux questions 3 et 10.

### Requête 4 — Où les parcours s'arrêtent (pauses et abandons)

```sql
SELECT r.status,
       st."activityType" AS activite_en_cours,
       st.status AS etat_de_l_activite,
       COUNT(*) AS parcours
FROM "AdaptiveRevisionRun" r
JOIN "AdaptiveRevisionStep" st ON st.id = r."currentStepId"
WHERE r."userId" IN (11, 12, 13)
  AND r.status IN ('paused', 'abandoned')
GROUP BY r.status, st."activityType", st.status
ORDER BY parcours DESC;
```

Lecture : c'est l'activité sur laquelle l'étudiant s'est arrêté. Si c'est toujours la même, c'est là qu'il y a de la friction.

### Requête 5 — Réponses aux cartes : taux de réussite par parcours

```sql
SELECT a."runId" AS parcours,
       COUNT(*) AS reponses,
       SUM(CASE WHEN a."isCorrect" THEN 1 ELSE 0 END) AS justes,
       SUM(CASE WHEN a."isReliable" THEN 0 ELSE 1 END) AS corrections_non_fiables
FROM "LeitnerAttempt" a
WHERE a."userId" IN (11, 12, 13)
GROUP BY a."runId"
ORDER BY a."runId";
```

Lecture : beaucoup de `corrections_non_fiables` = la correction IA était en mode dégradé, ces réponses ne comptent pas dans la décision du moteur.

### Requête 6 — Cartes revues dans plusieurs parcours (pour la rétention, voir §8)

```sql
SELECT a."idCard" AS carte,
       a."runId" AS parcours,
       a."attemptedAt" AS date_reponse,
       a."isCorrect" AS juste
FROM "LeitnerAttempt" a
WHERE a."userId" IN (11, 12, 13)
  AND a."idCard" IN (
        SELECT "idCard" FROM "LeitnerAttempt"
        WHERE "userId" IN (11, 12, 13)
        GROUP BY "idCard"
        HAVING COUNT(DISTINCT "runId") >= 2)
ORDER BY a."idCard", a."attemptedAt";
```

Lecture : à exporter dans un tableur. Pour chaque carte, comparer la réponse de la 1ʳᵉ séance et celle de la séance suivante (≥ 7 jours plus tard) : a-t-elle été retenue ?

## 8. Retour à J+7 (optionnel, mais précieux)

Une semaine après, demander à chaque volontaire de refaire **une séance guidée** sur le même chapitre, sans l'observer cette fois. Puis :
1. Relancer les requêtes 1, 2 et 6.
2. Lui poser **deux questions** : « Tu as retrouvé facilement ce que tu avais révisé ? » et « Tu as eu envie de revenir ? »
3. Noter si la **séance a été lancée spontanément** : c'est le meilleur indicateur d'utilité réelle.

⚠️ Avec si peu de monde, **aucun chiffre de rétention n'est une preuve**. La spec (§12.2) l'interdit explicitement : on parle d'« observations », pas de « gains ».

## 9. Comment décider ensuite

À remplir après tous les passages.

| Constat | Décision possible |
|---|---|
| ≥ 3 personnes sur 5 ne comprennent pas le bandeau ou le bouton de lancement | Retravailler l'interface avant tout autre changement |
| Une activité est passée dans la plupart des parcours | Revoir **quand** elle est proposée, avant de toucher aux seuils |
| La plupart des parcours s'arrêtent au même endroit | Corriger cette étape en priorité |
| Les séances « terminées trop tôt » sont fréquentes (requête 1) | Revoir la durée proposée, pas la règle de validation |
| Plusieurs personnes jugent la validation injuste (question 9) | Rouvrir la règle du 2026-12-05 (DECISIONS.md) |
| Les corrections non fiables sont nombreuses (requête 5) | Problème de correction IA, à traiter à part |
| Les temps prévus sont très éloignés des temps réels (requête 2) | Ajuster `defaultSecondsPerCard` / `defaultExerciseSeconds` (spec §5) |

**Ne changer aucun seuil du §5 avec moins de 10 parcours** : c'est trop peu pour distinguer un défaut du moteur d'une habitude individuelle. Consigner les observations et décider avec plus de données.

## 10. À livrer à la fin du pilote

- Les 6 résultats de requêtes exportés (CSV), avec identifiants **pseudonymisés**.
- Les grilles d'observation et les questionnaires, regroupés dans un seul tableau.
- Une page de synthèse : ce qui est clair, ce qui bloque, 3 changements proposés, par ordre de priorité.
- Mise à jour de `.agents/CHANGELOG_AGENT.md` et du journal Odoo de la tâche C-07.09 (id 1484).
- Suppression des comptes de test si les volontaires l'ont demandé.
