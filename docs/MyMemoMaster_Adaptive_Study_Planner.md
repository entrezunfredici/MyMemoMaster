# MyMemoMaster — Planificateur adaptatif de révision

> Spécification fonctionnelle, pédagogique et technique — proposition d'évolution du module Organisation.

| Métadonnée | Valeur |
|---|---|
| Projet | MyMemoMaster |
| Version | 0.2 — proposition à valider, recalée sur le code du 09/12/2026 |
| Date | 02/12/2026 (v0.1) · 09/12/2026 (v0.2) |
| Branche de référence | `dev` (`dev_back_calendar` est identique à `dev` au 09/12/2026 : aucun commit d'écart) |
| Module | M-03 — Organisation personnelle et calendrier |
| Dépendances fonctionnelles | M-01 (Leitner), M-04 (KPI), M-06 (exercices), calendriers de groupes, C-07 (révision adaptative, ARE), C-06 (fuseau horaire des réglages de gamification) |
| Public principal | Étudiant, usage individuel ou rattaché à un établissement |
| Emplacement Git recommandé | `diagrams/MyMemoMaster_Adaptive_Study_Planner.md`, à côté de la spec ARE (le fichier est aujourd'hui dans `docs/`, non versionné) |
| Document complémentaire | `diagrams/MyMemoMaster_Adaptive_Revision_Engine.md` — parcours de révision guidé (ARE), **largement livré** (C-07.02 à C-07.08) |
| Statut | Analyse statique et conception, relue contre le code au 09/12/2026 ; aucun changement de code ni exécution des tests |

## Sommaire

1. [Contexte et objectifs](#1-contexte-et-objectifs)
2. [Fondements pédagogiques](#2-fondements-pédagogiques)
3. [État du code existant](#3-état-du-code-existant)
4. [Parcours utilisateur](#4-parcours-utilisateur)
5. [Données et indicateurs](#5-données-et-indicateurs)
6. [Contraintes et règles métier](#6-contraintes-et-règles-métier)
7. [Algorithme de planification cible](#7-algorithme-de-planification-cible)
8. [Gestion du temps et des échéances](#8-gestion-du-temps-et-des-échéances)
9. [Exemples de planification](#9-exemples-de-planification)
10. [Architecture et articulation avec le parcours guidé](#10-architecture-et-articulation-avec-le-parcours-guidé)
11. [Modèle de données et contrat API](#11-modèle-de-données-et-contrat-api)
12. [Tests et critères d'acceptation](#12-tests-et-critères-dacceptation)
13. [Évaluation et KPI](#13-évaluation-et-kpi)
14. [Roadmap et backlog](#14-roadmap-et-backlog)
15. [Risques et décisions ouvertes](#15-risques-et-décisions-ouvertes)
16. [Références](#16-références)

**Convention de lecture :** « Existant » décrit les fichiers consultés ; « Cible » décrit une évolution proposée, et non une fonctionnalité livrée. Les paramètres numériques proposés sont des valeurs initiales de conception à tester, pas des prescriptions scientifiques. La spécification du parcours guidé (`diagrams/MyMemoMaster_Adaptive_Revision_Engine.md`) existe désormais dans le dépôt et son socle est livré ; les contrats entre les deux moteurs sont donc relus contre le code, plus supposés.

### Avancement du code au 09/12/2026

| Tâche | État |
|---|---|
| SP-03 (`dueTime`, examens multiples, A04) | **Livré** |
| SP-04 (fuseau de la gamification, A05, A15, A16) | **Livré** (D14 validée) |
| SP-05a (chevauchement côté serveur, A03) | **Livré** |
| A13 (échec de calcul distinct d'un plan vide, côté SP-06) | **Livré** ; le reste de SP-06 dépend de SP-05b |
| SP-05b + SP-06 (confirmation en lot, D16 option C) | **Livré** : `POST /planning/confirm`, aperçu signé, idempotence, revalidation, modale réécrite (voir §11.6) |
| SP-02 (A17, D15) | **Écarté pour l'instant** : option 1 retenue (ne rien changer), A17 rétrogradé en P2 |

Détail des choix : `.agents/DECISIONS.md` (entrée du 2026-12-09).

### Ce qui change entre la v0.1 et la v0.2

La v0.1 avait été rédigée sans accès au dépôt local. La v0.2 a été relue fichier par fichier (`StudyPlanner.service.js`, `Planning.service.js`, `RevisionSession.service.js`, modèles, validateurs, store et modal front, tests, ARE). Bilan :

| Sujet | v0.1 | v0.2 (code au 09/12/2026) |
|---|---|---|
| A01 / A02 (séance manquée ou faite comptée comme couverture) | P0, à corriger | **Déjà corrigés** et couverts par des tests BDD ; reste un cas résiduel (A17) |
| A04 (borne d'échéance) | « l'heure n'est pas lue » | Plus précis : `dueTime` **existe** (modèle, validateurs, `getPriorities`) mais `_examsBySubject` la jette ; un seul examen par matière est retenu |
| A05 / fuseau horaire | nouveau champ `StudyPreference.timeZone` à créer | Un fuseau IANA validé **existe déjà** (`UserGamificationSettings.timezone`, `helpers/badges/zone.js`) : à réutiliser, pas de nouvelle colonne |
| Petit paquet maîtrisé (§9.4) | cas bloquant | **Déjà géré** (`Math.min(minCards, total)`) ; le vrai risque est un gros paquet dont quelques cartes seules sont en retard |
| Séances multiples d'un même système le même jour | « au plus une par jour » | Le code en propose **plusieurs** (passages successifs) ; cela crée un conflit avec `validateMatchingSessions` (A17, nouveau) |
| Liaison séance ↔ exécution (SP-14) | à concevoir | **Livrée** côté parcours guidé (`AdaptiveRevisionRun.revisionSessionId`, validation du créneau à la clôture) ; reste le mode libre |
| Backlog | 92–151 h | **79–128 h**, SP-02 clos, SP-04 et SP-14 réduits, SP-05 scindé en deux |
| Nouveaux constats | — | A15 à A18 (§3.4) |


---

## 1. Contexte et objectifs

### 1.1. Problématique

Un étudiant peut disposer de cartes mentales, de systèmes de Leitner et de séries d'exercices sans pour autant savoir à quel moment les utiliser, combien de temps leur consacrer et dans quel ordre travailler les matières. Un calendrier classique lui impose de déterminer lui-même ses priorités, sa charge et ses créneaux.

MyMemoMaster dispose déjà des briques permettant de relier ces décisions : échéances, cours, historique de pratique, rappels Leitner et préférences. L'objectif est de les exploiter afin que l'organisation devienne une aide active à l'apprentissage plutôt qu'un simple agenda à remplir.

### 1.2. Proposition de valeur

**En tant qu'étudiant, je veux obtenir, en appuyant sur un bouton, une proposition de planning de révision tenant compte de mes disponibilités, de mes échéances et de mes besoins pédagogiques, afin de savoir quand et combien de temps réviser sans devoir construire mon planning à la main.**

Le bouton « Planifier mes révisions » produit des propositions de séances concrètes. L'étudiant peut les consulter, les ajuster et choisir lesquelles ajouter à son calendrier. Il reste maître de son temps.

Objectifs :

- réduire le coût cognitif de l'organisation ;
- rapprocher les séances des dates de rappel utiles ;
- anticiper les examens et limiter l'accumulation de travail ;
- proposer une charge compatible avec les disponibilités réelles ;
- adapter progressivement la durée et les priorités à la pratique observée ;
- rendre les décisions du moteur compréhensibles ;
- maintenir une distinction claire entre ce qui a été prévu et ce qui a été effectivement révisé.

### 1.3. Périmètre et non-objectifs

| Socle à consolider | Extensions après validation du socle |
|---|---|
| Proposition sur 7 jours, déclenchée par l'étudiant | Horizons personnalisables (14 jours, période d'examens) |
| Séances de Leitner, dates dues et échéances liées | Exercices, parcours guidé et activités de compréhension |
| Disponibilités, cours, séances existantes | Plages par jour, exceptions, vacances, événements personnels |
| Validation explicite, sans modification silencieuse | Suggestions de replanification et import d'agenda externe |
| Explications simples et reste à planifier | Arbitrages avancés, estimation par activité et par sujet |

Ne sont pas des objectifs de la première version : construire un LLM, garantir la réussite à un examen, optimiser tous les aspects de la vie de l'étudiant, imposer des horaires, modifier automatiquement ses engagements, ou générer un emploi du temps institutionnel.

### 1.4. Positionnement produit

Le planificateur est recommandé dans le socle étudiant gratuit. L'offre établissement améliore la qualité des données disponibles (cours, échéances et ressources synchronisés), mais ne doit pas être un prérequis à la planification. Un étudiant autonome doit pouvoir déclarer au minimum ses périodes d'indisponibilité et ses échéances personnelles, à terme.

## 2. Fondements pédagogiques

### 2.1. Répétition espacée et rappel actif

Les travaux sur la pratique distribuée soutiennent l'intérêt de répartir les apprentissages plutôt que de concentrer toutes les révisions dans une seule séance [S1]. Le rappel actif, notamment les tests de mémoire, peut améliorer la rétention à long terme par rapport à la seule relecture [S2]. La synthèse de Dunlosky et al. classe ces deux techniques parmi les méthodes à forte utilité dans les conditions étudiées [S3].

Traduction dans MyMemoMaster :

- le moteur Leitner calcule les dates de rappel de chaque carte ;
- le planificateur réserve des créneaux compatibles avec ces dates ;
- l'étudiant réalise une activité de rappel ou un exercice ;
- ses résultats réels, et non les réservations du calendrier, mettent à jour les informations pédagogiques.

### 2.2. Ce que les recherches ne démontrent pas ici

Les études citées ne valident pas directement les seuils de maîtrise à 1/3 et 2/3, les cadences de 1, 2 et 7 jours, les tailles de lots, les 30 secondes par carte, les plafonds de séances ni la fenêtre d'examen de 14 jours de MyMemoMaster. Ce sont des heuristiques du produit. L'espacement pertinent dépend notamment du matériel, de la tâche et de l'horizon de rétention.

Une moyenne de maîtrise d'un paquet n'est pas une probabilité de réussite à un examen. Une boîte de Leitner représente un état de mémorisation opérationnel ; elle n'évalue pas à elle seule la compréhension, le transfert ou la capacité à résoudre un problème complexe.

### 2.3. Soutenir l'organisation sans remplacer l'apprenant

Le plan doit rester facultatif, visible, modifiable et réaliste. Un planning dense n'est pas nécessairement un bon planning. La disponibilité d'un créneau ne signifie pas que l'étudiant souhaite l'occuper. Il faut préserver les pauses et la liberté de changer de stratégie.

## 3. État du code existant

### 3.1. Composants identifiés dans `dev`

Les chemins suivants sont relatifs à la racine du dépôt. Les liens de référence figurent en section 16.

| Fichier | Responsabilité constatée |
|---|---|
| `my_memo_master_api/services/StudyPlanner.service.js` | Préférences, estimation de charge, sélection et placement des séances Leitner |
| `my_memo_master_api/services/Planning.service.js` | Charge quotidienne, priorités et échéance la plus urgente par matière |
| `my_memo_master_api/controllers/Planning.controller.js` | Lecture/écriture des préférences et génération des propositions |
| `my_memo_master_api/routes/Planning.routes.js` | Routes authentifiées `/planning/load`, `/priorities`, `/preferences`, `/proposals` |
| `my_memo_master_api/models/StudyPreference.model.js` | Disponibilités, durée maximale de séance, nombre maximal par jour |
| `my_memo_master_api/models/RevisionSession.model.js` | Séance personnelle, état `isDone`, liens optionnels `idSystem` et `idTest` |
| `my_memo_master_api/services/RevisionSession.service.js` | CRUD et validation des séances associées à une pratique réelle |
| `my_memo_master_api/models/LeitnerReviewSession.model.js` | Nombre de cartes, durée, état `completed`, date `completedAt` |
| `my_memo_master_api/models/HolidaySchedule.model.js` | Périodes officielles ou personnalisées par établissement ; pas consommées directement par le planificateur consulté |
| `my_memo_master_front/src/stores/planning.js` | Appels API et transmission de la date/heure locale |
| `my_memo_master_front/src/components/calendar/CalendarProposalModalComponent.vue` | Prévisualisation, sélection, préférences et création des séances cochées |
| `my_memo_master_api/models/Deadline.model.js` | Échéance avec `dueDate`, `dueTime` (facultative), `testId` (lien matière via l'exercice) |
| `my_memo_master_api/models/UserGamificationSettings.model.js` + `helpers/badges/zone.js` | Fuseau IANA de l'utilisateur (`timezone`) et helpers `inZone`, `dayString`, `isValidZone` ; **non utilisés par le planificateur** |
| `my_memo_master_api/models/AdaptiveRevisionRun.model.js` + `services/AdaptiveRevision.service.js` | Parcours guidé rattaché à un créneau (`revisionSessionId`), clôture qui valide le créneau par identifiant |
| `my_memo_master_api/validators/RevisionSession.validators.js` | Contrôle `endTime > startTime` uniquement ; **aucun contrôle de chevauchement** |
| `my_memo_master_api/test/bdd/study.planner.test.js` et `test/bdd/studyPlanner.test.js` | Tests du planificateur et des préférences (deux fichiers aux thèmes proches : vérifier le doublon avant d'en ajouter, cf. A18) |
| `my_memo_master_api/test/services/Planning.service.test.js` | Tests de charge et de priorisation |
| `diagrams/calendar_rules.md` | Règles historiques du calendrier ; à mettre à jour avec les nouvelles règles |

### 3.2. Paramètres existants

| Paramètre | Valeur dans le code |
|---|---|
| Horizon des propositions | 7 jours, jour courant inclus |
| Horizon de priorité d'examen | 14 jours, inclus |
| Jours disponibles par défaut | Lundi à dimanche |
| Plage disponible par défaut | 18 h–21 h |
| Durée maximale de séance par défaut | 30 min |
| Maximum de séances par jour par défaut | 1 |
| Vitesse initiale | 30 s/carte |
| Bornes de vitesse estimée | 5–120 s/carte |
| Durée minimale proposée | 10 min (sous réserve de préférences valides) |
| Arrondi des durées | Au multiple supérieur de 5 min avant bornage |
| Arrondi de l'heure courante | Au quart d'heure supérieur |
| Historique des créneaux consulté | 7 jours précédents (`HISTORY_DAYS`, sur `LeitnerReviewSession.completedAt`) |
| Seconde séance du même système le même jour | Si au moins 5 cartes dues restent (`FOLLOW_UP_MIN_CARDS`, plafonné à la taille du système) et qu'il reste des créneaux |
| Pause entre séances | Aucune : deux séances peuvent être contiguës |
| Validation des préférences | Durée 10–180 min, 1–4 séances par jour, plage au moins égale à une séance |
| Fuseau | Aucun : date et heure locales envoyées par le front, dates de rappel lues dans le fuseau du serveur |

Cadence par système de Leitner dans `CADENCE` :

| Indicateur de maîtrise | Délai minimal depuis la dernière séance retenue | Cartes dues minimales |
|---|---:|---:|
| `0 <= mastery < 1/3` | 1 jour | 1 |
| `1/3 <= mastery < 2/3` | 2 jours | 5 |
| `2/3 <= mastery <= 1` | 7 jours | 10 |
| Examen proche de la matière | 1 jour | 1 |

Ces conditions autorisent une séance, elles ne garantissent pas qu'un créneau sera trouvé.

### 3.3. Fonctionnement actuel

1. Lecture des préférences et des sept prochains jours.
2. Récupération des systèmes Leitner possédés, cartes dues, niveaux de boîte, séances existantes, occurrences de cours, échéances visibles et historique de durée.
3. Calcul de la maîtrise à partir de la répartition des cartes dans les boîtes.
4. Traitement chronologique des journées : occupation des créneaux, déduction simulée des cartes couvertes par les séances déjà planifiées **à venir et non faites** (une séance faite occupe son créneau sans réserver de cartes ; une séance du jour dont l'heure de fin est passée et non faite est ignorée), filtrage par cadence. La dernière révision d'un système vient de `LeitnerReviewSession` (pratique réelle) et des séances à venir.
5. Tri des candidats par urgence d'examen, attente relative à la cadence, faible maîtrise puis quantité de cartes dues.
6. Recherche gloutonne du premier créneau libre compatible, par passages successifs : une séance par système et par passage ; un système peut en recevoir une seconde le même jour s'il reste assez de cartes dues et de créneaux. Aucune pause n'est imposée entre deux créneaux.
7. Projection des cartes couvertes vers une future date, à partir de l'intervalle de leur boîte, sans modifier la date de rappel réelle.
8. Retour des propositions, des cartes non placées et des cartes volontairement différées.
9. Prévisualisation front (`CalendarProposalModalComponent.vue`) ; les séances cochées sont créées l'une après l'autre par `revisionStore.createSession` (`POST /revision-sessions`), sans identifiant de proposition (clé de liste `date-startTime`) ni transaction de lot.

Le calcul de charge de `Planning.service.js` renvoie actuellement `cardsDue + 3 * sessions + 5 * deadlines`. Il s'agit d'un score de charge indicatif, non d'une durée en minutes et non du score utilisé pour le tri du planificateur. `getLoad` et `getPriorities` utilisent l'horloge et le fuseau du serveur, et `getPriorities` compte les cartes dues à l'instant près alors que le planificateur raisonne au jour : deux « nombres de cartes dues » peuvent coexister dans l'interface (A15).

### 3.4. Limites constatées et corrections recommandées

| ID | Constat | Statut au 09/12/2026 | Priorité |
|---|---|---|---|
| A01 | Séances passées prises en compte sans filtrer `isDone` | **Corrigé.** `noteSession` n'est alimenté que par les révisions réelles (`LeitnerReviewSession`) et les séances à venir non faites. Test : « séance planifiée jamais faite » (`study.planner.test.js:305`) | Clos |
| A02 | Séances du jour faites ou passées traitées comme couvrant des cartes | **Corrigé.** Une séance faite ne réserve plus de cartes, une séance dont l'heure est passée est ignorée. Tests : lignes 319 et 331 du même fichier | Clos |
| A03 | Aucun contrôle de chevauchement à la création d'une séance | **Corrigé le 09/12/2026** (séances entre elles, 409 ; pas les cours). Constat initial : `RevisionSession.service.create` délègue directement au modèle ; les validateurs ne contrôlent que `endTime > startTime`. Vaut aussi pour la création et la modification manuelles | P0 |
| A04 | Borne d'échéance : `dueTime` ignorée, jour d'échéance éligible | **Corrigé le 09/12/2026** (échéance résolue par jour, créneau borné par l'heure, échéance sans heure = la veille). Constat initial : `dueTime` existe (modèle, validateurs, `getPriorities`) mais `_examsBySubject` ne conserve que `{name, type, dueDate, daysUntil}` ; le planificateur garde l'examen tant que `dueDate >= date` ; **un seul examen par matière** est retenu (le plus proche) et, une fois passé, le suivant n'est pas recherché. Lien matière uniquement via `deadline.test.subjectId` | P0 |
| A05 | Fuseau et instants de rappel | **Corrigé le 09/12/2026** (fuseau de `UserGamificationSettings`). Constat initial : `dayjs(next_review_at).format(...)` et `dayjs(completedAt).format(...)` dans le fuseau du serveur ; le `date`/`time` du client sert d'horloge sans contrôle. **Levier existant** : `UserGamificationSettings.timezone` et `helpers/badges/zone.js` (`inZone`, `dayString`, `isValidZone`) | P0, effort réduit |
| A06 | Seuil de 10 cartes et délai de 7 jours sur les systèmes maîtrisés | **Partiellement mitigé** : le seuil est plafonné à la taille du système (`Math.min(minCards, total)`, test « petit système maîtrisé »). Reste : un gros paquet maîtrisé dont quelques cartes sont en retard attend d'atteindre 10 cartes dues, sans garde-fou individuel | P1 |
| A07 | Préférences uniques pour tous les jours, pas de pause | **Confirmé.** `days` + une plage `startTime`/`endTime`, `maxPerDay` de 1 à 4, créneaux contigus autorisés | P1 |
| A08 | Candidats limités aux systèmes possédés ; examens sans exercice ignorés | **Confirmé.** `LeitnerSystem.idUser = userId` ; la table `LeitnerSystemsUsers` n'est pas lue ; pas d'échéance sans `test.subjectId` | P1/P2 |
| A09 | Estimation de durée sur tout l'historique, tous systèmes confondus | **Confirmé.** Les sessions partielles (`completed = false`) comptent déjà, à raison des cartes réellement corrigées | P1 |
| A10 | Projection d'une carte selon l'intervalle de sa boîte | **Confirmé, approximation assumée** (carte supposée réussie, boîte suivante, intervalle arrondi au jour supérieur, minimum 1 jour) | P1 |
| A11 | Création séquentielle côté front, sans lot ni idempotence | **Corrigé le 09/12/2026** (`POST /planning/confirm`). Constat initial : Aucune route de confirmation ; échec partiel géré côté front uniquement | P0 |
| A12 | Le moteur ne génère que des séances `idSystem` | **Confirmé, gravité réduite** : le parcours guidé enchaîne désormais carte mentale, Leitner et exercice dans un même créneau (C-07) ; un créneau Leitner suffit comme point d'entrée | P2 |
| A13 | Le front confond échec de calcul et plan vide | **Corrigé le 09/12/2026.** Constat initial : Le store renvoie `null` après notification, la modal fait `data?.proposals ?? []` | P1 |
| A14 | Diagnostics `unplacedCards` / `deferredCards` grossiers | **Confirmé.** Distinction portée par un booléen `qualified` par système | P1 |
| **A15** | `getLoad` et `getPriorities` ignorent le fuseau et mesurent la charge à l'instant près, le planificateur au jour | **Nouveau, fuseau corrigé le 09/12/2026** ; reste l'écart « instant » (`getPriorities`) contre « jour » (planificateur) | P1 |
| **A16** | Aucun garde-fou contre une date `date` fournie par le client très éloignée du présent | **Nouveau, corrigé pour les comptes avec fuseau enregistré** (horloge du serveur) ; sans fuseau, la date client reste acceptée (compatibilité) | P1 |
| **A17** | Le planificateur peut proposer deux séances du même système le même jour, mais `validateMatchingSessions` (hors parcours guidé) valide **toutes** les séances correspondantes du jour d'un coup | **Accepté en l'état (D15, option 1, 09/12/2026).** Une session Leitner terminée va jusqu'à la dernière carte due : elle couvre donc les deux créneaux. Une session interrompue ne valide rien, et un parcours guidé valide son créneau par identifiant | P2 |
| **A18** | Deux fichiers BDD (`study.planner.test.js`, `studyPlanner.test.js`) aux thèmes voisins | **Nouveau.** À vérifier : doublon, ou couvertures complémentaires | P2 |

Ces constats reposent sur une relecture statique des fichiers cités (09/12/2026), pas sur un audit exhaustif. Les tests existants ont été identifiés et lus, mais n'ont pas été exécutés.

## 4. Parcours utilisateur

### 4.1. Parcours nominal

```mermaid
flowchart TD
    A[Ouvrir Organisation] --> B[Planifier mes révisions]
    B --> C[Charger préférences et contraintes]
    C --> D[Calculer les besoins et les créneaux]
    D --> E[Afficher les propositions et leurs raisons]
    E --> F{Modifier les disponibilités ?}
    F -->|Oui| C
    F -->|Non| G[Sélectionner ou ajuster les séances]
    G --> H{Confirmer ?}
    H -->|Non| I[Quitter sans créer de séance]
    H -->|Oui| J[Revalider sur le serveur]
    J --> K{Créneaux toujours valides ?}
    K -->|Non| E
    K -->|Oui| L[Enregistrer les séances sélectionnées]
    L --> M[Calendrier et liste des tâches]
    M --> N[Effectuer une révision]
    N --> O[Actualiser historique et indicateurs réels]
    O --> P[Nouveau calcul sur demande]
```

La génération ne crée aucune séance. Une modification explicite des préférences peut être enregistrée indépendamment ; annuler la prévisualisation ne doit pas annuler rétroactivement des préférences déjà sauvegardées.

### 4.2. Interface proposée

Le bouton doit rester accessible depuis le calendrier, avec un libellé explicite. L'étudiant doit pouvoir comprendre la proposition sans connaître les détails de l'algorithme.

```text
┌──────────────────────────────────────────────────────────┐
│ Planifier mes révisions — 7 prochains jours              │
│ 4 séances sélectionnées • 1 h 35 de travail estimé       │
│                                                          │
│ ☑ Jeudi 3 déc.   18:00–18:30  Mathématiques              │
│   45 cartes • examen vendredi • maîtrise faible         │
│ ☑ Jeudi 3 déc.   18:40–19:00  Anglais                    │
│   24 cartes • rappel en retard                          │
│ ☑ Samedi 5 déc.  10:00–10:25  Physique                   │
│   Entraînement ciblé (extension)                        │
│ ☑ Dimanche 6 déc. 10:00–10:20 Informatique               │
│   Consolidation du chapitre                             │
│                                                          │
│ 12 cartes restent à placer. [Voir les raisons]           │
│ [Mes disponibilités] [Recalculer]                         │
│ [Annuler]                       [Ajouter les 4 séances]  │
└──────────────────────────────────────────────────────────┘
```

Exemple de la cible, et non capture de l'application actuelle. Le front existant contient déjà une modal de proposition et les réglages globaux. Les explications détaillées, les horaires par jour et la planification d'exercices sont des extensions.

### 4.3. États et messages

| État | Message et action |
|---|---|
| Calcul | Indicateur de chargement accessible ; empêcher les requêtes concurrentes inutiles |
| Aucun besoin | « Aucune révision à programmer pour le moment. » |
| Aucune disponibilité | Expliquer la contrainte, proposer de modifier les plages |
| Plan partiel | Afficher ce qui n'a pas pu être placé, sans créer de créneaux hors préférences |
| Données incomplètes | Indiquer les sources non chargées ; ne pas garantir l'absence de conflit |
| Aperçu obsolète | Recalculer ou revoir les créneaux concernés avant validation |
| Succès | Confirmer le nombre effectivement enregistré, mettre à jour calendrier et to-do |
| Erreur | Message explicite et possibilité de réessayer ; ne pas l'assimiler à un plan vide |

Les raisons, états et alertes ne doivent pas reposer uniquement sur les couleurs. Utiliser du texte, des libellés accessibles, une gestion du focus et des contrôles utilisables au clavier.

## 5. Données et indicateurs

### 5.1. Trois catégories à ne pas confondre

| Catégorie | Exemple | Autorité |
|---|---|---|
| Besoin pédagogique réel | `LeitnerCard.next_review_at`, résultat d'exercice | Moteur pédagogique |
| Intention de travail | `RevisionSession.date`, `startTime`, `endTime` | Calendrier / utilisateur |
| Pratique réelle | `LeitnerReviewSession.completedAt`, `cardsReviewed` | Historique de révision |

Une séance planifiée permet une prévision, mais n'est jamais une preuve d'apprentissage. Une séance terminée ne doit pas être rejouée fictivement sur des cartes dont l'état est déjà actualisé.

### 5.2. Indicateur de maîtrise existant

Pour un système de `N` cartes réparties dans des boîtes de niveaux `l_b`, avec `n_b` cartes dans chaque boîte et un niveau maximal `L` :

```text
M = sum(n_b * (l_b - 1)) / (N * (L - 1))
```

Dans le service existant, `M = 0` lorsque `N = 0` ou `L <= 1`. Un système sans carte ne devrait néanmoins pas être présenté comme un sujet mal maîtrisé : afficher « données insuffisantes » côté interface.

Exemple : 20 cartes en boîte 1, 10 en boîte 3 et 10 en boîte 5 sur une échelle 1–5 :

```text
M = (20 * 0 + 10 * 2 + 10 * 4) / (40 * 4)
  = 0,375
```

L'indicateur vaut 37,5 % de l'échelle de maîtrise du système, pas 37,5 % de connaissances acquises. Il correspond à la cadence intermédiaire actuelle. Le niveau d'une carte individuelle et son retard doivent rester visibles dans la priorisation pour éviter que la moyenne masque une faiblesse.

### 5.3. Estimation de la durée

Existant : vitesse moyenne pondérée par le nombre de cartes sur l'historique exploitable, bornée à 5–120 s/carte, avec 30 s/carte sans historique.

```text
secondsPerCard = clamp(sum(durationSeconds) / sum(cardsReviewed), 5, 120)
capacity(minutes) = max(1, floor(minutes * 60 / secondsPerCard))
```

Précision : les sessions partielles sont déjà journalisées (`completed = false`, nombre de cartes réellement corrigées) et comptent dans l'estimation.

Cible : favoriser l'historique récent du système, puis le rythme global, puis le défaut. Une moyenne robuste ou un percentile modéré peut limiter l'effet des interruptions. Une session partielle peut contribuer à l'estimation si elle contient des données de travail valides ; elle ne doit pas être assimilée à la couverture complète du paquet.

Proposition initiale à calibrer : historique des 30 derniers jours, au moins 3 sessions et 30 cartes observées pour privilégier un estimateur spécifique au système. Ajouter éventuellement 10 % de marge et ne pas double-compter les répétitions intra-séance si l'historique les mesure déjà.

La durée n'est qu'une estimation. Une séance de 30 minutes doit pouvoir être arrêtée, prolongée volontairement ou reprise plus tard. Il faut mesurer la différence entre le nombre de cartes uniques et le nombre de réponses lorsque ces deux unités sont distinguées dans le moteur pédagogique.

### 5.4. Données disponibles et à enrichir

| Donnée | Existant / cible | Usage |
|---|---|---|
| Cartes dues et retard | Existant ; précision horaire à préserver | Priorité, charge |
| Maîtrise des boîtes | Existant | Cadence et difficulté indicative |
| Vitesse par étudiant | Existant | Durée de séance |
| Vitesse par système/activité | Cible | Précision de l'estimation |
| Échéance, matière et heure | Date et matière exploitées (via l'exercice lié) ; `dueTime` **présente en base mais jetée** par le planificateur | Urgence et borne de fin |
| Indisponibilités personnelles | Cible à vérifier selon le calendrier disponible | Créneaux réalistes hors établissement |
| Préférences par jour et exceptions | Cible | Disponibilités individuelles |
| Exercices et résultats | Modèles existants ; intégration au planificateur à concevoir | Besoins d'entraînement |
| Temps réel et état d'exécution | Historique Leitner existant ; liaison séance ↔ parcours livrée (`AdaptiveRevisionRun.revisionSessionId`), manquante pour le mode libre | Replanification, mesure |

## 6. Contraintes et règles métier

### 6.1. Contraintes strictes

Une contrainte stricte ne peut pas être contournée pour améliorer un score de priorité.

| ID | Règle cible |
|---|---|
| RM-01 | L'utilisateur doit être authentifié ; accès limité à ses données et aux ressources autorisées |
| RM-02 | La génération ne crée et ne modifie aucun événement ni rappel Leitner |
| RM-03 | Un créneau doit être intégralement inclus dans une plage de disponibilité déclarée |
| RM-04 | Aucun chevauchement avec un engagement bloquant ou une séance de révision conservée |
| RM-05 | Ne pas proposer une séance dans le passé ; calcul dans le fuseau de l'utilisateur |
| RM-06 | Respecter la durée maximale de séance et le plafond journalier de séances et/ou de minutes |
| RM-07 | Toute séance étiquetée préparation à une échéance doit se terminer avant ou à la borne limite choisie, jamais après |
| RM-08 | Aucun report ou remplacement d'une séance existante sans consentement explicite |
| RM-09 | Ne compter comme pratique réelle que les événements de pratique enregistrés selon leur sémantique |
| RM-10 | Revalider les contraintes et les droits à la confirmation ; une proposition obsolète ne doit pas être enregistrée silencieusement |
| RM-11 | Empêcher les doublons en cas de double clic, retry ou concurrence |
| RM-12 | Une carte n'est pas déclarée maîtrisée, révisée ou terminée par la seule création d'un créneau |
| RM-13 | Si une source d'occupation indispensable échoue, ne pas annoncer un planning sans conflit ni confirmer sans vérification |

### 6.2. Préférences et objectifs souples

- Favoriser les cartes en retard, la proximité d'échéances et les connaissances fragiles.
- Espacer les séances d'un même système quand cela ne compromet pas un rappel devenu urgent.
- Répartir les créneaux entre matières et limiter la monopolisation du planning.
- Respecter les plages favorites quand plusieurs créneaux sont possibles.
- Limiter le nombre de changements d'activité et de matières successives si cela facilite la concentration.
- Prévoir une pause initiale configurable de 10 minutes entre séances, à valider comme contrainte stricte si l'utilisateur l'a imposée.
- Conserver une capacité libre facultative pour les imprévus plutôt que remplir systématiquement toutes les plages.

### 6.3. Garde-fou contre le report indéfini

La cadence d'un paquet et le seuil minimum de cartes peuvent améliorer la lisibilité du planning. Ils ne doivent pas créer une famine de planification.

Proposition initiale : une carte réellement due depuis 2 jours devient éligible indépendamment de `minCards` et de la cadence de regroupement du paquet. Le délai de 2 jours est une valeur de départ à évaluer, potentiellement ajustée à l'intervalle individuel de la carte. Pour les cartes jamais révisées, définir un âge à partir d'une date de création/import fiable ; ne pas réinitialiser artificiellement leur ancienneté à chaque calcul.

Existant à conserver : le seuil de cartes est déjà plafonné à la taille du système, ce qui évite la famine des petits paquets. Le garde-fou ci-dessus cible donc le cas d'un paquet plus gros dont quelques cartes seules sont en retard.

Le garde-fou ne permet pas de violer les disponibilités ni de dépasser le budget journalier. En cas d'impossibilité, afficher la quantité et le motif. Une séance avancée pour un examen doit correspondre à un mode pédagogique autorisé ; le planificateur ne change pas `next_review_at` pour forcer une carte à apparaître.

## 7. Algorithme de planification cible

### 7.1. Choix d'approche

Conserver un algorithme glouton déterministe, enrichi d'une meilleure séparation des responsabilités. Le nombre de jours est borné, les contraintes sont explicables, le calcul est peu coûteux et ne nécessite ni LLM ni microservice supplémentaire.

Un algorithme glouton ne garantit pas l'optimum global. Une sélection chronologique peut laisser un besoin urgent non placé si un autre utilise le seul créneau adapté. Prévoir un second passage limité ou une recherche de réaffectation des propositions non confirmées si ce problème apparaît dans les tests. Un solveur de contraintes ne devient pertinent que si les cas observés justifient sa complexité.

### 7.2. Pipeline

```mermaid
flowchart TD
    A[Snapshot des données utilisateur] --> B[Normaliser dates et fuseau]
    B --> C[Construire besoins pédagogiques]
    B --> D[Construire plages disponibles]
    B --> E[Recenser occupations réelles et futures]
    C --> F[Estimer charge et priorité]
    D --> G[Calculer intervalles libres]
    E --> G
    F --> H[Allocation des créneaux]
    G --> H
    H --> I[Projection temporaire des rappels]
    I --> J[Contrôle des contraintes et diagnostics]
    J --> K[Propositions expliquées]
    K --> L[Confirmation utilisateur]
    L --> M[Revalidation et transaction]
    M --> N[Calendrier et to-do]
```

### 7.3. Génération des besoins

Un besoin de révision correspond à une activité à effectuer, et non à une séance déjà placée. Pour chaque système :

1. Identifier les cartes dues, leur date réelle et leur retard.
2. Calculer le niveau moyen, mais conserver les signaux individuels.
3. Déterminer le prochain examen pertinent et sa borne temporelle si connue.
4. Résoudre la dernière pratique réelle à partir de l'historique et distinguer les réservations futures.
5. Estimer la durée nécessaire pour traiter un lot sans dépasser le plafond de séance.
6. Produire un besoin avec identifiant stable, activité, date d'éligibilité, échéance éventuelle, quantité, estimation et raisons.

Pour une extension « exercice » : produire un besoin distinct à partir d'un objectif d'entraînement, d'une échéance ou d'un résultat insuffisant ; ne pas convertir arbitrairement un score d'exercice en nombre de cartes Leitner. Les exercices sans durée estimable doivent utiliser un défaut explicite ou laisser l'utilisateur définir la durée.

### 7.4. Ordre de priorité proposé

Le code actuel trie en premier l'examen, puis l'attente relative, la maîtrise et le nombre de cartes. La cible conserve cette logique générale avec des protections supplémentaires. Pour rendre l'ordre testable, préférer des classes ordinales avant un score opaque.

| Classe | Critère indicatif |
|---|---|
| 0 — échéance critique | Préparation encore possible, échéance à moins de 48 h |
| 1 — rappel très en retard | Retard individuel au-delà du garde-fou |
| 2 — examen proche | Échéance à venir dans la fenêtre configurée de 14 jours |
| 3 — rappel dû ordinaire | Cartes à revoir sans urgence majeure |
| 4 — consolidation | Activité d'entretien explicitement éligible |

Les seuils sont proposés, à valider. Une échéance dépassée est diagnostiquée séparément ; les cartes restent révisables comme rappel ordinaire. Une date d'examen ne doit pas être traitée comme une obligation de réviser tous les jours un système déjà suffisamment travaillé.

À l'intérieur d'une classe : borne utile la plus proche, retard maximal décroissant, attente relative décroissante, maîtrise croissante, charge estimée décroissante, identifiant stable croissant. Pour la première version, appliquer une rotation à priorité comparable et éviter qu'une seule matière occupe tous les créneaux ; si un examen critique le justifie, autoriser une dérogation souple et expliquée.

Option d'évolution (non retenue comme exigence initiale) : un score normalisé combinant urgence, retard, fragilité et attente. Les coefficients seraient configurés et versionnés après observation ; ne pas cumuler mécaniquement des unités incompatibles.

### 7.5. Allocation des créneaux

Les intervalles sont demi-ouverts `[start, end)` : deux événements contigus ne se chevauchent pas, mais une pause configurée peut imposer un espacement supplémentaire.

Pour chaque jour : fusionner les occupations ; intersecter les disponibilités avec la période future et les bornes d'échéance ; retrancher les occupations, les pauses nécessaires et les séances conservées. Tester les créneaux selon la classe de priorité et la durée restante. Les plafonds journaliers incluent le travail déjà effectué ce jour et les séances futures réservées, selon une règle explicite qui évite de compter deux fois une activité liée.

Si la durée maximale préférée est de 30 min et le dernier créneau ne contient que 20 min, autoriser un lot plus petit si le créneau atteint la durée minimale, plutôt que rejeter tout le besoin. Ne jamais dépasser la durée du créneau. Si une seule carte dépasse l'estimation maximale, ne pas présenter le traitement comme garanti : proposer une séance d'effort limitée ou indiquer qu'un ajustement est nécessaire.

### 7.6. Pseudocode de la cible

```text
function generatePlan(userId, request):
    now = resolveTrustedNow(request.timeZone)
    snapshot = loadAuthorizedSnapshot(userId, now, request.horizon)
    requireAvailableOccupancySources(snapshot)

    needs = buildLearningNeeds(snapshot, now)
    forecast = createLocalForecast(needs)  // jamais persisté dans LeitnerCard
    calendar = buildFreeIntervals(snapshot, now)
    placed = []

    // Les séances terminées sont déjà reflétées par les états réels.
    // Les séances manquées ne couvrent aucun besoin.
    reserveCoverageOfFutureSessions(forecast, snapshot.futureSessions)

    for day in calendar.daysChronologically:
        budget = computeRemainingDailyBudget(day, snapshot, placed)
        candidates = buildEligibleCandidates(forecast, day, now)
        candidates = sortWithStablePriority(candidates)

        for candidate in candidates:
            if budget.exhausted():
                break

            slot = findFeasibleSlot(day, candidate, budget)
            if slot is null:
                continue

            // La disponibilité et la date due peuvent évoluer pendant le créneau.
            batch = selectDueItemsForSlot(candidate, slot)
            if batch.isEmpty():
                continue

            proposal = buildExplainedProposal(candidate, batch, slot)
            assertConstraints(proposal, calendar, budget)
            placed.append(proposal)
            calendar.reserve(proposal, configuredBreaks)
            budget.consume(proposal)
            forecast.projectCoverage(batch, proposal)

    optionallyRepairCriticalUnplaced(placed, forecast, calendar)
    diagnostics = classifyUnplacedRealNeeds(forecast, calendar)
    return buildPreview(placed, diagnostics, snapshot.version, now)
```

Le pseudocode est volontairement conceptuel. `reserveCoverageOfFutureSessions` doit respecter l'ordre temporel de ces séances, sans retirer d'avance des cartes nécessaires avant leur date. Les besoins simulés doivent être recalculés après une réaffectation pour éviter de conserver des prévisions incohérentes.

### 7.7. Prévision et replanification

Séparer, dans le calcul :

- cartes réellement dues et non couvertes ;
- couverture estimée par les séances futures existantes ;
- couverture estimée par les propositions ;
- rappels futurs projetés sous hypothèse de réalisation ;
- besoins non placés (absence de créneau, capacité, échéance impossible, données manquantes) ;
- besoins différés par la cadence pédagogique.

Le code actuel projette le retour d'une carte avec l'intervalle de sa boîte, arrondi au jour supérieur (minimum un jour). Conserver cette approximation au premier stade si elle est présentée comme une prévision, non comme un résultat garanti. Réévaluer la projection après les révisions réelles : une réussite ou un échec peut modifier l'intervalle et la quantité à revoir.

Un changement de calendrier ne doit pas déplacer silencieusement une séance validée. La génération suivante peut signaler une séance devenue incompatible, proposer un déplacement et demander confirmation.

## 8. Gestion du temps et des échéances

### 8.1. Disponibilités par jour

L'existant applique les mêmes heures à tous les jours sélectionnés. La cible doit permettre plusieurs plages par jour, sans obliger à tout configurer avant la première utilisation.

```json
{
  "timeZone": "Europe/Paris",
  "weeklyAvailability": {
    "1": [{"start": "18:00", "end": "20:30"}],
    "3": [{"start": "16:30", "end": "18:30"}],
    "6": [{"start": "10:00", "end": "12:00"}, {"start": "15:00", "end": "17:00"}]
  },
  "sessionMinutes": 30,
  "maxPerDay": 2,
  "maxDailyMinutes": 60,
  "breakMinutes": 10
}
```

Exemple cible, incompatible tel quel avec le contrat actuel ; prévoir migration et compatibilité. Les disponibilités des autres jours sont vides dans cet exemple. Les plages doivent être normalisées, bornées, sans chevauchement ambigu et sans passage à minuit dans une première version.

### 8.2. Fuseau horaire et précision des cartes

L'API reçoit actuellement `date` et `time` locales pour les propositions ; cela ne suffit pas pour interpréter tous les timestamps UTC de façon cohérente. Réutiliser le fuseau IANA déjà validé et stocké pour la gamification (`UserGamificationSettings.timezone`, helpers `inZone` / `dayString` / `isValidZone` de `helpers/badges/zone.js`, repli sur le fuseau du serveur si absent) plutôt que d'ajouter un second champ ; le front peut aussi envoyer son fuseau en paramètre pour les comptes qui n'en ont pas enregistré. Le helper gagnera à être déplacé hors du dossier `badges/` quand le planificateur l'utilisera. Définir les bornes des journées dans ce fuseau et convertir les dates de rappel et d'historique en instants comparables.

Un créneau 18:00–18:30 ne doit pas être présenté comme couvrant une carte due à 21:00, sauf mode anticipé explicitement supporté. Pour la première version, retenir les cartes dues au début du créneau comme approximation conservatrice. Traiter les heures inexistantes ou ambiguës lors des changements d'heure (rejeter ou demander un horaire explicite). Le serveur utilise sa propre horloge comme référence en production ; un `now` injecté reste possible pour les tests.

### 8.3. Examens et devoirs

Une échéance est un objectif temporel, pas nécessairement une occupation de toute la journée. Les cours et examens avec heures début/fin bloquent effectivement leurs créneaux lorsqu'ils sont présents comme occurrences.

- Lorsque `dueTime` est connue, la préparation doit finir au plus tard à cette heure, éventuellement avant une marge configurable.
- Lorsque seule une date est connue, proposer par défaut de finir la veille, ou demander une heure ; afficher clairement cette convention conservatrice.
- Lier les échéances par matière, sujet ou ressource, en conservant le lien actuel via le test lorsque c'est la seule information disponible.
- Pour un système avec plusieurs examens, ne pas perdre l'échéance suivante lorsque la première est passée ; résoudre la prochaine échéance pertinente à la date du créneau.
- Ne pas présenter une séance après l'échéance comme préparation à celle-ci. Une séance d'entretien peut rester utile après un examen si les cartes sont dues.

### 8.4. Vacances et événements personnels

`HolidaySchedule` représente des périodes sans cours. Un jour de vacances ne signifie pas automatiquement qu'un étudiant est libre toute la journée ou indisponible pour réviser. Le calendrier de cours matérialisé reste la source des occupations effectives ; si des occurrences tombent sur des vacances, les règles institutionnelles doivent décider de leur maintien ou de leur suppression.

État du code : le planificateur lit `EventOccurrence`, et depuis le 02/12/2026 les cours et examens récurrents ne sont plus générés pendant les vacances ; les occupations sont donc déjà correctes sans que le planificateur lise `HolidaySchedule`. Ce qui manque est la disponibilité de l'étudiant pendant les vacances.

La cible peut proposer un profil de disponibilités « période de cours » et un profil « vacances », tous deux réglables par l'utilisateur. Ajouter ensuite des exceptions datées et des occupations personnelles indépendantes de l'appartenance à un établissement.

## 9. Exemples de planification

### 9.1. Semaine type (simulation illustrative)

Entrées fictives : jeudi 3 décembre 2026 à 17:00 ; 30 s/carte ; 30 min max par séance ; 2 séances ou 60 min max par jour ; pause de 10 min.

| Besoin | Cartes actuellement dues | Maîtrise | Échéance |
|---|---:|---:|---|
| Mathématiques | 45 | 25 % | Vendredi 4 à 09:00 |
| Anglais | 24 | 45 % | Aucune |
| Informatique | 12 | 80 % | Aucune |

Disponibilités : jeudi 18:00–19:00, samedi 10:00–11:00 ; aucun créneau vendredi. Hypothèse : aucune pratique récente bloquant la cadence ; cartes dues avant le créneau et aucun autre événement bloquant. Les 45 cartes de mathématiques nécessitent 22 min 30 s, arrondies à 25 min ; les 24 cartes d'anglais, 12 min arrondies à 15 min ; les 12 cartes d'informatique, 6 min portées au minimum de 10 min. Sans marge d'estimation additionnelle.

| Jour | Créneau proposé | Activité | Raison |
|---|---|---|---|
| Jeudi | 18:00–18:25 | Mathématiques | Examen le lendemain et faible maîtrise |
| Jeudi | 18:35–18:50 | Anglais | Rappel dû et maîtrise intermédiaire |
| Samedi | 10:00–10:10 | Informatique | Entretien, seuil de 10 cartes atteint |

Total initial : 50 minutes de travail et une pause inter-séances de 10 min. Les rappels projetés peuvent produire d'autres propositions selon leurs intervalles réels ; le tableau ne constitue pas un résultat exhaustif du service actuel. Le plan réel sera réévalué en fonction des résultats.

### 9.2. Capacité insuffisante

120 cartes dues, vitesse 30 s/carte, unique créneau de 30 min avant l'examen. Capacité théorique : 60 cartes. Le moteur propose un lot estimé de 60 et affiche 60 cartes sans créneau avant l'échéance (hors autres créneaux/contraintes). Il ne réserve pas de séance pendant les cours ou après la limite de l'examen pour masquer le manque de capacité.

### 9.3. Séance manquée

Un paquet bien maîtrisé a une séance planifiée lundi, jamais réalisée. Mercredi, ses cartes sont toujours dues. Ce cas est **déjà corrigé dans le code** (test « séance planifiée jamais faite - une séance d'hier ne compte pas comme révision ») : la dernière pratique réelle vient de l'historique Leitner, et une séance passée non faite ne consomme aucune carte. Reste à la marquer visuellement comme manquée dans le calendrier (statut dérivé, cf. §11.2). L'algorithme peut proposer une nouvelle séance sans supprimer la précédente automatiquement.

### 9.4. Paquet maîtrisé avec cartes isolées en retard

*Petit paquet* : six cartes en dernière boîte. Le seuil est plafonné à la taille du système, la séance est donc déjà éligible dès que les six cartes sont dues (comportement existant, testé).

*Cas à traiter* : un paquet de 40 cartes, maîtrisé, dont 3 cartes sont dues depuis 5 jours. Avec le seuil de 10 cartes dues et le délai de 7 jours, aucune séance n'est proposée tant que 10 cartes ne sont pas dues, alors que ces 3 cartes vieillissent. La cible autorise le lot lorsque le retard individuel dépasse le seuil de garde-fou. L'interface précise que la recommandation est motivée par le retard, malgré une bonne maîtrise globale.

### 9.5. Conflit après génération

L'étudiant génère son plan à 18:00. Un cours est ajouté à son calendrier de groupe avant qu'il valide. Le serveur relit les occupations, refuse le lot incompatible (ou retourne une stratégie partielle explicitement choisie), identifie les créneaux en conflit et propose un recalcul. Aucun doublon ne doit apparaître si l'étudiant clique deux fois.

## 10. Architecture et articulation avec le parcours guidé

### 10.1. Séparation des responsabilités

```mermaid
flowchart LR
    subgraph Front[Vue et Pinia]
        Calendar[Calendrier / modal de planification]
        Todo[Liste de tâches]
        GuidedUI[Parcours guidé]
    end
    subgraph API[API Express]
        Controller[Planning.controller]
        Planner[StudyPlanner service]
        Needs[Adaptateurs des besoins pédagogiques]
        Slots[Moteur pur de créneaux]
        Commit[Validation et réservation]
        Engine[Moteur de révision guidée / Leitner]
        History[Historique et KPI]
    end
    DB[(PostgreSQL)]
    Calendar --> Controller --> Planner
    Planner --> Needs
    Planner --> Slots
    Controller --> Commit
    Commit --> DB
    Needs --> DB
    GuidedUI --> Engine --> History --> DB
    Todo --> Engine
    History --> Needs
    Calendar --> Todo
```

Diagramme cible : certains composants sont des responsabilités logiques proposées, pas des fichiers existants. La to-do et le calendrier doivent lire les mêmes `RevisionSession` plutôt que créer deux objets synchronisés.

### 10.2. Deux moteurs complémentaires

| Planificateur | Parcours guidé |
|---|---|
| À quel moment travailler ? | Que faire pendant la séance ? |
| Quelle durée réserver ? | Quelle activité, quel contenu, dans quel ordre ? |
| Quelle matière prioriser dans le calendrier ? | Comment adapter l'activité aux résultats observés ? |
| Disponibilités, conflits, échéances, charge | Maîtrise, feedback, rappel actif, exercices |
| Produit une intention et des créneaux | Produit des événements de pratique et résultats |

Le planificateur ne doit pas réimplémenter le moteur pédagogique. À l'ouverture d'une séance, le parcours guidé peut recalculer les activités adaptées à l'état réel. La réservation contient un objectif (système, test ou sujet à terme), pas nécessairement une liste figée de cartes : les cartes effectivement dues peuvent avoir changé entre la génération et le début de la séance.

Exemple de boucle :

```mermaid
sequenceDiagram
    actor E as Étudiant
    participant P as Planificateur
    participant C as Calendrier
    participant R as Parcours guidé / Leitner
    participant H as Historique
    E->>P: Générer mes révisions
    P->>H: Lire besoins et pratique récente
    P-->>E: Propositions expliquées
    E->>C: Confirmer les séances choisies
    C-->>E: Séances réservées
    E->>R: Lancer la séance réservée
    R->>H: Enregistrer réponses et travail réel
    H->>C: Actualiser l'état de la séance liée
    E->>P: Recalculer si nécessaire
    P->>H: Relire l'état réel
```

**État réel de l'articulation (code au 09/12/2026).** La réservation ne contient pas de liste de cartes : c'est une `RevisionSession` avec `idSystem` ou `idTest`. Le parcours guidé démarre depuis ce créneau (`POST /adaptive-revisions`, `revisionSessionId`), son budget peut dériver du créneau, et sa clôture valide le créneau par identifiant si un travail réel a eu lieu (`outcome`, `workDone`, `slotValidated`). Les boutons « Commencer / Reprendre ma révision » existent dans la to-do et le calendrier. Le contrat entre les deux moteurs est donc déjà celui-ci, et il convient à D09.

Une interface `LearningNeedProvider` commune n'est pas nécessaire tant que le planificateur ne planifie que du Leitner ; la reporter au lot C si les besoins d'exercices (SP-15) l'exigent. Les noms et seuils de la spec ARE (`diagrams/MyMemoMaster_Adaptive_Revision_Engine.md`) restent la référence pour tout ce qui concerne le contenu d'une séance.

### 10.3. Organisation technique proposée

Garder la logique dans l'API Node.js / Express existante. Extraire seulement les fonctions qui gagnent réellement à être isolées pour les tests. Précédents dans le dépôt : `helpers/adaptiveRevisionPolicy.js` (moteur de décision pur, 71 tests) et le sous-dossier `helpers/badges/`. Les chemins ci-dessous sont des propositions :

| Fichier | Action |
|---|---|
| `my_memo_master_api/services/StudyPlanner.service.js` | Orchestration, lecture des sources, délégation aux fonctions pures |
| `my_memo_master_api/services/Planning.service.js` | Échéances par matière avec heure et sélection de la prochaine échéance utile |
| `my_memo_master_api/services/RevisionSession.service.js` | Revalidation des créneaux, cohérence des statuts et transaction de confirmation |
| `my_memo_master_api/helpers/badges/zone.js` | Réutilisé tel quel pour le fuseau (à déplacer ensuite vers `helpers/timezone.js`) |
| `my_memo_master_api/helpers/planning/availability.js` | Normalisation/fusion/soustraction des intervalles |
| `my_memo_master_api/helpers/planning/priority.js` | Cadences, garde-fou de retard et tri déterministe |
| `my_memo_master_api/helpers/planning/forecast.js` | Projection temporaire et compteurs de besoins |
| `my_memo_master_api/helpers/planning/estimate.js` | Estimation du temps à partir de l'historique |
| `my_memo_master_api/validators/Planning.validators.js` (existe) | Étendre : paramètre `timeZone`, contrat de confirmation |
| `my_memo_master_api/models/StudyPreference.model.js` | Préférences enrichies (phase suivante) |
| `my_memo_master_api/models/RevisionSession.model.js` | Origine, statut/liaison d'exécution si nécessaire |
| `my_memo_master_front/src/stores/planning.js` | Aperçu, confirmation, erreurs, rechargement |
| `my_memo_master_front/src/components/calendar/CalendarProposalModalComponent.vue` | Explications, conflits, réglages, sélection |
| `my_memo_master_api/test/bdd/study.planner.test.js` | Régression et nouveaux scénarios |
| `my_memo_master_api/test/helpers/planning/` | Tests unitaires purs à créer |
| `diagrams/calendar_rules.md` | Aligner les règles historiques avec les évolutions adoptées |

## 11. Modèle de données et contrat API

### 11.1. Préserver les entités existantes

- `StudyPreference` : préférences de l'utilisateur, unique par `userId`.
- `RevisionSession` : source unique de séance prévue et de tâche personnelle. `idSystem` et `idTest` sont déjà des FK optionnelles.
- `LeitnerCard` : source de vérité de la date de rappel ; le planificateur ne la modifie pas.
- `AdaptiveRevisionRun` : exécution d'un parcours guidé, rattachée à un créneau par `revisionSessionId` (une exécution active ou en pause par utilisateur et créneau).
- `LeitnerReviewSession` : historique de pratique ; `completed` indique une session menée jusqu'à la dernière carte due selon la documentation du modèle.
- `EventOccurrence`, `CalendarEvent`, `Deadline` : cours, événements et échéances.

### 11.2. États de séance proposés

`isDone` reste disponible pour compatibilité pendant une migration. Éviter deux sources de vérité contradictoires : définir un champ canonique de statut ou une relation d'exécution, puis dériver `isDone` en lecture si nécessaire.

```mermaid
stateDiagram-v2
    [*] --> Proposed
    Proposed --> Planned: Confirmation
    Proposed --> Discarded: Annulation
    Planned --> InProgress: Lancement
    Planned --> Missed: Créneau passé sans pratique liée
    Planned --> Cancelled: Annulation explicite
    InProgress --> Completed: Objectif terminé
    InProgress --> Partial: Arrêt anticipé
    Missed --> Cancelled: Abandon
    Partial --> Completed: Reprise liée et objectif atteint
```

`Proposed` et `Discarded` sont des états de prévisualisation, pas nécessairement des lignes persistées. `Missed` peut être dérivé plutôt que stocké, si la définition est stable. Une séance partielle peut représenter un travail utile sans valider tous ses objectifs. Le planificateur ne doit pas assimiler un statut `Completed` manuel à une modification des cartes : seul le moteur Leitner fait évoluer leur état.

Le service actuel `validateMatchingSessions` marque toutes les séances correspondantes du jour comme faites, sauf celles dont un parcours guidé est ouvert (C-07.07). Si l'on permet plusieurs séances sur un même système le même jour, il faudra lier précisément la pratique à une séance identifiée ou définir une règle d'allocation de couverture ; une seule révision ne doit pas automatiquement terminer plusieurs objectifs distincts. **Ce cas est déjà atteignable** : le planificateur propose une seconde séance du même système le même jour s'il reste au moins 5 cartes (A17). Deux options : valider uniquement la séance la plus proche de l'heure de la pratique, ou interdire les secondes séances du même système tant que cette règle n'est pas posée.

### 11.3. Champs à envisager (non existants sauf mention)

| Entité | Champ proposé | Utilité |
|---|---|---|
| ~~`StudyPreference.timeZone`~~ | *inutile* | Lire `UserGamificationSettings.timezone` (voir §8.2) |
| `StudyPreference` | `weeklyAvailability` | Plages multiples par jour |
| `StudyPreference` | `maxDailyMinutes`, `breakMinutes` | Charge et pauses |
| Disponibilité exceptionnelle | `userId`, date, plages / indisponibilité | Vacances et exceptions |
| `RevisionSession` | `source` (`manual`, `planner`) | Distinguer origine, sans autoriser l'écrasement automatique |
| `RevisionSession` | `estimatedCards`, `estimatedMinutes` | Comparaison prévu/réalisé |
| `RevisionSession` | `status` ou état dérivé | Suivi d'exécution ; à dériver de `isDone`, de la date et du parcours lié (pas de colonne avant le lot C) |
| Liaison pratique–séance | `revisionSessionId` (**existe** sur `AdaptiveRevisionRun`) ; manque pour le mode libre | Attribution non ambiguë |
| Confirmation | `userId`, `idempotencyKey`, empreinte du contenu | Retry sûr |

Ajouter uniquement les champs nécessaires au lot en cours. Les projections de cartes ne nécessitent pas une nouvelle table dans un premier temps. Les contraintes d'exclusivité entre `idSystem` et `idTest` doivent être alignées sur les usages existants avant d'être renforcées ; une activité composite du parcours guidé demandera éventuellement un autre type de cible.

### 11.4. Routes actuelles

| Méthode et route | Fonction |
|---|---|
| `GET /planning/load?days=14` | Charge de révision par jour |
| `GET /planning/priorities` | Priorités en retard, du jour, à venir |
| `GET /planning/preferences` | Préférences ou défauts |
| `PUT /planning/preferences` | Enregistrement des préférences |
| `POST /revision-sessions` | Création d'une séance (utilisée une fois par proposition cochée) ; aucune route de lot |
| `GET /planning/proposals?date=YYYY-MM-DD&time=HH:mm` | Calcul sans création |

Les routes sont montées dans le routeur versionné existant et utilisent le middleware d'authentification. Le contrôleur renvoie actuellement un objet `{ message, data }`.

### 11.5. Enrichissement de l'aperçu

Conserver les champs existants `proposals`, `unplacedCards`, `deferredCards` pour compatibilité. Ajouter progressivement des identifiants de proposition, des raisons, des estimations et des diagnostics précis.

Exemple cible (contenu de `data`, fictif) :

```json
{
  "planId": "opaque-preview-id",
  "generatedAt": "2026-12-03T16:00:00Z",
  "timeZone": "Europe/Paris",
  "horizonDays": 7,
  "proposals": [
    {
      "proposalId": "p1",
      "date": "2026-12-03",
      "startTime": "18:00",
      "endTime": "18:25",
      "idSystem": 42,
      "name": "Mathématiques",
      "cards": 45,
      "estimatedMinutes": 25,
      "exam": {"name": "DS d'analyse", "dueDate": "2026-12-04", "dueTime": "09:00"},
      "reasonCodes": ["EXAM_SOON", "LOW_MASTERY"],
      "coverageType": "estimated"
    }
  ],
  "unplacedCards": 12,
  "deferredCards": 3,
  "diagnostics": [
    {"reason": "NO_FEASIBLE_SLOT", "count": 12, "unit": "cards"},
    {"reason": "CADENCE_DEFERRED", "count": 3, "unit": "cards"}
  ],
  "warnings": []
}
```

Les identifiants et dates d'exemple ne correspondent pas à des données réelles. Un `planId` peut référencer un aperçu temporaire côté serveur ou un jeton signé à durée limitée, lié à l'utilisateur. Il ne garantit pas que le calendrier reste inchangé. Si l'aperçu est stocké, prévoir expiration et purge ; si signé, borner sa taille et vérifier intégrité et expiration.

### 11.6. Confirmation atomique (livrée le 09/12/2026)

**Implémentation, écarts avec la proposition ci-dessous.** `planId` est un jeton signé (HMAC dérivé de `AUTH_JWT_SECRET`, valable 1 h, lié à l'utilisateur) qui porte les propositions : aucun aperçu n'est stocké. La table `PlanConfirmation` porte l'idempotence (clé unique par utilisateur, empreinte du contenu, séances créées ; purge à 7 jours au fil de l'eau). Le verrou est une file en mémoire par utilisateur plus `pg_advisory_xact_lock` sous PostgreSQL ; la création manuelle de séances passe par le même verrou. La revalidation couvre système possédé, créneau non passé (fuseau enregistré seulement), disponibilités, plafond du jour, séances, cours et chevauchement entre séances choisies ; un conflit donne `409` + `conflicts`. Restent hors périmètre : un verrou commun avec les calendriers de groupe, et la revalidation de la fraîcheur pédagogique (cartes encore dues). Détail : `.agents/DECISIONS.md`, entrée du 2026-12-09.

**Proposition d'origine (v0.1).**

Ajouter `POST /planning/confirm` (nom proposé) pour confirmer un sous-ensemble des propositions au lieu de créer une séance à la fois depuis la modal.

```json
{
  "planId": "opaque-preview-id",
  "selectedProposalIds": ["p1"],
  "idempotencyKey": "client-generated-unique-key"
}
```

Comportement recommandé :

1. Authentifier et résoudre l'utilisateur à partir de la session, jamais du corps transmis.
2. Vérifier la validité et l'appartenance de l'aperçu, des cibles et des choix.
3. Ouvrir une transaction et sérialiser les créations concurrentes pertinentes pour l'utilisateur (ex. verrou transactionnel partagé par les écritures de séances).
4. Relire les occupations et préférences actuelles ; détecter les changements pertinents du calendrier de groupe, avec stratégie de verrouillage/version cohérente entre lecteurs et écrivains. Le verrou utilisateur seul ne protège pas contre l'écriture d'un événement de groupe.
5. Revalider durée, droits, chevauchements, plafonds, heure présente, et éventuellement la fraîcheur pédagogique. Ne pas créer un créneau qui est devenu invalide.
6. Créer toutes les séances choisies et enregistrer l'idempotence dans la même transaction.
7. Retourner les séances enregistrées ; lors d'un retry identique, retourner le résultat antérieur. Un même identifiant de retry avec contenu différent doit être refusé.

Choix proposé : confirmation tout-ou-rien pour une première version. Si un créneau n'est plus possible, répondre `409 Conflict` avec le diagnostic et laisser l'utilisateur recalculer ou sélectionner les séances valides. Une confirmation partielle reste possible ultérieurement, à condition d'être explicite dans le contrat et l'interface.

Codes attendus : `200/201` selon convention existante, `400` entrée invalide, `401` non authentifié, `403/404` selon politique de non-divulgation, `409` conflit/aperçu obsolète, `500` erreur interne. La création manuelle et la modification des séances doivent respecter les mêmes invariants de calendrier lorsqu'ils s'appliquent.

### 11.7. Sécurité, données personnelles et performances

- Contrôle d'accès à chaque système/test et chaque créneau ; ne pas exposer les données d'un autre étudiant.
- Requêtes groupées par IDs autorisés ; examiner le coût des scans de cartes et de l'historique. Une ressource partagée ne doit jamais provoquer l'utilisation de la progression d'un autre utilisateur.
- Borner horizon, taille du lot et fréquence de calcul ; mesurer la charge avant d'ajouter un cache.
- Injecter l'horloge et garder les opérations de calcul indépendantes de Sequelize pour les tests.
- Limiter la télémétrie aux données nécessaires ; ne pas enregistrer les contenus de cartes dans les logs de planification.
- Les préférences et les séances individuelles restent privées par défaut. Les calendriers de classe alimentent les contraintes sans rendre visibles les plannings privés aux enseignants.
- L'échec d'une source de priorité pédagogique peut permettre un calcul dégradé signalé ; l'échec d'une source d'occupation indispensable doit empêcher une confirmation non vérifiée.

## 12. Tests et critères d'acceptation

### 12.1. Stratégie

Les tests BDD existants couvrent notamment les valeurs par défaut, l'authentification, les conflits avec les cours, les examens proches, la limite de séances, la vitesse observée, la maîtrise et les besoins non placés. Conserver ces régressions lorsque leurs attentes restent cohérentes avec les règles approuvées. Les fichiers `test/bdd/study.planner.test.js`, `test/bdd/studyPlanner.test.js` et `test/services/Planning.service.test.js` ont été lus pour identifier ces scénarios ; aucun résultat d'exécution n'est revendiqué. Plusieurs cas du tableau ci-dessous existent déjà (marqués « déjà couvert »).

Ajouter des tests unitaires des fonctions pures, des tests d'intégration API/BDD et des scénarios front. Utiliser une horloge fixe et un fuseau explicite, et ne jamais dépendre de la date de la machine exécutant les tests.

### 12.2. Tests unitaires proposés

| ID | Cas | Attendu |
|---|---|---|
| U01 | 0 carte, système vide | Aucun besoin ; maîtrise non renseignée côté UI |
| U02 | Maîtrise exactement à 1/3 et 2/3 | Classe de cadence conforme aux bornes |
| U03 | Gros paquet maîtrisé, quelques cartes en retard individuel au-delà du garde-fou | Éligible malgré le seuil minimum de cartes (le petit paquet est déjà couvert) |
| U04 | Carte jamais revue, âge fiable | Ancienneté conservée entre deux calculs |
| U05 | Aucune session historique | Vitesse par défaut |
| U06 | Durées nulles, cartes nulles | Exclues de l'estimation |
| U07 | Historique extrême | Estimation robuste bornée |
| U08 | Historique système suffisant | Estimateur spécifique préféré |
| U09 | Occupations imbriquées et chevauchantes | Fusion correcte des intervalles |
| U10 | Deux intervalles contigus | Pas de conflit sans pause imposée |
| U11 | Pause de 10 min imposée | Espacement minimal respecté |
| U12 | Plage trop courte | Aucun créneau invalide |
| U13 | Créneau plus court que durée max, mais suffisant | Lot réduit si autorisé |
| U14 | Heure actuelle à 18:07 | Aucun créneau avant maintenant |
| U15 | Carte due après le début du créneau | Exclue sauf mode anticipé explicite |
| U16 | Examen à 09:00, séance 18:00 le même jour | Pas de séance étiquetée préparation à cet examen |
| U17 | Échéance sans heure | Borne conservatrice explicite |
| U18 | Deux examens d'une même matière | La prochaine échéance utile est choisie |
| U19 | Deux candidats strictement égaux | Ordre stable et reproductible |
| U20 | Séance passée non réalisée | Ne déclenche ni couverture ni cadence de pratique *(déjà couvert en BDD ; à dupliquer en test pur après extraction)* |
| U21 | Séance terminée, cartes déjà actualisées | Pas de seconde déduction fictive *(déjà couvert en BDD)* |
| U22 | Projection de rappel | Aucun changement de `next_review_at` réel |
| U23 | Besoin impossible à placer | Diagnostic distinct d'un report de cadence |
| U24 | Fuseau et rappel proche de minuit | Jour local exact |
| U25 | Changement d'heure | Heure inexistante/ambiguë traitée selon la règle |
| U26 | Plafond de minutes et de séances | Aucun dépassement |
| U27 | Préférences par jour et exception datée | Exception prioritaire ; autres jours inchangés |
| U28 | Aucun créneau avant une échéance | Besoin critique non placé, pas de fausse couverture |
| U29 | Deux séances du même système le même jour puis une session Leitner complète | Une seule séance validée (règle de A17) |
| U30 | Examen passé, second examen de la même matière dans la fenêtre | Le second est retenu pour les créneaux suivants |

Invariants utiles pour des tests génératifs : aucune proposition hors disponibilité ; aucun chevauchement interdit ; durée positive ; plafonds respectés ; sortie déterministe à données et horloge identiques ; aucun effet de bord sur les entrées ; chaque besoin réel compté au plus une fois parmi les catégories finales de couverture ou de report.

### 12.3. Intégration API et base de données

| ID | Scénario | Attendu |
|---|---|---|
| I01 | `GET /planning/proposals` | Réponse valide, aucune écriture de séance ou de carte |
| I02 | Utilisateur non connecté | `401` |
| I03 | Identifiant de proposition d'un autre utilisateur | Refus sans fuite d'information |
| I04 | Étudiant sans groupe | Plan calculable à partir de ses données personnelles |
| I05 | Cours d'un autre groupe | Non pris en compte |
| I06 | Cours ajouté après aperçu | Confirmation en conflit, zéro écriture en mode atomique |
| I07 | Double confirmation simultanée | Une seule création par intention |
| I08 | Retry après timeout | Même résultat, aucun doublon |
| I09 | Deuxième écriture du lot échoue | Rollback complet |
| I10 | Données d'occupation indisponibles | Pas de confirmation non vérifiée |
| I11 | Préférences historiques après migration | Comportement inchangé ou conversion documentée |
| I12 | Séance partielle et plusieurs séances du même système | Validation de la bonne séance uniquement selon le contrat d'exécution |
| I13 | Ressource partagée non autorisée ou accès retiré | Exclusion au calcul et refus à la confirmation |
| I14 | Écriture manuelle concurrente | Invariant de non-chevauchement conservé selon la politique retenue |

### 12.4. Front et E2E

| ID | Parcours | Attendu |
|---|---|---|
| E01 | Ouvrir la modal, consulter, annuler | Aucun événement créé |
| E02 | Désélectionner la moitié des propositions | Seules les séances cochées sont confirmées |
| E03 | Modifier les disponibilités et recalculer | Nouveau plan cohérent ; choix précédents réinitialisés clairement |
| E04 | Plan partiel et raisons | Compteurs et explications lisibles |
| E05 | Échec API | Message d'erreur, pas de faux plan vide |
| E06 | Conflit à la confirmation | Interface de correction ou recalcul, pas de succès trompeur |
| E07 | Confirmation réussie | Même séance visible dans calendrier et to-do, sans doublon |
| E08 | Lancer le Leitner depuis une séance | Historique réel mis à jour et état correct |
| E09 | Navigation clavier et lecteur d'écran | Focus, cases et messages accessibles |
| E10 | Écran mobile | Consultation, sélection et validation possibles sans débordement |

### 12.5. Critères d'acceptation de la première livraison fiabilisée

- [x] Générer des propositions sur sept jours en un clic. *(existant)*
- [ ] Respecter toutes les contraintes horaires et les droits.
- [x] Ne jamais modifier les cartes Leitner à la génération ou à la confirmation. *(vérifié à la lecture : `getProposals` n'écrit rien, la création ne touche que `RevisionSession`)*
- [x] Ne pas considérer une séance manquée comme une révision réalisée. *(A01, corrigé)*
- [x] Ne pas compter deux fois la pratique terminée et le créneau qui lui correspond. *(A02, corrigé ; reste A17 pour deux séances d'un même système)*
- [ ] Ne pas proposer de préparation après la borne connue de l'échéance.
- [ ] Permettre de sélectionner et confirmer les propositions sans doublon.
- [ ] Gérer les conflits de calendrier apparus après le calcul.
- [ ] Distinguer absence de besoin, absence de créneau, report volontaire et erreur.
- [ ] Avoir des tests automatisés de régression réussis avant merge.

## 13. Évaluation et KPI

### 13.1. Indicateurs opérationnels

| Indicateur | Définition | Interprétation |
|---|---|---|
| Temps de génération | Latence entre demande et réponse, p50/p95 | Qualité technique |
| Taux de confirmation | Aperçus ayant au moins une séance confirmée / aperçus non vides | Valeur perçue, avec limites liées aux recalculs |
| Taux de sélection | Propositions confirmées / proposées | Acceptabilité des propositions |
| Taux de réalisation | Séances confirmées arrivées à terme et effectuées / séances confirmées arrivées à terme, hors annulations explicites | Faisabilité et engagement |
| Taux de manque de créneau | Besoins réels sans créneau / besoins réels à placer | Capacité insuffisante |
| Retard des rappels | Distribution des écarts entre date due et pratique réelle | Qualité du placement |
| Erreur de durée | Écart entre durée estimée et durée active observée, sur activités appariées | Calibration |
| Conflits et doublons | Nombre de conflits invalides persistés et de créations dupliquées | Invariant technique, cible zéro |
| Charge par jour | Minutes réservées et réalisées, distributions | Soutenabilité |

Ne pas diviser par zéro ; indiquer la période, le nombre d'utilisateurs et l'unité d'analyse. Dédupliquer les aperçus/recalculs selon une convention de mesure ; ne pas interpréter une projection comme une réalisation. Les événements pédagogiques appariés doivent être fiables pour mesurer la durée.

### 13.2. Indicateurs pédagogiques et tests utilisateurs

Observer le taux de rappel réussi sur des cartes comparables, la régularité des séances et le sentiment d'organisation. Ces mesures ne démontrent pas à elles seules une causalité sur les notes scolaires. Si un pilote compare des groupes, contrôler au minimum la difficulté, le niveau initial, l'usage des outils et les abandons ; utiliser des fenêtres comparables et documenter les biais.

Proposition de pilote : petit groupe volontaire, observation de deux à quatre semaines, comparaison descriptive entre semaine de référence et usage du planificateur, entretiens courts. Recueillir notamment : compréhension des raisons, pertinence des horaires, perception de surcharge, utilité de la replanification. Tester aussi des étudiants sans établissement rattaché et avec de petits paquets.

### 13.3. Cibles initiales à valider

- Zéro conflit de calendrier interdit et zéro doublon sur les tests de concurrence.
- Temps de réponse p95 inférieur à 1 seconde pour un scénario de référence à définir (nombre de cartes, groupes, historique et environnement). Il s'agit d'un objectif d'ingénierie, pas d'une performance mesurée.
- Réduire les reports injustifiés de petits paquets sans augmenter la surcharge ressentie.
- Mesurer la calibration des durées avant de fixer un seuil quantitatif de précision.

## 14. Roadmap et backlog

### 14.1. Ordre de réalisation recommandé

**Lot A — fiabiliser le moteur actuel (P0).** La confusion prévu/réalisé est déjà corrigée (A01, A02). Restent : les bornes des échéances (`dueTime`, examens multiples), le fuseau (en réutilisant celui de la gamification), le chevauchement côté serveur, les séances multiples d'un même système, et la confirmation en lot avec idempotence. Ajouter les tests de non-régression. Ne pas ajouter de solveur ou de microservice.

**Lot B — améliorer l'adaptation et l'expérience (P1).** Garde-fou de retard, raisons, diagnostics, pauses, plages par jour, réestimation et propositions de replanification. Valider sur des utilisateurs pilotes.

**Lot C — interconnecter le parcours guidé et les exercices (P2).** Introduire des besoins pédagogiques génériques et une liaison d'exécution. Ajouter les sources personnelles d'échéances et de disponibilité suivant le besoin produit, et les profils de vacances.

**Lot D — extensions conditionnelles (P3).** Agenda externe, horizons plus longs, optimisation globale si les mesures montrent une limite réelle du glouton.

### 14.2. Backlog proposé pour Odoo / GitHub

Les charges sont des estimations brutes en heures de travail de développement pour une personne connaissant le dépôt, avec tests unitaires locaux inclus dans les tâches d'implémentation. Elles ne constituent ni un engagement ni un devis ; le coût d'intégration dépend des modèles et conventions réellement présents. P0 = fiabilité indispensable, P1 = amélioration prioritaire, P2 = extension, P3 = conditionnel.

| ID | Tâche | Priorité | Dépendances | Charge indicative | Critère de sortie | Écart avec la v0.1 |
|---|---|---|---|---:|---|---|
| SP-01 | Formaliser règles, statuts et invariants ; aligner `diagrams/calendar_rules.md` | P0 | — | 2–3 h | Règles revues | Réduit : le comportement actuel est déjà lisible dans le code |
| SP-02 | Lever l'ambiguïté des séances multiples d'un même système le même jour (A17) | P0 | SP-01 | 3–5 h | U29 vert | **Remplace** « résoudre pratique réelle et séances manquées », déjà livré (A01/A02) |
| SP-03 | Conserver `dueTime`, borner la préparation, choisir le prochain examen d'une matière (A04) | P0 | SP-01 | 4–6 h | U16–U18, U30 verts | Précisé |
| SP-04 | Fuseau et horloge de confiance via `UserGamificationSettings.timezone` et `zone.js` (A05, A15, A16) | P0 | SP-01 | 4–7 h | U14–U15, U24–U25 verts | **Réduit** : pas de nouvelle colonne ni de nouvelle bibliothèque |
| SP-05a | Contrôle de chevauchement dans `RevisionSession.create/update` (A03) | P0 | SP-01 | 4–6 h | I14 vert | **Nouveau** : extrait de SP-05, utile même sans planificateur |
| SP-05b | `POST /planning/confirm` tout-ou-rien, transaction, idempotence simple (clé + contrainte unique) (A11) | P0 | SP-03, SP-04, SP-05a | 6–10 h | I06–I09 verts | **Scindé** : verrouillage fin avec le calendrier de groupe reporté si la revalidation suffit |
| SP-06 | Adapter la modal : confirmation en lot, erreur distincte du plan vide (A13), conflit | P0 | SP-05b | 5–8 h | E01–E03, E05–E07 verts | Inclut A13 |
| SP-07 | Régression API/BDD et recette P0 (après vérification du doublon A18) | P0 | SP-02–SP-06 | 4–6 h | CI verte, critères P0 vérifiés | Légèrement réduit |
| SP-08 | Garde-fou retard individuel, rotation et tri stable (A06) | P1 | SP-03 | 4–7 h | U03–U04, U19 verts | Précisé |
| SP-09 | Diagnostics et explications du planning (A14) | P1 | SP-08 | 4–7 h | E04 vert | — |
| SP-10 | Disponibilités par jour, exceptions, migration | P1 | SP-04 | 8–12 h | U27, I11 verts | — |
| SP-11 | Pauses, plafond de minutes, lots réduits | P1 | SP-10 | 5–8 h | U11–U13, U26 verts | La pause par défaut passerait de 0 à 10 min : revoir les tests existants |
| SP-12 | Estimation robuste par système (A09) | P1 | SP-04 | 5–8 h | U05–U08 verts | Ne dépend plus de SP-02 |
| SP-13 | Replanification explicite et conflits | P1 | SP-05b, SP-09, SP-11 | 5–9 h | Séances validées protégées | — |
| SP-16 | Pilote et instrumentation minimale (à mutualiser avec `docs/PROTOCOLE_PILOTE_ARE.md`) | P1 | SP-07, SP-09 | 3–5 h | KPI définis, rapport de pilote | **Réduit** : un protocole de pilote ARE existe déjà |
| SP-14 | Aligner planificateur et parcours guidé (budget du parcours = durée du créneau, bouton de lancement depuis la proposition confirmée, mode libre) | P2 | SP-02, SP-05b | 3–5 h | E08 vert | **Fortement réduit** : liaison séance ↔ parcours déjà livrée (C-07.04 à C-07.08) |
| SP-15 | Besoins d'exercices et échéances associées | P2 | SP-14 | 10–16 h | Activité entraînement planifiable | — |

Totaux indicatifs des tâches listées, sans marge : P0 32–51 h ; P1 34–56 h ; P2 13–21 h ; **total 79–128 h** (92–151 h en v0.1). Les tâches P3, la durée calendaire du pilote, d'éventuelles retouches du parcours guidé et l'intégration complète d'un calendrier personnel ou externe ne sont pas incluses. Ajouter une réserve de risque après estimation technique détaillée.

**Ordre conseillé pour attaquer le code :** SP-03 → SP-04 → SP-02 → SP-05a → SP-05b → SP-06 → SP-07. SP-03 et SP-04 sont les plus rentables (corrections ciblées, déjà préparées par `dueTime` et `zone.js`). SP-05a bénéficie même aux séances créées à la main.

### 14.3. Stratégie Git

- Travailler dans des branches courtes issues de `dev` (au 09/12/2026, `dev_back_calendar` est identique à `dev`).
- Une PR par ensemble cohérent de règles et tests ; préférer les corrections P0 avant les enrichissements.
- Vérifier le diff contre `dev` au moment de créer chaque PR. Le 09/12/2026, `git log dev..HEAD` est vide : aucun commit d'écart, ce qui n'exclut pas une évolution ultérieure.
- Intégrer dans `dev` après revue, migrations contrôlées et CI verte ; promouvoir vers `main` selon la procédure existante.
- Mettre à jour `diagrams/calendar_rules.md` et ce document lorsque les choix sont validés.

Aucune issue, PR, tâche Odoo ou modification Git n'a été créée à ce stade.

## 15. Risques et décisions ouvertes

### 15.1. Registre des risques

| Risque | Gravité | Réduction |
|---|---|---|
| Confusion prévu/réalisé | Haute | Historique réel, liaison d'exécution, tests de double déduction |
| Planning irréaliste et perte de confiance | Haute | Plafonds, pauses, exceptions, diagnostics et estimation calibrée |
| Conflits entre aperçu et validation | Haute | Revalidation, transactions et sérialisation des écritures |
| Retard permanent de certains rappels | Haute | Garde-fou individuel et rotation |
| Dates incorrectes selon le fuseau | Haute | Instants UTC, fuseau IANA, tests DST |
| Ressources ou KPI privés exposés | Haute | Droits côté serveur, minimisation et tests d'isolement |
| Deux séances d'un même système le même jour validées ensemble | Haute | Règle explicite (A17, SP-02) |
| Deux sources de fuseau divergentes | Moyenne | Un seul fuseau, celui de `UserGamificationSettings`, lu par tous les services de planning |
| Prévision confondue avec réussite garantie | Moyenne | Libellés explicites, recalcul à partir du réel |
| Complexité du moteur en hausse | Moyenne | Helpers purs, conventions communes, livraison incrémentale |
| Disponibilités incomplètes | Moyenne | Saisie minimale, avertissements, événements personnels |
| Surinterprétation des indicateurs de maîtrise | Moyenne | Indicateurs complémentaires, validation pédagogique |

### 15.2. Décisions restant à valider

| ID | Sujet | Proposition de départ |
|---|---|---|
| D01 | Horizon initial | 7 jours conservés |
| D02 | Seuil de retard anti-famine | 2 jours, à calibrer selon l'intervalle des cartes |
| D03 | Pause par défaut | 10 min, réglable et désactivable (le code actuel n'impose aucune pause : changement de comportement à tester) |
| D04 | Examen sans heure | Fin de préparation la veille par défaut |
| D05 | Confirmation | Transaction tout-ou-rien et idempotence |
| D06 | Statut des séances manquées | Dérivé du temps et des preuves de pratique ou explicite après analyse |
| D07 | Révision anticipée avant examen | Seulement si le moteur pédagogique permet un mode explicite |
| D08 | Estimateur personnalisé | Historique récent par système si volume suffisant |
| D09 | Séance guidée | Réserver un objectif et adapter les activités lors du lancement |
| D10 | Calendriers personnels | Déclarer les occupations et échéances minimales sans établissement |
| D11 | Ressources partagées | Inclure uniquement les ressources autorisées et la progression propre à l'étudiant |
| D12 | Replanification | Suggestions uniquement, pas de déplacement silencieux |
| D13 | Plafond quotidien | Minutes et nombre de séances, avec convention claire sur la pratique hors planning |
| D14 | Source du fuseau | **Validée le 09/12/2026 et appliquée** : `UserGamificationSettings.timezone` et `helpers/badges/zone.js`, pas de champ dans `StudyPreference` |
| D15 | Séances multiples d'un même système le même jour | **Option 1 retenue le 09/12/2026 : ne rien changer pour l'instant** (une session terminée couvre toutes les cartes dues) ; à rouvrir si un cas faux est constaté en usage |
| D16 | Confirmation en lot | **Option C retenue et livrée le 09/12/2026** : aperçu signé, table d'idempotence, verrou par utilisateur, revalidation complète, tout ou rien |

### 15.3. Conclusion

Le planificateur est une évolution naturelle du module d'organisation. Il ne crée pas une nouvelle méthode de mémorisation : il exploite les besoins issus des méthodes existantes pour réserver des créneaux de travail utiles, soutenables et modifiables. La priorité est de fiabiliser cette boucle : **besoin réel → proposition → confirmation → pratique réelle → nouveau calcul**.

## 16. Références

### 16.1. Code source analysé

Dépôt local, branche `dev` (identique à `dev_back_calendar`), relu le 09/12/2026 ; la v0.1 avait été rédigée à partir de la branche [dev_back_calendar](https://github.com/entrezunfredici/MyMemoMaster/tree/dev_back_calendar) consultée le 02/12/2026. Les liens de branche peuvent évoluer. La comparaison `dev...dev_back_calendar` précédemment consultée renvoyait la révision commune `668fa6f0dc545c0df59cab6b4155fc6d61187f6d`.

- [StudyPlanner.service.js](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_api/services/StudyPlanner.service.js)
- [Planning.service.js](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_api/services/Planning.service.js)
- [Planning.controller.js](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_api/controllers/Planning.controller.js)
- [Planning.routes.js](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_api/routes/Planning.routes.js)
- [StudyPreference.model.js](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_api/models/StudyPreference.model.js)
- [RevisionSession.model.js](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_api/models/RevisionSession.model.js)
- [RevisionSession.service.js](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_api/services/RevisionSession.service.js)
- [LeitnerReviewSession.model.js](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_api/models/LeitnerReviewSession.model.js)
- [HolidaySchedule.model.js](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_api/models/HolidaySchedule.model.js)
- [Store planning](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_front/src/stores/planning.js)
- [CalendarProposalModalComponent.vue](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_front/src/components/calendar/CalendarProposalModalComponent.vue)
- [Tests BDD study.planner.test.js](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_api/test/bdd/study.planner.test.js)
- [Tests Planning.service.test.js](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/my_memo_master_api/test/services/Planning.service.test.js)
- [Règles métier du calendrier](https://github.com/entrezunfredici/MyMemoMaster/blob/dev_back_calendar/diagrams/calendar_rules.md)

### 16.2. Documents de cadrage MyMemoMaster

- `7_User_stories_MyMemoMaster_v1.1.docx` : US-03 (rappel espacé), US-07 (échéances), US-10 (synchronisation), US-11 (séances et to-do), US-12 (maîtrise et progression).
- `15_Estimation_Charge_completee.docx` : les documents de charge et le découpage M-03 servent de contexte de projet ; le backlog SP de ce document est une nouvelle estimation distincte.
- `8_Liste_fonctionnalites_MyMemoMaster_v1.1.docx` : M-01, M-03, M-04, M-06.
- `3_Analyse_du_besoin.docx` : centralisation de la révision, de la planification et du suivi.
- `diagrams/MyMemoMaster_Adaptive_Revision_Engine.md` : spécification du parcours guidé (ARE), disponible dans le dépôt ; `docs/PROTOCOLE_PILOTE_ARE.md` pour le protocole de pilote ; `.agents/CHANGELOG_AGENT.md` (lignes « Révision adaptative » et « RevisionSession ») pour l'état livré.

### 16.3. Sources scientifiques consultées

- **[S1]** Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). *Distributed practice in verbal recall tasks: A review and quantitative synthesis*. Psychological Bulletin, 132(3), 354–380. [DOI](https://doi.org/10.1037/0033-2909.132.3.354) ; [PubMed](https://pubmed.ncbi.nlm.nih.gov/16719566/).
- **[S2]** Roediger, H. L. III, & Karpicke, J. D. (2006). *Test-enhanced learning: Taking memory tests improves long-term retention*. Psychological Science, 17(3), 249–255. [DOI](https://doi.org/10.1111/j.1467-9280.2006.01693.x) ; [PubMed](https://pubmed.ncbi.nlm.nih.gov/16507066/).
- **[S3]** Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J., & Willingham, D. T. (2013). *Improving Students’ Learning With Effective Learning Techniques: Promising Directions From Cognitive and Educational Psychology*. Psychological Science in the Public Interest, 14(1), 4–58. [DOI](https://doi.org/10.1177/1529100612453266) ; [Synthèse APS](https://www.psychologicalscience.org/publications/journals/pspi/learning-techniques.html).

Ces sources étayent les principes de rappel actif et d'espacement, pas l'efficacité mesurée du planificateur MyMemoMaster. Les règles produit, estimations et contrats proposés dans ce document doivent être validés indépendamment.

---

*Fin de la spécification v0.2.*
