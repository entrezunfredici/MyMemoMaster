# My Memo Master — Moteur de révision adaptative

> **Adaptive Revision Engine (ARE)** — Spécification fonctionnelle, pédagogique et technique

| Métadonnée | Valeur |
|---|---|
| Projet | My Memo Master |
| Version du document | 0.1 |
| Date | 2 décembre 2026 |
| Statut | Proposition à valider |
| Public | Étudiants, équipe produit et équipe technique |
| Branche cible proposée | `feature/adaptive-revision`, issue de `dev` |
| Priorité proposée | Haute — parcours étudiant |

## Sommaire

1. [Contexte et objectifs](#1-contexte-et-objectifs)
2. [Fondements scientifiques](#2-fondements-scientifiques)
3. [Analyse de l'existant](#3-analyse-de-lexistant)
4. [Modèle pédagogique et indicateurs](#4-modèle-pédagogique-et-indicateurs)
5. [Configuration initiale](#5-configuration-initiale)
6. [Algorithme de décision](#6-algorithme-de-décision)
7. [Gestion du temps et des échéances](#7-gestion-du-temps-et-des-échéances)
8. [Parcours utilisateurs et exemples](#8-parcours-utilisateurs-et-exemples)
9. [Architecture technique](#9-architecture-technique)
10. [Données et API](#10-données-et-api)
11. [Tests et critères d'acceptation](#11-tests-et-critères-dacceptation)
12. [Évaluation pédagogique et KPI](#12-évaluation-pédagogique-et-kpi)
13. [Roadmap et backlog](#13-roadmap-et-backlog)
14. [Risques et décisions ouvertes](#14-risques-et-décisions-ouvertes)
15. [Bibliographie et références projet](#15-bibliographie-et-références-projet)

---

## 1. Contexte et objectifs

My Memo Master réunit des cartes mentales, des systèmes de Leitner, des séries d'exercices, un emploi du temps, une to-do list et des indicateurs de progression. Un parcours guidé de création permet déjà de préparer et de relier les ressources pédagogiques. Le projet initial de juin 2025 prévoit notamment que les couleurs secondaires des cartes mentales traduisent la maîtrise des notions, en fonction de la progression dans les boîtes de Leitner.

La nouvelle fonctionnalité vise à guider non plus la création des contenus, mais leur **utilisation pendant une séance de révision**. L'étudiant n'a plus à déterminer seul quel outil utiliser et dans quel ordre.

### 1.1. Proposition de valeur

> My Memo Master adapte vos séances de révision à vos connaissances, à vos difficultés, à vos objectifs et au temps dont vous disposez.

Le moteur doit exploiter les fonctionnalités existantes, sans dupliquer les outils ni ajouter une dépendance à un modèle génératif. Il s'agit d'une orchestration pédagogique déterministe, explicable, testable et progressivement personnalisable.

### 1.2. Objectifs

- Favoriser le rappel actif et la mémorisation à long terme.
- Orienter l'étudiant vers la carte mentale quand une phase d'acquisition ou de remédiation est utile.
- Proposer des exercices lorsque l'application des connaissances constitue un objectif pertinent.
- Adapter les étapes aux résultats observés durant la séance, et pas seulement aux KPI initiaux.
- Respecter le créneau disponible et les échéances des flashcards.
- Réduire les décisions à prendre par l'étudiant, sans lui retirer son autonomie.
- Mesurer la progression pédagogique sans confondre assiduité, mémorisation et compréhension.

### 1.3. Périmètre

| Inclus dans le premier lot | Hors périmètre initial |
|---|---|
| Démarrage depuis calendrier et to-do | Génération automatique de contenus |
| Carte mentale, Leitner et exercices existants | Entraînement d'un modèle de machine learning |
| Adaptation après chaque activité | Refonte des intervalles Leitner |
| Durée, disponibilité et permissions | Nouveau moteur de visualisation des lacunes |
| Bilan, pause, abandon et reprise | Optimisation multi-chapitres automatique |

Le moteur doit rester facultatif. Les outils de révision demeurent accessibles directement. Les fonctionnalités étudiantes de base sont proposées dans l'offre gratuite, sous réserve de validation produit.

## 2. Fondements scientifiques

Les études ci-dessous justifient des principes de conception ; elles ne valident pas les seuils numériques ni l'algorithme complet de My Memo Master. Les résultats obtenus dans des contextes expérimentaux ne se généralisent pas automatiquement à toutes les disciplines ou à tous les étudiants.

| Principe | Résultat général de la recherche | Traduction dans ARE |
|---|---|---|
| Rappel actif | Les tests de pratique sont généralement plus utiles que la relecture seule pour la rétention. [R1, R3] | Privilégier Leitner pour un chapitre déjà étudié. |
| Répétition espacée | L'espacement améliore la rétention ; l'intervalle approprié dépend notamment de l'horizon de rétention. [R2, R4] | Respecter les dates de rappel calculées par Leitner. |
| Cartes conceptuelles | La construction ou l'étude de cartes conceptuelles peut soutenir l'apprentissage. [R5] | Utiliser la carte mentale pour structurer et remédier, sans présumer que toute mind map a les mêmes effets. |
| Prétest et erreur | Une tentative infructueuse peut faciliter l'étude ultérieure si elle est suivie d'un retour approprié. [R6] | Ne pas imposer une relecture avant chaque rappel ; apporter une correction. |
| Réapprentissage successif | Combiner rappel jusqu'à réussite et nouvelles séances espacées peut soutenir la rétention. [R7] | Prévoir une nouvelle tentative et des rappels différés ; ne pas assimiler une réussite immédiate à une maîtrise durable. |
| Transfert | Les effets du rappel sur de nouvelles tâches varient selon les conditions et le type de transfert. [R8] | Mesurer séparément la restitution et l'application ; proposer des exercices appropriés. |
| Niveau d'expertise | Une aide utile pour un débutant peut devenir redondante à mesure que l'expertise augmente. [R9] | Réduire progressivement le guidage ; proposer des exemples corrigés si disponibles. |

### 2.1. Conséquences pédagogiques

La carte mentale n'est pas nécessairement la première étape d'une séance à maîtrise faible : un étudiant qui connaît déjà le chapitre peut bénéficier d'une tentative de rappel avant de revenir aux notions mal comprises. À l'inverse, une première découverte ou des difficultés persistantes peuvent justifier une phase d'étude préalable.

L'accès aux exercices ne doit pas être verrouillé par un score de maîtrise. Un exemple guidé, une application simple et un problème de transfert complexe n'ont pas la même fonction pédagogique. L'adaptation idéale tient compte de cette distinction ; en V1, si les exercices ne sont pas catégorisés, les proposer explicitement sans leur attribuer une difficulté fictive.

### 2.2. Rôle des trois outils

| Outil | Fonction principale | Limite |
|---|---|---|
| Carte mentale | Structuration et clarification des notions, remédiation | Sa consultation ne démontre pas à elle seule une acquisition. |
| Leitner | Rappel actif et rétention espacée | Une bonne restitution ne garantit pas la capacité d'application. |
| Exercices | Entraînement, feedback et application selon le contenu | Un questionnaire de définitions ne mesure pas nécessairement le transfert. |

## 3. Analyse de l'existant

Analyse ciblée des fichiers de la branche [`dev`](https://github.com/entrezunfredici/MyMemoMaster/tree/dev), effectuée dans le cadre des échanges de conception. Les liens ci-dessous suivent la branche et peuvent évoluer. Aucun test n'a été exécuté et aucun code du dépôt n'a été modifié.

### 3.1. Composants identifiés

| Fichier | Comportement observé | Conséquence pour ARE |
|---|---|---|
| [`guidedTour.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_front/src/stores/guidedTour.js) | Quatre étapes fixes ; état Pinia persisté en `sessionStorage` | Créer un store distinct ; conserver le parcours de création. |
| [`GuidedTourBannerComponent.vue`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_front/src/components/GuidedTourBannerComponent.vue) | Navigation et bilan du parcours de création | Réutiliser les principes ergonomiques. |
| [`RevisionSession.model.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_api/models/RevisionSession.model.js) | `idSystem`, `idTest`, `date`, `startTime`, `endTime`, `isDone`, `userId` | Séance planifiée comme point d'entrée ; les deux ressources sont facultatives. |
| [`RevisionSession.service.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_api/services/RevisionSession.service.js) | `validateMatchingSessions()` marque les séances correspondantes du jour comme faites | Empêcher une validation prématurée d'un parcours adaptatif. |
| [`LeitnerSystem.model.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_api/models/LeitnerSystem.model.js) | `idMindMap`, `subjectId`, boîtes associées | Retrouver la carte mentale à partir du système. |
| [`LeitnerCard.model.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_api/models/LeitnerCard.model.js) | `mindMapNodeId`, `next_review_at`, `last_review_at`, compteurs | Identifier les cartes dues et les notions liées. |
| [`LeitnerCard.service.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_api/services/LeitnerCard.service.js) | `getDueCards()`, promotion d'un niveau si succès (maximum 5), retour au niveau 1 si échec, prochain rappel selon l'intervalle de la boîte | Préserver ce moteur de répétition espacée. |
| [`Kpi.service.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_api/services/Kpi.service.js) | Maîtrise = proportion de cartes dans les boîtes 4 et 5 | Réutiliser le KPI, en calculant aussi au niveau du système concerné. |
| [`FlashcardsSessionPage.vue`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_front/src/pages/FlashcardsSessionPage.vue) | Score moyen, erreurs et nombre de cartes traitées côté front ; liste des cartes dues chargée au lancement | Produire un résultat d'activité structuré ; ajouter un mode limité en durée. |
| [`LeitnerReviewSession.model.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_api/models/LeitnerReviewSession.model.js) | Historique : utilisateur, système, cartes révisées, durée, `completed`, date | Ajouter un suivi des résultats de séance si nécessaire ; ne pas confondre complétion et réussite. |
| [`LeitnerReviewSession.service.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_api/services/LeitnerReviewSession.service.js) | Enregistrement et validation automatique des séances planifiées si `completed` | Intégrer le contexte adaptatif dans la finalisation. |
| [`cardActions.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_front/src/stores/mindmapBuilderActions/cardActions.js) | Synchronisation des niveaux et couleurs secondaires via les cartes liées | Actualiser les couleurs au retour dans la mind map ; pas de nouvelle interface de ciblage. |
| [`Test.model.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_api/models/Test.model.js) | `subjectId` ; série d'exercices | Utiliser `RevisionSession.idTest` pour le lien explicite ; ne pas déduire une correspondance de chapitre de la seule matière. |
| [`TodoWidget.vue`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_front/src/components/TodoWidget.vue) | Présentation des tâches et séances | Ajouter l'action de démarrage. |
| [`CalendarPage.vue`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_front/src/pages/CalendarPage.vue) | Vue calendrier | Ajouter le même point d'entrée dans le détail d'une séance. |
| [`router/routes.js`](https://github.com/entrezunfredici/MyMemoMaster/blob/dev/my_memo_master_front/src/router/routes.js) | Routes `mindmaps`, `flashcardssession`, `exercise-detail`, `calendar`, `todo` | Réutiliser les routes ; prévoir l'ouverture directe d'une mind map (route ou paramètre à développer). |

### 3.2. Point important : couleurs secondaires

**La couleur secondaire existante reste l'indicateur visuel des notions à revoir.** Le moteur ne doit pas inventer un second code couleur, un nouvel algorithme de mise en évidence, ni une nouvelle carte mentale. La V1 doit seulement ouvrir la bonne ressource, après rafraîchissement des données Leitner. Vérifier également l'agrégation des couleurs lorsque plusieurs cartes concernent un même nœud, et l'accessibilité des indications (texte ou équivalent non exclusivement coloré).

### 3.3. Point important : associations

```mermaid
flowchart LR
    R[RevisionSession] -->|idSystem facultatif| L[LeitnerSystem]
    L -->|idMindMap facultatif| M[MindMap]
    L --> B[LeitnerBox]
    B --> C[LeitnerCard]
    C -. mindMapNodeId .-> M
    R -->|idTest facultatif| T[Test]
    T --> TR[TestResult]
```

Les liens représentent le chemin fonctionnel de résolution des ressources ; ils ne constituent pas une reproduction exhaustive du schéma SQL. Le lien `idMindMap` est un champ existant, sans présumer d'une contrainte FK dans le modèle actuel. En l'absence de `idTest`, ne pas sélectionner automatiquement une série uniquement parce qu'elle partage le même `subjectId`. Proposer un choix explicite ou introduire ultérieurement une relation de chapitre.

## 4. Modèle pédagogique et indicateurs

### 4.1. Indicateur de mémorisation (M)

Conserver l'indicateur existant pour préserver la cohérence avec les KPI :

```text
N = nombre total de cartes accessibles du système
M = 100 × (cartes dans les boîtes 4 et 5) / N
```

Si `N = 0`, `M = null` dans le moteur (absence de mesure, même si le KPI existant renvoie 0). Conserver également la répartition des cinq boîtes, le nombre de cartes déjà révisées et la couverture : `100 × cartes avec review_count > 0 / N`. Une valeur de M basse pour un système nouvellement créé ne prouve pas une difficulté pédagogique.

### 4.2. Résultats de rappel actif (R)

Pour décider pendant la séance, utiliser un taux binaire distinct du score moyen de correction IA :

```text
R = 100 × premières réponses correctes fiables / premières réponses fiables
```

Une première réponse signifie ici la première tentative de cette carte dans le parcours en cours. Les tentatives suivantes peuvent servir à la consolidation, mais ne doivent pas gonfler R. Pour la V1, une correction explicitement dégradée est exclue du taux décisionnel tant que sa fiabilité n'a pas été qualifiée. Une absence de données fiables donne `R = null`. Les échecs de correction technique ne doivent pas être interprétés comme des erreurs de l'étudiant.

### 4.3. Application (A)

Pour la série explicitement liée, récupérer les dernières tentatives valides et les scores normalisés. Exemple d'estimation simple : moyenne des trois dernières tentatives, sans prétendre en déduire une compétence globale.

```text
A = moyenne(100 × score / total) des 3 dernières tentatives valides
```

`A = null` si aucun résultat n'existe. En V1, nommer cet indicateur « réussite aux exercices » tant que la nature des questions n'est pas caractérisée. Une série de restitution ne mesure pas automatiquement le transfert. Ne pas agréger M et A dans un score unique.

### 4.4. Autres signaux

| Signal | Rôle |
|---|---|
| Cartes dues, nouvelles, déjà tentées | Choisir le rappel et le volume de travail |
| Dernière révision et échéances | Préserver l'espacement |
| Erreurs fiables sur une même carte ou notion | Détecter un blocage local malgré un bon score global |
| Échecs de sessions précédentes | Détecter une difficulté persistante ; historique à enrichir |
| Chapitre nouveau, connu ou non renseigné | Distinguer acquisition et diagnostic |
| Temps actif restant | Filtrer les actions réellement réalisables |
| Examen explicitement lié | Moduler les priorités |
| Ressources, permissions et disponibilité | Filtrer les activités admissibles |

Une question facultative (« Avez-vous déjà étudié ce chapitre ? ») peut lever l'incertitude d'un système importé ou nouveau, sans être nécessaire à chaque lancement. En l'absence d'indication, privilégier un rappel diagnostique si possible.

## 5. Configuration initiale

Les valeurs ci-dessous sont **des hypothèses de départ configurables**, non des seuils établis scientifiquement. Les plages numériques ne modifient pas les couleurs ni les niveaux existants des boîtes de Leitner.

| Paramètre | Valeur proposée | Signification |
|---|---:|---|
| `lowMastery` | 40 % | M faible si M < 40 |
| `goodMastery` | 70 % | M satisfaisante à partir de 70 |
| `highMastery` | 85 % | M élevée à partir de 85 |
| `lowRecall` | 50 % | R très faible |
| `remediationRecall` | 70 % | R sous ce niveau : remédiation à envisager |
| `strongRecall` | 85 % | R élevé ; exercice autonome potentiellement pertinent |
| `minReliableAnswers` | 5 | Échantillon minimal pour interpréter R (non garantie statistique) |
| `repeatedFailures` | 2 | Erreurs fiables répétées sur une carte ou notion, si historique disponible |
| `maxRemediationCycles` | 1 | Un seul cycle de remédiation automatique par séance |
| `maxExerciseSteps` | 1 | Une série ou un sous-ensemble compatible avec le temps |
| `minRecallSeconds` | 60 | Budget minimum d'un bloc de rappel, à ajuster aux cartes |
| `mapBudgetSeconds` | 180–300 | Consultation initiale ou remédiation indicative |
| `summaryReserveSeconds` | 30 | Réserve indicative pour le bilan |
| `urgentExamDays` | 7 | Modifier la priorité des exercices proches de l'examen |

Classification M : inconnue si les données sont insuffisantes ; faible [0, 40[ ; partielle [40, 70[ ; satisfaisante [70, 85[ ; élevée [85, 100]. Si un système n'a que quelques cartes, l'indicateur décrit ce petit système, pas l'intégralité du cours. Les seuils de R ne sont pas appliqués si le nombre de premières réponses fiables est inférieur à 5 ; un blocage local confirmé peut néanmoins déclencher une proposition de remédiation.

## 6. Algorithme de décision

### 6.1. Principes et invariants

Le moteur choisit **la prochaine action admissible**, pas un parcours immuable. Il recharge les informations après chaque activité, traite les événements de la séance et réévalue le temps restant.

1. Vérifier l'accès aux ressources et la durée restante.
2. Identifier l'objectif : découverte, révision régulière, application ou préparation d'une échéance.
3. Choisir la prochaine étape selon les règles de priorité ci-dessous.
4. Exécuter l'activité dans les composants existants.
5. Enregistrer un résultat, rafraîchir les indicateurs, puis recalculer la suite.
6. Clôturer ou mettre en pause lorsque la séance n'a plus d'activité utile ou réalisable.

Invariants : pas de boucle non bornée ; pas de modification des boîtes par une simple consultation ; pas de révision anticipée officielle forcée ; une action terminée, refusée ou indisponible ne doit pas être reproposée indéfiniment ; aucune étape ne doit empêcher l'accès libre aux outils.

### 6.2. Choix de la première activité

| Contexte | Première activité proposée |
|---|---|
| Chapitre explicitement nouveau, carte mentale disponible | Carte mentale puis rappel si des cartes sont dues |
| Chapitre connu ou inconnu, cartes dues | Rappel actif, éventuellement diagnostique |
| Difficultés persistantes documentées, carte mentale disponible | Carte mentale avant rappel |
| Aucune carte due, exercice pertinent et réalisable | Exercices |
| Aucune carte due, faiblesse identifiée, carte mentale non encore consultée | Consultation ciblée via couleurs existantes |
| Aucun besoin identifiable | Bilan « aucune activité prioritaire » |
| Ressources absentes ou accès perdu | Informer, proposer une activité alternative ou clôturer |

### 6.3. Transitions après Leitner

| Signal | Décision |
|---|---|
| R < 50 %, échantillon suffisant | Priorité à la remédiation si carte mentale disponible. |
| 50 % ≤ R < 70 %, échantillon suffisant | Proposer la remédiation, sauf contrainte de temps ou refus. |
| 70 % ≤ R < 85 % | Poursuivre les cartes dues si budget restant, puis exercice adapté ou bilan. |
| R ≥ 85 % | Exercice pertinent si prérequis, temps et ressource le permettent ; sinon bilan. |
| Échec répété sur une même notion | Remédiation possible quel que soit R. |
| R inconnu ou échantillon insuffisant | Ne pas inférer un niveau élevé ou faible ; utiliser les signaux antérieurs et le contexte. |

La remédiation peut être déclenchée à la fin d'un bloc Leitner, pas nécessairement après la dernière carte du système. Pour V1, les transitions peuvent se faire à la fin de la session native, à condition de prévoir une limite de cartes ou une sortie partielle qui ne perde pas le travail effectué.

### 6.4. Après la carte mentale

- En acquisition, lancer le rappel actif lorsque des cartes sont dues ou nouvelles.
- En remédiation, actualiser la vue et laisser l'étudiant repérer les notions fragiles grâce aux couleurs secondaires.
- Proposer une nouvelle tentative sur les erreurs si le temps le permet : cartes désormais dues via le moteur officiel, sinon entraînement séparé qui ne modifie ni les boîtes ni `next_review_at`.
- Si aucun mode de rappel ciblé n'est implémenté, terminer sur la recommandation de reprendre les cartes à leur prochaine échéance. Ne pas simuler une fonctionnalité inexistante.
- Ne pas considérer le clic « J'ai terminé de consulter » comme une preuve de mémorisation.

### 6.5. Après les exercices

Toujours proposer la correction. Selon les résultats, un retour vers la carte mentale peut être utile si la difficulté concerne les notions du chapitre. Si la difficulté est procédurale, privilégier un exemple corrigé ou un entraînement ultérieur. Sans données permettant de distinguer la nature de l'erreur, ne pas prétendre avoir diagnostiqué une cause précise.

### 6.6. Diagramme de transitions

```mermaid
flowchart TD
    START[Commencer la révision] --> D[Diagnostic et budget]
    D --> Q{Nouveau chapitre ou blocage persistant ?}
    Q -->|Oui et carte disponible| MAP[Carte mentale]
    Q -->|Non| DUE{Cartes dues et temps suffisant ?}
    MAP --> DUE
    DUE -->|Oui| L[Bloc Leitner]
    DUE -->|Non| E{Exercice pertinent et réalisable ?}
    L --> A[Actualiser les résultats]
    A --> F{Remédiation nécessaire et autorisée ?}
    F -->|Oui| REM[Carte mentale - couleurs actualisées]
    REM --> RC{Rappel ciblé possible ?}
    RC -->|Oui| P[Rappel ciblé]
    RC -->|Non| E
    P --> E
    F -->|Non| E
    E -->|Oui| EX[Exercices et correction]
    E -->|Non| END[Bilan et prochaines échéances]
    EX --> X{Remédiation utile et quota disponible ?}
    X -->|Oui| RM[Carte mentale facultative]
    X -->|Non| END
    RM --> END
```

Schéma de lecture simplifié : les sorties par pause, manque de temps, refus, erreur technique et absence de ressources sont gérées transversalement. La décision réelle s'appuie sur le pseudocode ci-dessous. Le cycle de remédiation est partagé entre Leitner et exercices.

### 6.7. Pseudocode de référence

Le contexte est produit à partir de données validées par le back-end. Les états `history` ne sont pas des champs existants du projet : ils font partie du modèle proposé.

```text
function nextActivity(context, history, config):
    if history.paused or history.abandoned:
        return STOP

    if context.remainingSeconds <= config.summaryReserveSeconds:
        return SUMMARY(reason = TIME_LIMIT)

    candidates = accessibleResources(context)
    if candidates.isEmpty():
        return SUMMARY(reason = NO_RESOURCE)

    # R vaut null si données insuffisantes ou correction non fiable.
    R = reliableFirstAttemptRate(history, config.minReliableAnswers)
    persistentBlock = hasConfirmedRepeatedFailures(context, history)
    weakRecall = R != null and R < config.remediationRecall
    needRemediation = weakRecall or persistentBlock or history.exerciseConceptGap

    # Acquisition ou remédiation anticipée, au maximum une fois.
    if not history.hasStartedActivity:
        if candidates.hasMindMap and fits(MINDMAP, context):
            if context.chapterIsNew:
                return MINDMAP(reason = INITIAL_LEARNING)
            if persistentBlock and history.remediationCount < config.maxRemediationCycles:
                return REMEDIATION(reason = PERSISTENT_DIFFICULTY)

    # Remédiation après un résultat : ne pas reproposer en boucle.
    if history.hasNewPracticeResult and needRemediation:
        if candidates.hasMindMap and fits(REMEDIATION, context):
            if history.remediationCount < config.maxRemediationCycles:
                if not history.declinedRemediation:
                    return REMEDIATION(reason = PRACTICE_DIFFICULTIES)

    # Après la remédiation, une seule nouvelle tentative ciblée si admissible.
    if history.remediationDone and not history.targetedRecallResolved:
        if context.hasFailedCards and fits(TARGETED_RECALL, context):
            if context.failedCardsDueNow or context.practiceOnlyModeAvailable:
                return TARGETED_RECALL

    # Rappel officiel : ne sélectionner que des cartes dues et non traitées
    # dans le bloc normal du parcours. Le volume est borné par le temps.
    if candidates.hasLeitner and not history.declinedLeitner:
        cards = selectDueUnattemptedCards(context, history)
        if cards.notEmpty() and fits(LEITNER, context):
            return LEITNER(cards = limitByTime(cards, context))

    # Exercices : pas de verrou global sur M ; choisir un type adapté.
    if candidates.hasExercise and history.exerciseCount < config.maxExerciseSteps:
        if not history.declinedExercise and fits(EXERCISE_WITH_CORRECTION, context):
            if exerciseIsUseful(context, history):
                if not weakRecall or context.exerciseIsGuided or context.examIsUrgent:
                    return EXERCISE(reason = APPLICATION_OR_EXAM)

    # Alternative simple si aucun rappel ni exercice utile n'est possible.
    if candidates.hasMindMap and context.hasKnownWeakness:
        if not history.mapVisited and not history.declinedMindMap:
            if fits(MINDMAP, context):
                return MINDMAP(reason = WEAKNESS_WITHOUT_DUE_CARDS)

    return SUMMARY(reason = NO_FURTHER_USEFUL_ACTIVITY)
```

Contrats à implémenter : `fits()` inclut le budget restant, le temps de correction et la réserve de bilan ; `exerciseIsUseful()` tient compte de l'historique, du type d'exercice et de l'échéance ; `selectDueUnattemptedCards()` retourne un ensemble fini ; `hasNewPracticeResult` est consommé après traitement ; les activités proposées puis refusées ou échouées sont enregistrées afin d'éviter les boucles. Un bloc sans carte effectivement traitée ne doit pas être relancé automatiquement avec les mêmes cartes. Les règles utilisent les valeurs non arrondies ; l'affichage seul peut être arrondi.

La fin d'une étape de remédiation incrémente le compteur (ou consomme son quota en cas de refus), et la tentative ciblée passe à l'état résolu après réalisation, refus ou indisponibilité. Un blocage observé avant le rappel peut consommer le quota de remédiation : une deuxième consultation automatique n'est alors pas imposée.

## 7. Gestion du temps et des échéances

### 7.1. Budget de séance

La durée planifiée est dérivée de `startTime` et `endTime` de la `RevisionSession` ; en cas de lancement hors créneau, l'étudiant peut choisir une durée. Le budget correspond au temps de travail disponible pour ce lancement, pas obligatoirement à l'heure de fin du calendrier. Le mode pause suspend le compteur de temps actif.

```text
remainingSeconds = max(0, allocatedSeconds - activeElapsedSeconds)
usableSeconds = max(0, remainingSeconds - summaryReserveSeconds)
```

Le temps d'une carte ou d'une série doit être estimé à partir de mesures réelles lorsqu'elles seront disponibles (type de question, durée récente) ; à défaut utiliser une estimation configurable et prudente. Le nombre de cartes doit être plafonné par le budget restant. Ne pas tronquer un exercice évalué ou assigné sans autorisation : si la série ne peut pas être achevée, la proposer ultérieurement.

À l'expiration du budget, laisser finir la réponse en cours si l'étudiant le souhaite, proposer de clôturer ou d'étendre le créneau, et conserver les résultats déjà enregistrés. Une séance de 10 minutes ne doit pas obligatoirement durer 30 minutes.

### 7.2. Priorité des cartes

Pour le premier lot, conserver la sélection officielle de cartes dues. En évolution, ordonner les cartes dues en tenant compte du retard, du niveau de boîte et des difficultés ; réserver également une part de la séance aux cartes nouvelles afin de ne pas repousser leur découverte indéfiniment. Le tri doit être stable et déterministe en cas d'égalité, et ne jamais exclure durablement des cartes dues. Une carte nouvelle peut avoir `next_review_at = null` ; ne pas la confondre avec une carte en retard.

### 7.3. Échéance d'examen

| Horizon | Priorité indicative |
|---|---|
| Plus de 30 jours | Acquisition et rétention durable |
| 15–30 jours | Rappel espacé et application progressive |
| 8–14 jours | Consolidation et exercices |
| 2–7 jours | Lacunes et entraînement proche de l'évaluation |
| 0–1 jour | Activités ciblées réalisables, sans abandonner toutes les cartes dues |
| Pas d'échéance liée | Révision régulière |

Ne pas déduire une date d'examen uniquement à partir d'une matière. L'échéance doit être explicitement liée ou choisie. Ces fenêtres sont des choix produit à tester, pas des prescriptions scientifiques. Le moteur d'orchestration ne modifie pas les intervalles Leitner dans cette version.

## 8. Parcours utilisateurs et exemples

### 8.1. Interface

Depuis le calendrier ou la to-do : bouton **Commencer ma révision** (ou **Reprendre ma révision** si un parcours est en cours). Afficher le chapitre, la durée et une courte raison de la recommandation. Dans chaque outil, afficher un bandeau de progression avec l'activité actuelle, le temps restant et les actions « Continuer », « Passer », « Pause » et « Terminer ». Le nombre total d'étapes peut évoluer ; éviter un faux pourcentage de progression figé.

Exemples de messages :

- « Vous découvrez ce chapitre : commencez par consulter votre carte mentale. »
- « Vous avez des cartes à revoir aujourd'hui : entraînez votre mémoire. »
- « Certaines réponses sont à retravailler : revenez sur les notions signalées par votre carte mentale. »
- « Vos connaissances sont suffisamment consolidées pour tenter ces exercices. »
- « Votre créneau est terminé. Votre travail a été enregistré. »

### 8.2. Scénarios fictifs

| Cas | Contexte | Parcours attendu |
|---|---|---|
| Découverte | 30 min, aucune carte étudiée, chapitre nouveau | Mind map → Leitner → bilan ; exercice simple facultatif |
| Difficultés | M = 25 %, R = 40 % sur 10 cartes, 20 min | Leitner → mind map → rappel ciblé si admissible → bilan |
| Blocage connu | M = 30 %, erreurs répétées documentées | Mind map → Leitner → bilan ou exercice adapté |
| Consolidation | M = 60 %, R = 80 % sur 10 cartes | Leitner → exercice simple utile si disponible → bilan |
| Application | M = 90 %, exercice lié non réussi, aucune carte due | Exercices → correction → bilan |
| Lacune locale | M = 90 %, R = 90 %, plusieurs erreurs fiables sur une même notion | Remédiation ciblée via la mind map malgré le bon score global |
| Échéance proche | Examen dans 2 jours, 30 min, exercice pertinent | Rappel prioritaire borné → exercices et correction |
| Créneau court | 5 min, 50 cartes dues | Petit lot Leitner → bilan ; les cartes restantes gardent leurs échéances |
| Aucune carte mentale | R faible, uniquement Leitner disponible | Feedback des flashcards → recommandation de reprise ultérieure |
| Données insuffisantes | 2 réponses correctes sur 2 | Pas de conclusion de maîtrise à 100 % ; tenir compte des autres signaux |
| Aucun travail requis | Pas de cartes dues, exercice déjà maîtrisé, aucune faiblesse | Bilan « aucune activité prioritaire » |

### 8.3. Bilan final

Afficher les activités réellement effectuées, la durée, le nombre de cartes traitées, la réussite fiable (ou « données insuffisantes »), la progression dans les boîtes et les résultats des exercices. Indiquer les cartes restant à revoir et les prochaines échéances. Proposer le retour à l'emploi du temps, la planification d'une autre séance ou la reprise ultérieure.

Ne jamais assimiler une séance complète à la maîtrise complète du chapitre. Une séance peut être terminée avec un résultat faible : le travail réalisé est valorisé, les difficultés restent visibles.

## 9. Architecture technique

### 9.1. Décision d'architecture

Conserver l'architecture Vue / Pinia, Express / Sequelize et PostgreSQL. Introduire un module métier dans l'API existante, plutôt qu'un microservice ou un LLM supplémentaire. Le serveur constitue la source de vérité pour le parcours, les autorisations, les transitions et la validation finale ; le front présente les activités et transmet les actions de l'étudiant.

```mermaid
flowchart TD
    C[Calendrier] --> UI[Orchestrateur Vue]
    T[To-do] --> UI
    K[KPI - évolution] --> UI
    UI <--> S[Store guidedRevision]
    S <-->|API REST| A[AdaptiveRevision.controller]
    A --> E[AdaptiveRevision.service]
    E --> P[Moteur pur de décision]
    E --> L[Services Leitner]
    E --> M[Services MindMap]
    E --> X[Services Test et TestResult]
    E --> R[RevisionSession.service]
    L --> DB[(PostgreSQL)]
    M --> DB
    X --> DB
    R --> DB
    E --> DB
```

Séparer trois responsabilités : résolution et validation du contexte, décision métier pure et persistance/orchestration. Cette séparation permet de tester l'algorithme sans base de données, sans réseau et sans dépendance au routeur Vue.

### 9.2. Arborescence proposée

Les fichiers ci-dessous sont des **propositions de création**, pas des fichiers déjà présents dans le dépôt. Adapter les conventions aux modèles et aux routes de la branche `dev` au moment de l'implémentation.

```text
my_memo_master_api/
├── controllers/
│   └── AdaptiveRevision.controller.js
├── services/
│   └── AdaptiveRevision.service.js
├── helpers/
│   └── adaptiveRevisionPolicy.js
├── validators/
│   └── AdaptiveRevision.validators.js
├── routes/
│   └── AdaptiveRevision.routes.js
├── models/
│   ├── AdaptiveRevisionRun.model.js
│   └── AdaptiveRevisionStep.model.js
├── migrations/
│   └── <timestamp>-create-adaptive-revision-tables.js
└── test/
    ├── services/AdaptiveRevision.service.test.js
    ├── helpers/adaptiveRevisionPolicy.test.js
    └── controllers/AdaptiveRevision.controller.test.js

my_memo_master_front/
├── src/
│   ├── stores/guidedRevision.js
│   ├── composables/useGuidedRevision.js
│   ├── components/
│   │   ├── GuidedRevisionBanner.vue
│   │   └── GuidedRevisionSummary.vue
│   └── pages/GuidedRevisionPage.vue
└── test/
    ├── stores/guidedRevision.store.test.js
    └── components/GuidedRevisionBanner.test.js
```

Fichiers existants à adapter : `TodoWidget.vue`, le détail d'événement du calendrier (point d'intégration exact à confirmer), `FlashcardsSessionPage.vue`, les vues de consultation de la carte mentale, `ExerciseDetailPage.vue`, `RevisionSession.service.js`, les services journalisant les tentatives et les routes Vue. L'intégration des retours de fin de session et d'exercice devra être vérifiée sur l'ensemble des chemins de navigation, y compris les sorties anticipées.

### 9.3. Machine à états

| État | Événements autorisés | État suivant |
|---|---|---|
| `DIAGNOSTIC` | contexte prêt, aucune ressource | activité proposée ou `SUMMARY` |
| `MINDMAP` | consultation terminée, passée | décision suivante |
| `LEITNER` | bloc fini, budget atteint, sortie volontaire | décision suivante |
| `REMEDIATION` | consultation terminée, passée | rappel ciblé, autre activité ou bilan |
| `TARGETED_RECALL` | terminé, indisponible, passé | décision suivante |
| `EXERCISE` | soumission validée, interruption | correction, pause ou bilan |
| `CORRECTION` | correction consultée, passée | remédiation éventuelle ou bilan |
| `SUMMARY` | confirmation de fin | `COMPLETED` ou résultat terminal approprié |
| `PAUSED` | reprise, abandon | dernière étape valide ou `ABANDONED` |
| `COMPLETED` / `ABANDONED` | lecture du bilan | état terminal |

Une erreur temporaire permet de réessayer ou de passer une activité. Une ressource supprimée ou un accès révoqué invalide l'activité concernée et force une nouvelle décision. La déconnexion ne doit pas laisser des informations d'un utilisateur accessibles au suivant.

## 10. Données et API

### 10.1. Modèle de données proposé

La séance planifiée (`RevisionSession`) et l'exécution effective du parcours doivent rester distinctes. Plusieurs tentatives d'exécution peuvent se rattacher à un même créneau, mais une seule exécution active ou en pause par utilisateur et créneau est recommandée.

**AdaptiveRevisionRun**

| Champ | Type indicatif | Rôle |
|---|---|---|
| `id` | UUID / INTEGER | Identifiant du parcours |
| `userId` | FK | Propriétaire |
| `revisionSessionId` | FK nullable | Créneau d'origine |
| `idSystem` / `idTest` / `idMindMap` | références nullables | Ressources sélectionnées |
| `status` | enum | `active`, `paused`, `completed`, `abandoned` |
| `currentStepId` | référence nullable | Étape en cours |
| `allocatedSeconds` / `activeElapsedSeconds` | INTEGER | Budget et temps actif |
| `startedAt` / `endedAt` | DATETIME | Chronologie |
| `policyVersion` | STRING | Version des règles appliquées |
| `initialMetrics` | JSONB | Indicateurs initiaux utiles |
| `endReason` | STRING nullable | Cause de clôture |
| `version` | INTEGER | Contrôle de concurrence |

**AdaptiveRevisionStep**

| Champ | Type indicatif | Rôle |
|---|---|---|
| `id` / `runId` | identifiants / FK | Appartenance au parcours |
| `sequence` | INTEGER | Ordre effectif |
| `activityType` | enum | Type d'activité |
| `resourceId` | référence selon type | Ressource utilisée |
| `reasonCode` | STRING | Justification explicable |
| `status` | enum | `offered`, `in_progress`, `completed`, `skipped`, `failed`, `interrupted` |
| `startedAt` / `endedAt` | DATETIME | Chronologie |
| `resultReference` | référence nullable | Session Leitner ou résultat d'exercice |
| `metrics` | JSONB | Agrégats pédagogiques minimaux |

Utiliser les conventions d'identifiants existantes après revue du schéma. Les relations polymorphes proposées nécessitent des vérifications explicites d'intégrité et d'autorisation, ou des FK séparées. Ne pas dupliquer les réponses textuelles ou les contenus pédagogiques si des références suffisent. La durée du parcours ne doit pas être additionnée aux durées déjà comptabilisées par les KPI d'activités, sous peine de double comptage.

### 10.2. Événements pédagogiques

Pour le rappel actif, le serveur doit pouvoir identifier les corrections fiables, la carte concernée et la première tentative de la séance. Le modèle actuel conserve des compteurs cumulés et non un historique complet de chaque tentative. Ajouter un journal minimal de tentatives ou un agrégat serveur corrélé au parcours. Les résultats d'exercices doivent référencer un résultat réellement enregistré, et non un score arbitraire envoyé par le navigateur.

Exemple de résultat d'étape (contrat proposé, données fictives) :

```json
{
  "activityType": "LEITNER",
  "status": "completed",
  "metrics": {
    "reviewedCards": 12,
    "reliableFirstAttempts": 10,
    "correctFirstAttempts": 6,
    "recallRate": 60,
    "excludedUnreliableAttempts": 2,
    "failedCardIds": [41, 52, 65, 81]
  }
}
```

Les identifiants de cartes ne sont utiles que pour les liens de remédiation/rappel ciblé et doivent rester protégés. La vue de carte mentale continue à afficher les couleurs secondaires existantes. En V1, si les erreurs historiques ne sont pas encore journalisées, désactiver la règle de blocage persistant plutôt que la déduire abusivement des compteurs cumulés.

### 10.3. Endpoints REST proposés

| Méthode | Route logique | Fonction |
|---|---|---|
| POST | `/api/adaptive-revisions` | Démarrer ou retrouver un parcours actif pour une séance |
| GET | `/api/adaptive-revisions/:runId` | Récupérer l'état et l'étape courante |
| POST | `/api/adaptive-revisions/:runId/steps/:stepId/events` | Signaler une action autorisée sur une étape et obtenir la suite |
| POST | `/api/adaptive-revisions/:runId/pause` | Mettre en pause |
| POST | `/api/adaptive-revisions/:runId/resume` | Reprendre et revalider le contexte |
| POST | `/api/adaptive-revisions/:runId/finish` | Clôturer selon les activités réellement effectuées |
| POST | `/api/adaptive-revisions/:runId/abandon` | Abandonner sans effacer les résultats enregistrés |
| GET | `/api/adaptive-revisions/:runId/summary` | Consulter le bilan |

Exemple de démarrage :

```json
{
  "revisionSessionId": 123,
  "allocatedSeconds": 1800,
  "chapterIsNew": false
}
```

Exemple de réponse du moteur :

```json
{
  "runId": "example-run-id",
  "version": 1,
  "status": "active",
  "remainingSeconds": 1800,
  "nextActivity": {
    "stepId": "example-step-id",
    "type": "LEITNER",
    "resourceId": 42,
    "estimatedSeconds": 600,
    "reasonCode": "DUE_CARDS",
    "parameters": { "maxCards": 15 }
  }
}
```

Les routes et les paramètres sont illustratifs. Le front doit convertir le type et l'identifiant en navigation Vue autorisée ; l'API n'a pas à fournir une URL arbitraire. Chaque endpoint vérifie l'authentification, la propriété du parcours et les droits sur les ressources. Utiliser une transaction, un contrôle de version et/ou des clés d'idempotence pour empêcher les doubles transitions causées par un double clic ou une requête répétée. En cas de conflit, renvoyer l'état actuel et demander au front de se resynchroniser.

### 10.4. Validation du créneau planifié

Actuellement, la validation d'une activité native peut marquer les séances planifiées correspondantes du jour comme effectuées. Dans un parcours adaptatif, cette règle ne suffit plus : une consultation de carte mentale ou un bloc Leitner n'est pas forcément la dernière étape.

- Pour une activité effectuée dans ARE, transmettre un contexte de parcours vérifié et différer la validation du créneau d'origine jusqu'à la clôture du parcours.
- Empêcher les validations automatiques générales de marquer prématurément un créneau ayant une exécution adaptative active ; vérifier les cas où plusieurs créneaux partagent un même système.
- Finaliser par identifiant de `RevisionSession`, et non uniquement par système ou par série.
- En mode libre, préserver le comportement historique, sauf règle de produit explicitement modifiée.
- Distinguer une séance clôturée avec travail réel, une séance partielle, un abandon sans activité et un bilan sans activité nécessaire. Le statut `isDone` ne doit pas être positionné par un simple démarrage. **Règle retenue par le produit (2026-12-05)** : le créneau n'est validé que si le parcours est réellement terminé, sans seuil fixe de cartes ni de durée : le moteur est arrivé au bilan, **chaque carte proposée a été validée** (une réponse, ou une validation sans réponse « je ne sais pas » : la carte compte comme traitée et ratée), **chaque exercice proposé est terminé** (réponses validées, résultat enregistré), et un travail réel a eu lieu. Passer un bloc entier n'équivaut pas à l'avoir fait ; une étape invalidée par le serveur (ressource supprimée, accès révoqué) n'est pas exigée ; la carte mentale n'est jamais exigée. Une clôture anticipée, une pause ou un abandon ne valident pas le créneau, et le bilan indique ce qui restait à faire.

## 11. Tests et critères d'acceptation

### 11.1. Tests unitaires — moteur pur

| ID | Entrée | Résultat attendu |
|---|---|---|
| ARE-UT-01 | Nouveau chapitre + carte mentale + budget | `MINDMAP` |
| ARE-UT-02 | Chapitre connu + cartes dues | `LEITNER` |
| ARE-UT-03 | M faible, mais aucune preuve de difficulté persistante, cartes dues | `LEITNER` et non relecture imposée |
| ARE-UT-04 | R = 49 %, 10 premières réponses fiables, mind map disponible | `REMEDIATION` |
| ARE-UT-05 | R = 69 %, puis R = 70 %, même contexte | Remédiation à 69 ; pas sur ce seul signal à 70 |
| ARE-UT-06 | 2 bonnes réponses sur 2 | R décisionnel inconnu ; aucune affirmation de maîtrise élevée |
| ARE-UT-07 | R élevé + blocage local confirmé | Remédiation si admissible |
| ARE-UT-08 | Quota de remédiation épuisé | Pas de nouvelle remédiation automatique |
| ARE-UT-09 | Remédiation finie + cartes échouées non dues + pas de mode entraînement | Pas de rappel anticipé officiel |
| ARE-UT-10 | Aucun Leitner + série liée pertinente | `EXERCISE` si réalisable |
| ARE-UT-11 | Aucune ressource autorisée | `SUMMARY` avec motif explicite |
| ARE-UT-12 | Temps restant inférieur ou égal à la réserve | `SUMMARY` |
| ARE-UT-13 | Exercice trop long pour le budget | Ne pas lancer automatiquement |
| ARE-UT-14 | Carte mentale refusée | Pas de boucle de proposition |
| ARE-UT-15 | Aucun résultat d'exercice | A inconnu, pas 0 % |
| ARE-UT-16 | Correction dégradée ou erreur réseau | Ne pas utiliser comme échec pédagogique fiable |
| ARE-UT-17 | Aucune carte due, aucune autre activité utile | Bilan sans travail requis |
| ARE-UT-18 | Même contexte et même historique | Décision identique |
| ARE-UT-19 | Nouvelle tentative correcte après échec dans le même parcours | Ne gonfle pas R calculé sur premières tentatives |
| ARE-UT-20 | M exactement 40, 70 et 85 % | Classification sans ambiguïté aux bornes |

### 11.2. Tests d'intégration API / BDD

Vérifier la résolution des liens, les permissions de lecture, l'isolement des utilisateurs, la suppression d'une ressource en cours de séance, la reprise après interruption, l'idempotence de la finalisation et les conflits de concurrence. Vérifier également que les corrections Leitner gardent leurs effets habituels sur les boîtes et les échéances, et que la consultation de carte mentale ne les modifie pas.

Tester la coexistence d'une séance libre et d'un parcours adaptatif, de plusieurs créneaux liés au même système et d'un créneau avec `idSystem` et `idTest` renseignés. Les KPI de durée ne doivent pas compter deux fois une activité.

### 11.3. Tests front / E2E

- Démarrer depuis le calendrier, puis depuis la to-do ; obtenir le même parcours pour le même contexte.
- Consulter la carte mentale liée, puis être dirigé vers le système de Leitner correct.
- Terminer un bloc avec un score faible et retrouver la carte mentale avec les couleurs secondaires actualisées.
- Terminer un bloc avec succès et accéder à la série pertinente si elle est associée.
- Passer une étape, recharger la page, reprendre, puis terminer sans perte de résultats.
- Vérifier les états sans cartes dues, sans carte mentale, sans exercices et sans réseau.
- Vérifier mobile, clavier, focus, annonces des transitions et lisibilité sans dépendance exclusive aux couleurs.

### 11.4. User story principale

**En tant qu'étudiant**, je veux démarrer un parcours de révision adaptatif depuis mon emploi du temps ou ma to-do list, afin que My Memo Master me propose les activités les plus pertinentes pour mes besoins et mon temps disponible.

Critères d'acceptation :

- [ ] Le bouton démarre un parcours lié au bon créneau et aux ressources autorisées.
- [ ] Le moteur sélectionne une activité utile selon les données disponibles.
- [ ] Les résultats d'une activité peuvent modifier la suivante.
- [ ] Les couleurs secondaires existantes indiquent les notions à retravailler.
- [ ] Les dates de rappel Leitner restent respectées.
- [ ] L'étudiant peut passer une étape, mettre en pause ou terminer.
- [ ] Les résultats déjà enregistrés restent disponibles en cas d'interruption.
- [ ] Le créneau n'est pas validé automatiquement avant la fin effective du parcours.
- [ ] Le bilan distingue l'effort accompli et la réussite pédagogique.
- [ ] Le mode libre reste accessible.

## 12. Évaluation pédagogique et KPI

### 12.1. Objectif mesurable

Optimiser la rétention et la capacité d'application par unité de temps investi, et non maximiser artificiellement le temps passé ou le nombre de clics dans l'application. La maîtrise réelle d'un cours ne peut pas être observée directement ; elle est estimée via des mesures imparfaites.

| KPI | Méthode indicative | Précaution |
|---|---|---|
| Rétention à J+7 / J+30 | Premier rappel différé réussi / rappels fiables évalués | Mesurer la couverture et le délai réel ; éviter la sélection des seules cartes faciles. |
| Réussite aux exercices | Score sur des exercices comparables ou nouveaux | Distinguer familiarité avec les questions et transfert. |
| Efficacité temporelle | Rétention ou progression rapportée au temps actif | Ne pas comparer des chapitres très différents sans contrôle. |
| Complétion | Parcours clôturés avec travail / parcours démarrés | Séparer les bilans sans activité requise. |
| Abandon / pause | Taux et étape concernée | Identifier une friction plutôt que juger l'étudiant. |
| Utilité perçue | Question facultative de satisfaction | Compléter, non remplacer, les résultats pédagogiques. |
| Pertinence des recommandations | Étapes suivies, refusées ou jugées utiles | Un refus n'est pas forcément une erreur de l'algorithme. |

### 12.2. Protocole d'évaluation proposé

1. Instrumenter les activités et vérifier la qualité des mesures avant de comparer les parcours.
2. Mener un pilote avec des étudiants volontaires : compréhension du parcours, autonomie, charge mentale, problèmes techniques.
3. Comparer mode libre et mode adaptatif, idéalement avec répartition aléatoire lorsque le volume et les conditions le permettent. Contrôler le niveau initial, le temps investi, la difficulté et la matière ; tenir compte des abandons et de la participation effective.
4. Évaluer les acquis à distance (J+7 et J+30 indicatifs), sans faire passer artificiellement des cartes avant leur échéance dans le moteur officiel. Les tests de mesure peuvent être séparés du planning Leitner.
5. Réviser les seuils à partir des données observées, avec une version de politique et un historique des changements.

Une comparaison brute entre des étudiants utilisant des parcours différents ne permet pas de démontrer un effet causal. Aucun gain chiffré n'est revendiqué à ce stade.

### 12.3. Personnalisation future

Lorsque suffisamment de données fiables seront disponibles, tester des politiques par type de contenu ou difficulté, puis une personnalisation selon l'historique individuel. Conserver une politique par défaut pour les nouveaux utilisateurs, des règles de sécurité pédagogique et une explication compréhensible. Un modèle statistique de recommandation n'est utile que s'il améliore réellement les résultats par rapport à la politique déterministe.

## 13. Roadmap et backlog

Les lots désignent les versions du **moteur ARE**, indépendamment de la numérotation des versions globales de My Memo Master. Priorités proposées, à arbitrer selon la capacité réelle de développement.

| Lot | Priorité | Contenu |
|---|---|---|
| ARE V1 — socle | Haute | Lancement, résolution des liens, moteur déterministe, transitions, budget simple, couleurs secondaires, bilan et validation correcte du créneau. |
| ARE V2 — remédiation approfondie | Haute | Historique fiable des erreurs par carte/notion, rappel ciblé sans perturbation des échéances, meilleure gestion des blocages. |
| ARE V3 — optimisation | Moyenne | Estimation des durées, priorisation liée aux échéances, catégorisation des exercices et gestion de plusieurs ressources. |
| ARE V4 — personnalisation | À étudier | Évaluation expérimentale, politiques adaptées à l'étudiant, optimisation de la rétention par temps investi. |

### Backlog opérationnel (proposition pour Odoo / GitHub)

| ID | Tâche | Lot | Dépendances |
|---|---|---|---|
| ARE-01 | Valider règles pédagogiques, états et seuils initiaux | V1 | — |
| ARE-02 | Définir les associations de ressources et droits | V1 | ARE-01 |
| ARE-03 | Implémenter le moteur de décision pur et tests unitaires | V1 | ARE-01 |
| ARE-04 | Créer modèle de parcours, étapes, migrations et service | V1 | ARE-02, ARE-03 |
| ARE-05 | Exposer API de démarrage, transition, pause, reprise et fin | V1 | ARE-04 |
| ARE-06 | Adapter la session Leitner : bilan fiable, blocs bornés | V1 | ARE-04 |
| ARE-07 | Ajouter accès direct à la carte mentale et rafraîchir ses couleurs | V1 | ARE-02 |
| ARE-08 | Intégrer la série d'exercices associée et sa correction | V1 | ARE-04 |
| ARE-09 | Créer store Pinia, bandeau et bilan | V1 | ARE-05 |
| ARE-10 | Ajouter points d'entrée calendrier et to-do | V1 | ARE-09 |
| ARE-11 | Sécuriser validation du créneau et éviter le double comptage KPI | V1 | ARE-04, ARE-06, ARE-08 |
| ARE-12 | Tests E2E, accessibilité et pilote | V1 | ARE-06 à ARE-11 |
| ARE-13 | Enrichir historique des erreurs et détecter blocages persistants | V2 | ARE-06, ARE-12 |
| ARE-14 | Ajouter rappel ciblé avec ou sans progression officielle selon échéance | V2 | ARE-13 |
| ARE-15 | Ajouter objectifs et difficulté des exercices, échéances liées | V3 | ARE-08, ARE-12 |
| ARE-16 | Évaluer les résultats différés et ajuster la politique | V3–V4 | ARE-12 |

La première livraison doit viser un parcours de bout en bout fiable, pas la totalité des règles avancées. Les capacités indisponibles (exercice guidé, rappel anticipé séparé, historique détaillé, etc.) doivent être explicitement désactivées. Aucun chiffrage ferme n'est proposé sans examen complet des points d'intégration et des tests existants.

## 14. Risques et décisions ouvertes

| Risque ou question | Réponse proposée |
|---|---|
| Confusion entre maîtrise inconnue et faible | Conserver les valeurs nulles et la couverture des observations. |
| Score global masquant une lacune locale | Introduire un historique fiable par notion ; ne pas réinventer les couleurs secondaires. |
| Consultations passives trop nombreuses | Limiter les cycles et privilégier le rappel. |
| Boucles ou dépassements de temps | Quotas d'étapes, budget, ensembles finis, mécanismes de sortie. |
| Bon résultat immédiatement après consultation | Ne pas le traiter comme une preuve de rétention durable. |
| Exercices sans lien précis avec le chapitre | Exiger un lien explicite ou un choix utilisateur. |
| Correction IA incertaine | Exclure les résultats non qualifiés de la décision, permettre réessai ou correction alternative. |
| Finalisation prématurée du planning | Corréler activités et parcours ; validation finale par identifiant. |
| Données personnelles et KPI | Accès propriétaire par défaut, minimisation, conservation limitée et règles existantes de partage. |
| Dépendance excessive au guidage | Mode libre, explications, possibilité de passer une étape. |
| Couleurs seules pour transmettre l'information | Vérifier les alternatives textuelles et l'accessibilité de la vue existante. |

Décisions à confirmer avant implémentation : comportement exact de `isDone` après clôture partielle ; durées et seuils de départ ; modèle de persistance et conservation ; lien explicite des examens et exercices ; mode de rappel ciblé ; traitement de la fiabilité des corrections ; intégration dans l'offre gratuite.

### Limites de cette spécification

Ce document présente une proposition de conception complète, et non un logiciel implémenté ou validé pédagogiquement. L'analyse du dépôt est ciblée sur `dev` ; ni les trois branches complètes ni les migrations de production n'ont été auditées. Les contrats d'API, noms de nouveaux fichiers, schémas de tables et seuils sont proposés, à valider avant développement. Les études justifient les mécanismes généraux, pas l'efficacité de cette combinaison particulière. Les documents historiques du projet peuvent refléter un périmètre antérieur à la version actuellement déployée.

## 15. Bibliographie et références projet

### 15.1. Publications scientifiques

Références vérifiées pour leur identification et leur résumé lors de la rédaction. Les articles complets n'ont pas tous été examinés ; il s'agit d'une revue de conception ciblée, pas d'une revue systématique de la littérature.

- **[R1] Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J. & Willingham, D. T. (2013).** *Improving Students’ Learning With Effective Learning Techniques: Promising Directions From Cognitive and Educational Psychology.* Psychological Science in the Public Interest. [DOI](https://doi.org/10.1177/1529100612453266). Revue de plusieurs techniques ; évaluation particulièrement favorable du rappel par tests de pratique et de la pratique distribuée.
- **[R2] Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T. & Rohrer, D. (2006).** *Distributed practice in verbal recall tasks: A review and quantitative synthesis.* Psychological Bulletin. [DOI](https://doi.org/10.1037/0033-2909.132.3.354). Méta-analyse des effets de l'espacement sur le rappel verbal.
- **[R3] Karpicke, J. D. & Blunt, J. R. (2011).** *Retrieval practice produces more learning than elaborative studying with concept mapping.* Science. [PubMed](https://pubmed.ncbi.nlm.nih.gov/21252317/). Le rappel actif a dépassé l'étude élaborative avec cartes conceptuelles dans les conditions étudiées ; ne démontre pas l'inutilité des cartes mentales.
- **[R4] Cepeda, N. J. et al. (2008).** *Spacing effects in learning: A temporal ridgeline of optimal retention.* Psychological Science. [DOI](https://doi.org/10.1111/j.1467-9280.2008.02209.x). Relation entre intervalle de pratique et durée de rétention visée.
- **[R5] Nesbit, J. C. & Adesope, O. O. (2006).** *Learning With Concept and Knowledge Maps: A Meta-Analysis.* Review of Educational Research. [DOI](https://doi.org/10.3102/00346543076003413). Travaux sur l'apprentissage à l'aide de cartes conceptuelles et de connaissances ; ces formats ne sont pas nécessairement identiques aux mind maps de MMM.
- **[R6] Kornell, N., Hays, M. J. & Bjork, R. A. (2009).** *Unsuccessful retrieval attempts enhance subsequent learning.* Journal of Experimental Psychology: Learning, Memory, and Cognition. [DOI](https://doi.org/10.1037/a0015729). Intérêt possible d'une tentative infructueuse suivie d'apprentissage et de feedback.
- **[R7] Rawson, K. A. & Dunlosky, J. (2022).** *Successive Relearning: An Underexplored but Potent Technique for Obtaining and Maintaining Knowledge.* Current Directions in Psychological Science. [DOI](https://doi.org/10.1177/09637214221100484). Réapprentissage sur plusieurs séances espacées jusqu'à réussite.
- **[R8] Pan, S. C. & Rickard, T. C. (2018).** *Transfer of test-enhanced learning: Meta-analytic review and synthesis.* Psychological Bulletin. [DOI](https://doi.org/10.1037/bul0000151). Les bénéfices du rappel sur des tâches différentes varient selon les conditions.
- **[R9] Kalyuga, S., Ayres, P., Chandler, P. & Sweller, J. (2003).** *The Expertise Reversal Effect.* Educational Psychologist. [DOI](https://doi.org/10.1207/S15326985EP3801_4). Adaptation des aides pédagogiques au niveau d'expertise.

### 15.2. Sources internes au projet

- `MyMemoMaster2025.pdf`, 9 juin 2025, notamment sections 1, 2.4, 3, 4, 6.1 et 7 : vision d'interconnexion des ressources, niveaux de maîtrise, Leitner et recommandations d'usage.
- `1_Description_du_projet_MyMemoMaster_v1.1.docx`, avril 2026 : proposition de valeur et objectifs.
- `3_Analyse_du_besoin.docx`, mars 2026 : révision active, organisation, charge mentale et suivi.
- `7_User_stories_MyMemoMaster_v1.1.docx`, avril 2026 : US-02, US-03, US-04, US-06, US-11 et US-12.
- Dépôt GitHub : [branche dev](https://github.com/entrezunfredici/MyMemoMaster/tree/dev) ; fichiers précis référencés en section 3.

---

**Synthèse :** le moteur de révision adaptative doit relier intelligemment les fonctionnalités existantes. Il ne remplace ni Leitner, ni les cartes mentales, ni les exercices. Il sélectionne leur ordre et leur moment d'utilisation, en fonction du contexte et des résultats. Le premier objectif est de livrer un parcours simple et fiable, puis d'en mesurer la valeur pédagogique avant d'en augmenter la complexité.
