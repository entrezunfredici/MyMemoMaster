# MyMemoMaster — Whiteboard pédagogique et collaboratif

**Version du document :** 1.0 — cadrage fonctionnel et technique prévisionnel  
**Date :** 11 décembre 2026  
**Projet :** MyMemoMaster  
**Statut :** proposition de spécification et de roadmap, à valider avant implémentation  
**Public :** équipe de développement, enseignants pilotes, établissements

> Le Whiteboard est un espace de création, de présentation et de collaboration pédagogique sur un canevas virtuellement infini. Il relie le cours aux activités de révision, sans imposer de méthode d'enseignement.

## Sommaire

1. [Vision et objectifs](#1-vision-et-objectifs)
2. [Utilisateurs et usages](#2-utilisateurs-et-usages)
3. [Gestion des whiteboards](#3-gestion-des-whiteboards)
4. [Canevas et ergonomie](#4-canevas-et-ergonomie)
5. [Catalogue des objets](#5-catalogue-des-objets)
6. [Interactivité et intégrations pédagogiques](#6-interactivité-et-intégrations-pédagogiques)
7. [Partage, droits et confidentialité](#7-partage-droits-et-confidentialité)
8. [Sessions et collaboration](#8-sessions-et-collaboration)
9. [Sauvegarde, historique et exports](#9-sauvegarde-historique-et-exports)
10. [Architecture technique](#10-architecture-technique)
11. [Modèle de données](#11-modèle-de-données)
12. [Contrats REST et temps réel](#12-contrats-rest-et-temps-réel)
13. [Exigences non fonctionnelles](#13-exigences-non-fonctionnelles)
14. [Roadmap et estimation](#14-roadmap-et-estimation)
15. [Backlog et user stories](#15-backlog-et-user-stories)
16. [Tests et critères de recette](#16-tests-et-critères-de-recette)
17. [Risques et arbitrages](#17-risques-et-arbitrages)
18. [Déploiement pilote et modèle économique](#18-déploiement-pilote-et-modèle-économique)
19. [Décisions et références](#19-décisions-et-références)

## 1. Vision et objectifs

MyMemoMaster associe déjà la révision active, les cartes mentales, les systèmes de Leitner, les exercices, l'organisation du travail et le suivi de progression. Le Whiteboard étend cette proposition au déroulement même du cours.

### 1.1 Objectifs

- Permettre à l'enseignant de préparer un cours à l'avance, de le construire en direct ou de combiner les deux approches.
- Remplacer ou compléter un tableau physique ou un support de présentation, selon le choix de l'enseignant.
- Permettre aux étudiants autorisés de modifier simultanément le contenu partagé.
- Conserver les cours et les rendre consultables après la séance, notamment par les absents.
- Faciliter la transition entre compréhension, mémorisation, entraînement et planification des révisions.
- Favoriser l'adoption de MyMemoMaster par les enseignants et les établissements sans alourdir leur travail.

### 1.2 Principes structurants

| Principe | Application |
|---|---|
| Liberté pédagogique | Aucun déroulement ni format de cours obligatoire ; passage libre entre préparation et direct. |
| Liberté spatiale | Canevas virtuellement infini, navigation et zoom indépendants du contenu. |
| Modularité | Objets typés et extensibles ; plusieurs whiteboards par utilisateur. |
| Collaboration | Modifications en temps réel pour les participants autorisés. |
| Contrôle | L'enseignant choisit quels éléments peuvent être modifiés, par qui et à quel moment. |
| Persistance | Sauvegarde durable, récupération, réutilisation et historique. |
| Interconnexion | Exploitation des ressources pédagogiques et de l'interpréteur MyMemoMaster. |
| Accessibilité | Parcours simples, clavier, tactile, stylet et alternatives aux interactions graphiques. |

### 1.3 Parcours pédagogique

```mermaid
flowchart LR
    A[Préparation facultative] --> B[Cours en direct ou présentation]
    B --> C[Contributions autorisées]
    C --> D[Support sauvegardé et partagé]
    D --> E[Notes et synthèses personnelles]
    E --> F[Cartes mentales et Leitner]
    E --> G[Exercices et planification]
    F --> H[Indicateurs de progression]
    G --> H
```

Ces étapes sont des possibilités, et non un processus imposé. Un étudiant peut aussi créer un whiteboard personnel sans enseignant ni session de cours.

## 2. Utilisateurs et usages

| Acteur | Usages principaux |
|---|---|
| Enseignant | Créer et préparer les tableaux, présenter, écrire, gérer les permissions, réutiliser les cours. |
| Étudiant | Consulter, annoter personnellement, collaborer sur les éléments autorisés, récupérer des ressources. |
| Co-enseignant | Préparer et animer un cours conjointement selon les droits accordés. |
| Administrateur établissement | Administrer les groupes et le service, sans accès automatique au contenu privé. |
| Modérateur | Traiter les signalements dans un cadre d'accès limité et traçable. |

Usages envisagés : cours magistral, classe inversée, TD, TP (mesures et graphiques), pédagogie par projet, tutorat, brainstorming, cours à distance, évaluation formative et révision autonome. Le module ne constitue pas à lui seul un service de visioconférence ni un dispositif d'examen sécurisé.

## 3. Gestion des whiteboards

### 3.1 Bibliothèque

- Créer autant de whiteboards indépendants que le permettent les quotas du compte.
- Renommer, rechercher, filtrer, classer par matière, sujet, chapitre, groupe et tags.
- Dupliquer, archiver, restaurer ou supprimer un tableau selon ses droits.
- Consulter les tableaux personnels, partagés avec soi et rattachés à une classe.
- Afficher miniature, propriétaire, dernière modification et état du partage.
- Marquer des favoris et reprendre la dernière position de caméra (préférence personnelle).

### 3.2 Paramètres d'un tableau

Titre, description, matières/sujets, propriétaire, établissement si applicable, groupes destinataires, collaborateurs, fond (blanc, sombre, quadrillé, pointillé), miniature, paramètres de présentation et règles de partage.

Les types « personnel », « pédagogique », « collaboratif », « projet », « exercices » et « modèle » sont des préréglages facultatifs, pas des classes métier incompatibles.

### 3.3 Modèles et instances

L'enseignant peut préparer un modèle et le dupliquer pour plusieurs groupes ou années. Les instances sont indépendantes : les contributions de la classe A ne modifient pas le modèle ni la classe B.

- La duplication copie les objets, zones, calques collectifs et liens internes avec de nouveaux identifiants.
- Les médias peuvent être référencés sans recopier les fichiers, sous réserve de droits indépendants et d'une gestion de leur durée de vie.
- Les annotations privées, participants, historique et anciennes permissions ne sont pas copiés par défaut.
- Les ressources MyMemoMaster liées peuvent être référencées ou copiées selon le mode choisi et les autorisations.
- Aucune mise à jour automatique du modèle vers les instances n'est prévue initialement ; un mécanisme de mise à jour sélective pourra être étudié.

Un même tableau peut également être partagé avec plusieurs classes si le professeur souhaite un espace commun.

## 4. Canevas et ergonomie

### 4.1 Espace virtuellement infini

Le document est un ensemble d'objets positionnés dans un repère logique 2D à coordonnées positives et négatives. La taille de l'écran n'est pas celle du document. La caméra possède une translation et un facteur de zoom. Le canvas réel reste dimensionné à la fenêtre ; aucun bitmap gigantesque n'est créé.

- Panoramique horizontal et vertical (souris, espace + glisser, gestes tactiles).
- Zoom centré sur le pointeur et pincement à deux doigts ; limites de zoom configurables.
- Recentrage sur la sélection, une zone ou tous les objets accessibles.
- Mini-carte, sommaire de zones, signets, liens profonds et recherche textuelle.
- Grille optionnelle, magnétisme, repères, alignement, distribution et guides.
- Sélection simple ou multiple, lasso, déplacement, redimensionnement, rotation, groupement, ordre d'empilement, copier/coller.
- Raccourcis clavier, menu contextuel, annulation/rétablissement et modes sélection/dessin/navigation.
- Prise en charge du stylet (pression si disponible), surligneur, gomme, rejet de paume selon capacités du matériel/navigateur.

Proposition technique : limiter les coordonnées à un intervalle numérique suffisamment large et documenté ; contrôler les tailles et le nombre d'objets pour prévenir les abus. « Infini » désigne l'expérience de navigation et non un stockage illimité.

### 4.2 Zones, calques et groupes

- Une **zone** est un espace nommé servant de chapitre, de section, d'étape de présentation ou d'espace de travail.
- Un **calque** regroupe les objets selon leur usage et leur visibilité : enseignant, collectif, groupe, personnel.
- Un **groupe d'objets** facilite la manipulation géométrique de plusieurs éléments.
- Un objet peut appartenir à un calque et, facultativement, à une zone ; l'appartenance métier ne change pas automatiquement au franchissement d'une bordure.
- Les zones/calques ne sont pas seulement décoratifs : leurs règles d'accès doivent être contrôlées par le serveur.

### 4.3 Interface proposée

```text
┌─────────────────────────────────────────────────────────────┐
│ Bibliothèque | Titre | Sauvegarde | Participants | Partager │
├──────┬──────────────────────────────────────────┬───────────┤
│ Outils│                                          │ Propriétés│
│ Stylo │              Canevas infini              │ Style     │
│ Texte │    [Zone 1]          [Zone 2]            │ Droits    │
│ Image │                                          │ Calques   │
│ ...   │    [Formule]         [Carte mentale]     │ Historique│
├──────┴──────────────────────────────────────────┴───────────┤
│ Annuler / Rétablir | Sommaire | Zoom | Mini-carte | Présenter│
└─────────────────────────────────────────────────────────────┘
```

Sur tablette : barre d'outils flottante et panneaux rétractables. Sur smartphone : consultation, annotations et édition adaptée ; l'édition intensive de grands tableaux sera validée séparément.

## 5. Catalogue des objets

Tous les objets disposent d'un identifiant stable, d'une position, de dimensions, d'un ordre d'affichage, de propriétés spécifiques et de règles d'accès. Certaines actions (rotation, édition interne) peuvent être indisponibles pour un type donné.

| Type | Capacités attendues | Première version cible |
|---|---|---|
| Trait libre | Couleur, épaisseur, opacité, pression, édition/suppression selon droits | WB 0.2 |
| Forme | Rectangle, ellipse, polygone, ligne, remplissage, contour | WB 0.2 |
| Texte | Saisie enrichie, formatage, listes, interpréteur et formules | WB 0.2 |
| Image | Import, redimensionnement, annotation et texte alternatif | WB 0.2 |
| Connecteur | Flèches, points d'ancrage et suivi des objets reliés | WB 0.2 |
| Note adhésive | Texte court, couleur, position | WB 0.2 |
| Carte mentale | Créer, afficher, ouvrir ou intégrer une carte existante ; une ou plusieurs par tableau | WB 1.1 |
| Tableur | Cellules, lignes/colonnes, valeurs, formules simples, import/export CSV | WB 1.2 |
| Vidéo | Lecteur intégré, contrôle de lecture, lien ou fichier autorisé | WB 1.2 |
| PDF | Import, pages sélectionnées, navigation et annotations | WB 1.2 |
| Graphique | Axes, courbes mathématiques, données du tableur | WB 1.2 |
| Code | Bloc de code avec coloration syntaxique, sans exécution arbitraire | WB 1.2 |
| Lien | Navigation vers une zone, une ressource MMM ou une URL autorisée | WB 0.2 / 1.1 |
| Minuteur | Compte à rebours, chronomètre, éventuellement synchronisé | WB 1.2 |
| Exercice | Énoncé, réponse, correction, lien vers une série | WB 2.0 |
| Leitner | Carte question/réponse, lien vers une boîte | WB 2.0 |
| Champ interactif | Nombre, unité, texte, curseur, choix ; sortie utilisable par d'autres objets | WB 2.0 |
| Simulation | Assemblage déclaratif d'objets et calculs ; pas de moteur scientifique universel en V1 | WB 2.0+ |

### 5.1 Interpréteur MyMemoMaster

Réutiliser le format source, les composants de rendu et les capacités de saisie existants dans les limites de leur implémentation réelle. Permettre le texte scientifique, les équations, fractions, matrices, symboles, unités et champs calculés lorsque disponibles. Distinguer affichage d'une formule et évaluation numérique.

Le format brut est conservé pour permettre réédition et export. Aucune exécution JavaScript arbitraire issue du contenu utilisateur. Le rendu HTML et les liens sont filtrés.

### 5.2 Tableur

Commencer par un tableau éditable puis introduire les formules simples, références de cellules, recalcul et graphiques. Les cellules peuvent éventuellement recevoir des permissions plus fines dans une version ultérieure ; le premier contrat de droits concerne le bloc entier.

Éviter de recréer Excel : pas de macros exécutables, de moteur de calcul complet ou de compatibilité XLSX exhaustive dans la première version. Évaluer une bibliothèque compatible Vue, les licences commerciales et les performances avant choix.

### 5.3 Médias et cartes mentales

Les vidéos externes ne doivent pas être téléchargées ou réhébergées automatiquement. Utiliser une liste de fournisseurs autorisés, un lecteur contrôlé et des alternatives accessibles (sous-titres ou transcription lorsque disponibles). Le stockage vidéo natif dépendra des quotas et du coût.

Pour les cartes mentales, prévoir une miniature en dézoom, une vue interactive lorsque sélectionnée et l'ouverture dans l'éditeur existant. Ne pas supposer que l'éditeur actuel est déjà compatible avec l'édition concurrente. La modification d'une ressource liée nécessite également un droit sur cette ressource.

## 6. Interactivité et intégrations pédagogiques

### 6.1 Objets interconnectés

L'utilisateur peut relier des sorties typées d'objets à des entrées d'autres objets. Exemples : une cellule du tableur fournit une valeur à un graphique ; un curseur modifie une grandeur ; une formule calcule un résultat.

Exemple de loi d'Ohm :

```mermaid
flowchart LR
    U[Tension U en V] --> F[Calcul I = U / R]
    R[Résistance R en ohms] --> F
    F --> A[Affichage I en A]
    F --> G[Graphique]
    U --> P[Calcul P = U × I]
    F --> P
```

Pour U = 12 V et R = 6 Ω : I = 2 A et P = 24 W. Si R = 0, afficher une erreur de calcul explicite plutôt qu'une valeur infinie trompeuse.

Proposition : graphe de dépendances orienté, ports typés, recalcul incrémental, validation des unités si le moteur le permet, détection des cycles, limites de profondeur/complexité. Les valeurs personnelles d'un étudiant ne doivent pas modifier la démonstration collective sans action et autorisation explicites.

### 6.2 Ponts avec les autres modules

| Action dans le whiteboard | Résultat envisagé |
|---|---|
| Sélectionner une définition ou formule | Créer une carte de Leitner éditable |
| Sélectionner des notions | Créer une carte mentale ou y ajouter des nœuds |
| Sélectionner une zone | Constituer une fiche personnelle de révision |
| Sélectionner un exercice | Ajouter ou référencer une série d'exercices |
| Sélectionner un chapitre | Planifier une séance de révision |
| Associer une notion à des questions | Exploiter les résultats pour estimer la maîtrise |
| Rattacher le tableau à un événement | Retrouver le support depuis le calendrier, si autorisé |

Les conversions produisent des brouillons modifiables ; elles ne publient pas automatiquement de contenu aux classes. Conserver la provenance (tableau, objet ou version source) si cela est pertinent. Les liens ne confèrent jamais automatiquement de droits sur les ressources privées.

Les indicateurs de maîtrise restent des estimations issues des activités. Les KPI personnels demeurent privés par défaut, indépendants du partage du whiteboard ; le professeur n'accède qu'aux indicateurs qu'il est autorisé à consulter.

### 6.3 Activités en direct

QCM, sondages, questions, exercices, zones de résolution individuelles/collectives, présentation des résultats, demande de contribution et signal de difficulté éventuellement anonyme. Prévoir un mode de réponses privées jusqu'à leur publication pour éviter l'affichage prématuré des réponses d'autrui. L'anonymat éventuel doit être défini clairement (vis-à-vis de la classe, du professeur ou du service).

## 7. Partage, droits et confidentialité

### 7.1 Rôles au niveau du tableau

| Rôle | Droits de base proposés |
|---|---|
| Lecteur | Consulter les éléments visibles ; naviguer et suivre le cours |
| Commentateur | Lecture et commentaires autorisés |
| Contributeur | Ajouter des objets dans les périmètres autorisés, modifier ses contributions selon politique |
| Éditeur | Modifier les objets explicitement autorisés ; autres actions selon les règles |
| Co-administrateur | Gérer le tableau et les permissions dans les limites déléguées |
| Propriétaire | Administrer le tableau et ses partages, sous réserve des limites institutionnelles |

Ces rôles sont des préréglages de capacités, distincts des rôles globaux étudiant/enseignant/administrateur. Un enseignant n'est pas automatiquement propriétaire de tous les tableaux de son établissement.

### 7.2 Granularité et actions

Les permissions sont attribuables à un utilisateur, un groupe classe, un groupe de travail ou l'ensemble des participants autorisés, sur un tableau, un calque, une zone ou un objet. L'enseignant peut sélectionner plusieurs objets et appliquer une règle en lot.

Actions à distinguer : `read`, `comment`, `create`, `edit_content`, `transform`, `delete`, `publish`, `manage_permissions`, `export`, `duplicate`, `present`.

Une autorisation d'édition du texte ne donne pas automatiquement le droit de déplacer ou supprimer l'objet. La modification d'un objet ne confère pas d'accès à son calque personnel ni aux ressources liées.

| Exemple | Lire | Modifier le contenu | Déplacer | Supprimer |
|---|---|---|---|---|
| Énoncé enseignant | Oui | Non | Non | Non |
| Formule de cours | Oui | Non | Non | Non |
| Zone de résolution | Oui | Oui, pour les membres désignés | Selon configuration | Selon configuration |
| Tableur de TP | Oui | Oui | Non | Non |
| Correction non publiée | Non | Non | Non | Non |
| Notes privées d'un étudiant | Propriétaire seulement | Propriétaire | Propriétaire | Propriétaire |

### 7.3 Politique de résolution proposée (à valider par ADR)

1. Authentifier l'acteur, vérifier son appartenance au contexte et l'accès au tableau.
2. Appliquer les limites non contournables : isolement établissement, confidentialité des calques privés, contenus non publiés, restrictions de ressources.
3. Résoudre chaque action à partir des règles spécifiques à l'objet, puis du calque et de la zone, puis des règles du tableau. Pour zone et calque de même niveau, une interdiction explicite prévaut ; à portée égale, une interdiction explicite prévaut sur une autorisation, y compris entre sujet individuel et groupe.
4. Les règles plus spécifiques ne peuvent pas dépasser les capacités maximales déléguées à l'utilisateur. En l'absence de règle ou de capacité autorisée, refuser.
5. `read` effectif est nécessaire pour toute action sur un objet ; `create` est contrôlé sur le périmètre de destination.
6. La création, le déplacement entre périmètres, la duplication et la modification des règles vérifient également les droits de destination et les effets sur la visibilité.

Cette politique est un choix de conception préliminaire : le comportement exact d'héritage sera testé avec des enseignants. Ne pas confondre verrouillage visuel (outil UX) et refus d'autorisation (sécurité).

### 7.4 Partage et révocation

- Partage privé par défaut, avec utilisateurs ou groupes explicitement sélectionnés.
- Liens de partage facultatifs, révocables, expirables et limités en portée ; partage public seulement sur action explicite et si autorisé par la politique de l'établissement.
- Changement de droits applicable aux sessions déjà ouvertes ; retrait des abonnements et des données visibles en mémoire côté client, revalidation des opérations en attente.
- Les objets cachés ne sont pas transmis aux clients non autorisés : filtrer aussi les miniatures, exports, recherches, caches, liens, historiques, médias et résultats dérivés.
- Une révocation ne peut pas effacer de façon fiable les copies ou captures déjà réalisées par un destinataire. Limiter les données locales et informer sur cette limite.
- La copie personnelle ou l'export d'un cours est soumis aux droits accordés et ne contourne pas les contenus masqués.

## 8. Sessions et collaboration

### 8.1 Modes d'usage

Le document existe indépendamment des sessions. Une session facultative rassemble les participants autour du même whiteboard, en classe ou à distance. Le professeur peut commencer une session sur un tableau vide, préparé ou partiellement rempli, puis poursuivre le cours lors d'une autre session.

- Mode présentation plein écran et parcours ordonné de zones.
- Mode suivi : caméra synchronisée avec le présentateur ; navigation libre et retour instantané au présentateur.
- Présence, curseurs, sélections et indications d'édition des autres utilisateurs (désactivables pour limiter les distractions).
- Édition simultanée des objets autorisés, y compris pendant une présentation.
- Demande de contribution, autorisation temporaire, expiration ou révocation en direct.
- Espaces par groupe, contenus verrouillés, dévoilement progressif et gestion des participants.
- Calque personnel visible uniquement par son propriétaire par défaut, sans perturber la présentation collective.

La caméra, les curseurs, les sélections et la présence sont des états éphémères. Les contenus pédagogiques sont des états persistants. Les opérations personnelles sont diffusées exclusivement au propriétaire et à ses appareils autorisés.

### 8.2 Cohérence des modifications

Proposition pour WB 1.0 : serveur autoritatif, opérations typées, versions par objet, identifiants uniques d'opérations, traitement atomique et contrôle d'accès. Les modifications d'objets différents peuvent avancer indépendamment. Pour un même objet, les conflits de version sont détectés et signalés ; les opérations compatibles peuvent être fusionnées suivant leur type, sans écrasement silencieux.

Pour une première version, un verrou d'édition temporaire peut simplifier le texte ou un tableur. Il ne remplace jamais les permissions. Les traits de dessin distincts sont des objets distincts ; les aperçus transitoires sont diffusés à fréquence limitée puis le trait final est persisté.

Yjs (CRDT) est un candidat pour les contenus exigeant une fusion fine, notamment le texte riche ou les cellules. La documentation Yjs souligne que les permissions fines ne peuvent pas être correctement imposées à l'intérieur d'un unique Y.Doc : isoler les documents par périmètre d'accès, authentifier chaque abonnement et ne pas mélanger contenu enseignant privé et données collectives. Voir [FAQ Yjs](https://docs.yjs.dev/api/faq).

## 9. Sauvegarde, historique et exports

- Sauvegarde automatique avec états visibles : en cours, enregistré, hors connexion, erreur, conflit.
- Une modification est « enregistrée » uniquement après confirmation de sa persistance durable côté serveur ; conserver la file locale des opérations non confirmées si nécessaire.
- Récupération des opérations en attente après coupure réseau, déduplication et resynchronisation.
- Annulation/rétablissement des actions personnelles sous réserve de conflits et de droits actuels ; ne pas annuler globalement le travail d'autrui.
- Historique attribué, points de restauration, versions nommées et journal des événements pertinents.
- Restaurer une version crée une nouvelle révision ; ne pas effacer silencieusement les modifications postérieures.
- Mode hors connexion complet ultérieur : mise en cache autorisée, édition locale, résolution explicite des refus et conflits au retour du réseau.
- Export PNG/PDF d'une sélection, d'une zone ou de plusieurs zones ; l'ensemble du tableau utilise les limites du contenu autorisé, avec pagination et limites de résolution. Les vidéos et interactions sont représentées par des aperçus ou liens.
- Replay du cours : reconstruction chronologique des opérations persistantes ; piste audio synchronisée facultative, soumise à un cadre d'autorisation, d'information, de rétention et de suppression.

Les étudiants absents retrouvent le support publié et éventuellement le replay. Ils ne reçoivent pas les données privées ou les corrections encore masquées.

## 10. Architecture technique

### 10.1 Architecture cible

Le module s'intègre à la stack connue du projet (Vue, Pinia, Express, Sequelize, PostgreSQL, déploiement Kubernetes). Les chemins et interfaces exacts seront vérifiés dans la branche `dev` avant implémentation.

```mermaid
flowchart TD
    C[Clients Vue / navigateur] -->|HTTPS| I[Ingress Kubernetes]
    C <-->|WSS / Socket.IO| I
    I --> R[API REST Express]
    I --> W[Serveur Socket.IO]
    R --> S[Services métier Whiteboard]
    W --> S
    S --> A[Autorisations et validation]
    S --> P[(PostgreSQL)]
    S --> O[(Stockage objet)]
    S --> M[Modules pédagogiques existants]
    W -. montée en charge .-> Q[Redis ou adaptateur compatible]
    C --> L[(IndexedDB locale)]
```

L'API et Socket.IO peuvent partager le même processus Node.js au début. Isoler la logique métier des transports REST/Socket.IO ; ne pas créer un microservice supplémentaire tant que le besoin d'exploitation ne le justifie pas.

### 10.2 Choix de technologies

| Brique | Choix proposé | Statut |
|---|---|---|
| Rendu graphique | Konva.js + vue-konva | Candidat principal, POC nécessaire |
| Rendu riche | Composants Vue/DOM HTML | Recommandé pour texte riche, tableur, vidéo et interpréteur |
| État client | Pinia, état graphique local non persistant séparé | Réutilisation envisagée |
| Temps réel | Socket.IO sur WebSocket sécurisé (WSS) | WebSocket validé ; bibliothèque proposée |
| Concurrence | Opérations typées et versions ; Yjs pour certains objets si nécessaire | POC/ADR |
| Métier et REST | Node.js / Express | Réutilisation |
| Persistance | PostgreSQL + Sequelize, JSONB validé | Réutilisation |
| Médias | Stockage objet S3 compatible ou service existant | À valider |
| Cache et reprise locale | IndexedDB | Recommandé, politique de confidentialité à définir |
| Répartition multi-instance | Redis ou autre adaptateur compatible | Ultérieur, après tests |
| Tests | Frameworks existants, Playwright et outil de charge adapté | À confirmer dans le dépôt |

Konva est une bibliothèque de rendu 2D et de manipulation, pas un whiteboard complet. La documentation fournit un exemple de canevas infini avec zoom et déplacement. Les autorisations, la persistance, la navigation et la collaboration restent de la responsabilité du module. Vérifier les licences et versions de toutes les dépendances avant leur introduction.

### 10.3 Rendu hybride Canvas + DOM

- Konva : traits vectoriels, formes, connecteurs, sélections, interactions géométriques et images.
- DOM/Vue : champs de saisie, texte enrichi, interpréteur, éditeurs de tableurs, vidéos et composants pédagogiques.
- Appliquer la même transformation de caméra aux deux couches ; conserver les positions dans le repère du document, jamais en pixels d'écran.
- Privilégier des aperçus statiques en dézoom et activer les widgets lourds seulement lorsqu'ils sont visibles et utiles.
- Concevoir l'ordre d'empilement hybride : plusieurs plans de rendu ou une stratégie explicite de compositing ; un unique overlay HTML ne permet pas une superposition arbitraire avec tous les objets Konva.
- Tester dès le POC le focus clavier, les gestes, la sélection, la rotation, les menus, les exports et l'alignement entre les deux couches.

Convention de caméra simple, sans rotation : `screen = world * zoom + translation`. Pour un zoom centré sur le pointeur, conserver la même coordonnée monde sous le pointeur avant et après le changement de zoom. Convertir les points du stylet dans le repère monde, notamment lors du dessin après un déplacement de caméra.

Les données métier restent indépendantes des nœuds Konva. La sérialisation des nœuds graphiques ne constitue pas le format canonique de sauvegarde.

### 10.4 Organisation des composants (indicative)

```text
my_memo_master_front/
  src/
    features/whiteboard/
      views/             # Bibliothèque, éditeur, lecteur
      components/        # Canvas, toolbar, navigation, permissions
      objects/           # Renderers et éditeurs par type
      composables/       # Caméra, sélection, gestes, synchronisation
      stores/            # Document, session et état UI
      services/          # API REST, Socket.IO, cache local
      schemas/           # Contrats et types
      tests/
my_memo_master_api/
  src/
    modules/whiteboard/
      routes/
      controllers/
      services/
      policies/          # Autorisations centrales
      repositories/
      sockets/
      validators/
      tests/
```

Ce découpage est une suggestion, non un relevé des fichiers réels. Respecter les conventions présentes dans `dev`. Créer une branche `feature/whiteboard` depuis `dev` ; intégrer via PR et tests avant promotion vers `main`. Les évolutions d'infrastructure sont à coordonner avec `dev_devops` selon le workflow réellement utilisé.

### 10.5 Registre des types d'objets

Prévoir un registre extensible associant chaque type à son schéma de données, sa version, sa factory, son renderer, son éditeur, ses commandes autorisées et sa stratégie d'export. Le serveur dispose de schémas de validation et de politiques équivalentes ; il ne fait pas confiance au registre client.

Contrat conceptuel :

```ts
interface WhiteboardObject<T = unknown> {
  id: string;
  whiteboardId: string;
  type: string;
  schemaVersion: number;
  layerId: string;
  zoneId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  version: number;
  style: Record<string, unknown>;
  payload: T;
}
```

`type` doit appartenir à une liste autorisée et `payload` doit correspondre au schéma associé. Les permissions ne font pas partie des champs librement modifiables par une commande de mise à jour générique.

## 11. Modèle de données

### 11.1 Entités prévisionnelles

| Entité | Champs principaux / responsabilité |
|---|---|
| `Whiteboard` | id, owner_id, institution_id nullable, title, description, settings, template_id nullable, timestamps, archived_at |
| `WhiteboardLayer` | id, whiteboard_id, type, owner_id nullable, name, order, visibility |
| `WhiteboardZone` | id, whiteboard_id, name, x, y, width, height, order, parent_id optionnel |
| `WhiteboardObject` | id, whiteboard_id, layer_id, zone_id nullable, type, schema_version, geometry, style JSONB, payload JSONB, version, created_by, timestamps, deleted_at |
| `WhiteboardPermission` | id, scope, target, subject, action, effect, expiration, granted_by |
| `WhiteboardAsset` | id, storage_key, mime_type, bytes, checksum, owner/context, statut |
| `WhiteboardAssetReference` | lien entre ressource média et objet/tableau, selon modèle retenu |
| `WhiteboardObjectLink` | source_object_id, source_port, target_object_id, target_port, type |
| `WhiteboardRevision` | operation_id, whiteboard_id, object_id nullable, author_id, sequence, action, version, payload, timestamp |
| `WhiteboardSnapshot` | whiteboard_id, sequence, storage/payload, schema_version, label, author, timestamp |
| `WhiteboardSession` | id, whiteboard_id, host_id, started_at, ended_at, settings |
| `WhiteboardResourceLink` | whiteboard/object, type de ressource MMM, identifiant cible, mode de liaison |
| `WhiteboardComment` | whiteboard/object/zone, auteur, contenu, statut, timestamps |
| `WhiteboardBookmark` | whiteboard_id, user_id, zone_id nullable, camera, label |

Réutiliser les entités existantes pour utilisateurs, groupes classes, établissements, matières, sujets et ressources pédagogiques. Les noms et types d'identifiants sont indicatifs.

```mermaid
erDiagram
    WHITEBOARD ||--o{ WHITEBOARD_LAYER : contient
    WHITEBOARD ||--o{ WHITEBOARD_ZONE : organise
    WHITEBOARD ||--o{ WHITEBOARD_OBJECT : contient
    WHITEBOARD_LAYER ||--o{ WHITEBOARD_OBJECT : regroupe
    WHITEBOARD_ZONE o|--o{ WHITEBOARD_OBJECT : rattache
    WHITEBOARD ||--o{ WHITEBOARD_PERMISSION : protege
    WHITEBOARD ||--o{ WHITEBOARD_REVISION : journalise
    WHITEBOARD ||--o{ WHITEBOARD_SNAPSHOT : conserve
    WHITEBOARD ||--o{ WHITEBOARD_SESSION : anime
    WHITEBOARD_OBJECT ||--o{ WHITEBOARD_OBJECT_LINK : source
    WHITEBOARD_OBJECT ||--o{ WHITEBOARD_OBJECT_LINK : cible
    WHITEBOARD_OBJECT ||--o{ WHITEBOARD_ASSET_REFERENCE : utilise
    WHITEBOARD_ASSET ||--o{ WHITEBOARD_ASSET_REFERENCE : reference
    WHITEBOARD_OBJECT ||--o{ WHITEBOARD_RESOURCE_LINK : relie
```

### 11.2 Contraintes et index

- Clés étrangères et contraintes empêchant tout rattachement d'un objet à une zone, un calque ou un lien d'un autre tableau.
- Pour les cibles de permissions polymorphes, choisir des FK explicites avec contraintes d'exclusivité ou des tables de permissions spécialisées ; ne pas se contenter d'un identifiant sans intégrité référentielle.
- Unicité de `(whiteboard_id, operation_id)` et de `(whiteboard_id, sequence)` ; versions monotones pour les objets modifiables.
- Index sur propriétaire, établissement, groupe, `whiteboard_id`, calque, zone, type, séquence et dates ; recherche textuelle et index spatial seulement si justifiés par les mesures.
- Contrôler les coordonnées finies, dimensions, tailles de payload, types, références et liens cycliques.
- Gestion transactionnelle des opérations affectant plusieurs objets ; nettoyage des médias orphelins après délai de rétention, pas de suppression si une autre référence existe.
- Versionner les schémas et prévoir des migrations de payload JSONB.

### 11.3 Exemple de contenu (non contractuel)

```json
{
  "id": "object-001",
  "whiteboardId": "board-001",
  "type": "rich_text",
  "schemaVersion": 1,
  "layerId": "teacher-layer",
  "zoneId": "chapter-01",
  "x": -320,
  "y": 160,
  "width": 420,
  "height": 120,
  "rotation": 0,
  "zIndex": 10,
  "version": 3,
  "style": { "fontSize": 24, "color": "#334155" },
  "payload": { "source": "Deuxième loi de Newton : F = ma" }
}
```

Le format de formule est volontairement illustratif : utiliser la syntaxe véritable de l'interpréteur MMM après inspection.

## 12. Contrats REST et temps réel

### 12.1 API REST proposée

Préfixe indicatif `/api/whiteboards` ; appliquer conventions existantes d'authentification, versionnage, pagination et erreur.

| Méthode | Route relative | Responsabilité |
|---|---|---|
| GET / POST | `/` | Lister les tableaux accessibles / créer |
| GET / PATCH / DELETE | `/:id` | Métadonnées / modifier / archiver ou supprimer |
| POST | `/:id/duplicate` | Dupliquer ou instancier un modèle |
| GET | `/:id/state` | État initial filtré et curseur de synchronisation |
| GET | `/:id/objects` | Liste filtrée, éventuellement par zone/viewport |
| POST | `/:id/operations` | Soumettre opérations via REST si prévu |
| GET / POST | `/:id/permissions` | Consulter / accorder des droits |
| PATCH / DELETE | `/:id/permissions/:permissionId` | Modifier / révoquer |
| GET / POST | `/:id/zones` | Lister / créer les zones |
| GET / POST | `/:id/layers` | Lister / créer les calques |
| POST | `/:id/assets` | Initier un upload autorisé |
| GET | `/:id/revisions` | Historique filtré |
| POST | `/:id/snapshots` | Créer un point de restauration |
| POST | `/:id/snapshots/:snapshotId/restore` | Restaurer sous forme de nouvelle révision |
| POST | `/:id/exports` | Demander un export autorisé |
| GET / POST | `/:id/sessions` | Lister / démarrer une session |

Toutes les routes doivent vérifier les droits au niveau de la ressource et les références fournies. Les mutations REST éventuelles et Socket.IO doivent passer par le même service métier, sans double écriture.

### 12.2 Événements Socket.IO proposés

| Événement | Sens | Persistant ? | Rôle |
|---|---|---|---|
| `board:join` / `board:leave` | Client → serveur | Non | Souscription autorisée et départ |
| `board:state` | Serveur → client | Non (projection) | État initial ou resynchronisation |
| `operation:submit` | Client → serveur | Si accepté | Mutation typée |
| `operation:applied` | Serveur → clients autorisés | Révision source | Diffusion après commit |
| `operation:ack` | Serveur → émetteur | Non | Confirmation avec version/identifiant |
| `operation:rejected` | Serveur → émetteur | Non | Refus ou conflit avec code exploitable |
| `permission:changed` | Serveur → clients concernés | Règle persistante | Recalcul des accès / retrait de données |
| `presence:update` | Bidirectionnel | Non | Présence, curseur, sélection |
| `stroke:preview` | Bidirectionnel | Non | Aperçu de trait, réservé aux auteurs autorisés |
| `camera:update` | Serveur → suiveurs | Non | Caméra du présentateur |
| `session:changed` | Serveur → participants | Session source | Ouverture / fermeture / changement de rôle |
| `contribution:request` | Client → serveur → enseignant | Selon besoin | Demande de contribution |
| `board:resync` | Client → serveur | Non | Récupération des modifications manquées |

Les noms, formats et sens exacts sont des propositions. Les actions de gestion de session, de caméra ou de permissions nécessitent des capacités distinctes. Les événements éphémères sont limités en fréquence et filtrés selon les droits ; une sélection ou un aperçu ne doit pas révéler un objet masqué.

### 12.3 Exemple de mutation

```json
{
  "operationId": "4e8e454e-0692-40c5-9a2c-f9614627746b",
  "whiteboardId": "board-001",
  "objectId": "object-001",
  "kind": "object.transform",
  "baseVersion": 3,
  "changes": { "x": -280, "y": 190 }
}
```

Le serveur déduit l'auteur de la session authentifiée et non du payload. Il valide le type de commande et autorise uniquement les champs concernés (`transform` ne modifie ni le contenu ni les permissions).

Réponse conceptuelle :

```json
{
  "operationId": "4e8e454e-0692-40c5-9a2c-f9614627746b",
  "status": "applied",
  "objectVersion": 4,
  "revisionId": "rev-42"
}
```

### 12.4 Cycle d'une opération

```mermaid
sequenceDiagram
    participant E as Étudiant
    participant W as Socket.IO
    participant M as Service métier
    participant DB as PostgreSQL
    participant C as Clients autorisés
    E->>W: operation:submit
    W->>M: identité + commande
    M->>DB: transaction, permissions, version, déduplication
    alt opération autorisée et valide
        DB-->>M: commit objet + révision
        M-->>W: résultat accepté
        W-->>E: confirmation durable
        W-->>C: projection autorisée de la modification
    else refus ou conflit
        M-->>W: erreur contrôlée
        W-->>E: rejet / état autorisé à resynchroniser
    end
```

La mutation, la vérification de version et l'enregistrement de l'opération sont atomiques. Une modification de droits concurrente doit être prise en compte dans la même stratégie de cohérence transactionnelle. Pour les opérations complexes, définir les règles de verrouillage/transaction pour éviter les courses entre révocation et édition.

### 12.5 Livraison, reconnexion et confidentialité

Socket.IO assure l'ordre des messages transmis sur une connexion, mais la livraison par défaut peut perdre des messages. Prévoir :

- Identifiant d'opération stable et confirmation après commit ; nouvelle soumission idempotente en cas de timeout.
- File locale durable pour les opérations non confirmées, avec statut visible.
- État initial associé à un curseur de synchronisation cohérent ; mettre en tampon les événements arrivant pendant le chargement pour éviter une fenêtre de perte.
- Resynchronisation via un état ou un journal filtré, réévaluation des permissions actuelles et rejet explicite des opérations devenues interdites.
- Curseur de synchronisation opaque ou projection adaptée : une séquence globale peut avoir des trous dus aux objets masqués ; ne pas interpréter chaque trou comme une perte de réseau ni divulguer les mutations privées.
- Pour éviter une perte entre commit et diffusion, prévoir un mécanisme de rattrapage depuis les révisions (et outbox transactionnelle si diffusion multi-instance/garanties plus fortes nécessaires).
- Salons Socket.IO pour l'organisation des abonnements, mais pas de diffusion aveugle d'un objet à tout le salon. Filtrer par audience autorisée, ou utiliser des sous-salons contrôlés et révocables.
- En cas de redémarrage, d'échec de reprise automatique ou de changement de droits, revenir à une resynchronisation complète autorisée.

La récupération automatique de connexion Socket.IO ne remplace pas ces règles. Le Redis adapter classique ne prend pas en charge la fonctionnalité Connection State Recovery ; choisir l'adaptateur et les garanties en conséquence. Si le transport long-polling reste activé avec plusieurs instances, prévoir l'affinité de session requise ; vérifier également les timeouts et la configuration de l'Ingress.

## 13. Exigences non fonctionnelles

| Domaine | Exigence / cible initiale proposée |
|---|---|
| Sécurité | Authentification REST/WSS, contrôle des droits sur chaque mutation et chaque projection, validation stricte, protection contre abus et XSS |
| Confidentialité | Cloisonnement par établissement et tableau, notes privées par défaut, pas de transmission de données masquées |
| Performance locale | Écriture sans attente réseau ; objectif proche de 60 images/s sur appareil de référence pour une scène courante, à mesurer |
| Temps réel | Objectif p95 inférieur à 300 ms entre émission et affichage distant sur un scénario réseau de référence ; à mesurer, pas une garantie actuelle |
| Charge pilote | 30 étudiants + 1 enseignant simultanés sur un tableau ; test supplémentaire de plusieurs classes et reconnexions |
| Persistance | Aucune perte d'une opération confirmée lors d'un redémarrage applicatif normal avec base intacte ; stratégie de backup distincte |
| Robustesse | Reconnexion, déduplication, conflits explicites, affichage de l'état de synchronisation |
| Accessibilité | Navigation clavier, focus, contrastes, alternative structurée HTML et descriptions des objets, conformément aux objectifs d'accessibilité du projet |
| Compatibilité | Navigateurs modernes, souris, tactile, stylet ; valider sur matériel réel et TNI |
| Maintenabilité | Contrats versionnés, composants typés, migrations, tests, documentation et monitoring |
| Coûts | Quotas ajustables, mesure du stockage, taille maximale des médias, débit des événements et durée d'historique |

### 13.1 Optimisations

Rendu des objets visibles (culling), miniatures et niveaux de détail, index spatial si nécessaire, simplification des traits compatible avec leur rendu, regroupement des événements à haute fréquence, démontage des vidéos et tableurs hors écran, chargement progressif des médias. Mesurer CPU, mémoire, latence, volumes de messages et écritures PostgreSQL.

Un premier profil de test pourrait utiliser 1 000 objets simples et plusieurs widgets riches ; la cible est à ajuster après le POC selon les appareils de référence. Ne pas promettre un nombre d'objets illimité.

### 13.2 Sécurité et exploitation

- TLS/WSS, contrôle des origines, authentification au handshake et revalidation des sessions expirées/révoquées.
- Contrôle d'accès objet (BOLA), validation des champs et protection contre élévation de privilèges.
- Limites de taille et fréquence par utilisateur, tableau et type de commande ; protection contre opérations/calculs coûteux.
- Médias : contrôle MIME et taille, URLs signées courtes si utilisées, analyse des fichiers selon les risques, prévention SSRF pour imports distants, filtrage des embeds et CSP.
- Journalisation des opérations et changements de droits sans enregistrer inutilement des contenus sensibles ; métriques de connexions, latences, erreurs, backlog et conflits.
- Sauvegardes base + médias cohérentes, tests de restauration et procédures d'incident.
- Limiter rétention et données collectées ; définir les responsabilités de traitement, accès, export et suppression avec les établissements. Audio, suivi et données d'éventuels mineurs nécessitent un cadrage spécifique avant activation.
- Les contenus de cache doivent être isolés par compte ; purger à la déconnexion/révocation lorsque possible, avec limites explicites sur les appareils hors connexion.

## 14. Roadmap et estimation

Les versions WB sont propres au module, indépendantes de la numérotation globale de MyMemoMaster. Les charges reprennent les fourchettes discutées et constituent une estimation préliminaire, pas un engagement de livraison. Un JH correspond à 7 h. Les tests, la sécurité, l'accessibilité et la documentation sont transversaux à chaque lot.

| Version | Objectif et périmètre | Charge (JH) | Dépendances |
|---|---|---:|---|
| WB 0.1 | POC rendu hybride, bibliothèque multi-tableaux, repère infini, zoom/pan, sélection, géométrie, grille, navigation | 5–8 | Socle MMM, choix rendu |
| WB 0.2 | Stylo/gomme/surligneur, formes, texte/interpréteur, images, connecteurs, notes, sauvegarde automatique, undo/redo | 7–12 | WB 0.1, interpréteur, stockage |
| WB 0.3 | Partage groupes/utilisateurs, permissions tableau/zone/calque/objet, verrouillage, publication et masquage | 6–10 | WB 0.2, auth/groupes |
| WB 1.0 | Socket.IO, salons, mutations synchronisées, présence/curseurs, conflits, reconnexion, tests de classe | 10–18 | WB 0.3, protocole et persistance |
| WB 1.1 | Présentation/suivi caméra, zones et sommaire avancés, modèles/instances, calques personnels, cartes mentales, groupes | 8–14 | WB 1.0, modules pédagogiques |
| WB 1.2 | Tableur, vidéos, PDF, graphiques, code, minuteurs, exports | 10–20 | WB 1.1, médias et rendu riche |
| WB 2.0 | Objets interconnectés, moteur de dépendances, activités/QCM/sondages, Leitner et KPI, conversions pédagogiques | 15–30 | WB 1.2, interpréteur et intégrations |
| WB 3.0 | Hors connexion complet, historique avancé/restauration, replay, audio facultatif, IA facultative, optimisation | 15–30 | WB 2.0, journal et retours pilotes |
| **Total** | **Vision complète estimée** | **76–142** | |

Le journal minimal de révisions et la reprise réseau sont nécessaires dès WB 1.0 ; WB 3.0 concerne les interfaces d'historique avancé et le mode hors connexion complet, pas la première protection contre la perte de données.

### 14.1 Jalons et capacité

| Jalon | Charge cumulée | Heures (7 h/JH) | À 10 h/semaine |
|---|---:|---:|---:|
| Prototype graphique (WB 0.1) | 5–8 JH | 35–56 h | 4–6 semaines |
| Tableau individuel sauvegardé (WB 0.2) | 12–20 JH | 84–140 h | 9–14 semaines |
| Partage sécurisé (WB 0.3) | 18–30 JH | 126–210 h | 13–21 semaines |
| MVP collaboratif (WB 1.0) | 28–48 JH | 196–336 h | 20–34 semaines |
| Pédagogie + multimédia (WB 1.2) | 46–82 JH | 322–574 h | 33–58 semaines |
| Vision complète (WB 3.0) | 76–142 JH | 532–994 h | 54–100 semaines |

Durées arrondies à la semaine supérieure, sans interruptions ni maintenance du reste de MMM. Exemple de réserve de risque de 20 % : MVP 235,2–403,2 h, vision complète 638,4–1 192,8 h. Les fonctionnalités complexes (tableur collaboratif, CRDT, offline, rendu hybride riche et simulations) peuvent dépasser substantiellement ces enveloppes. Rechiffrer après le POC.

### 14.2 Priorisation MoSCoW du MVP collaboratif

- **Must :** multi-tableaux, canevas infini, stylet/dessin, texte et formules de base, images, sauvegarde, partage, droits par objet, édition en temps réel, confidentialité, reprise réseau minimale, accessibilité et tests essentiels.
- **Should :** navigation par zones, mini-carte, connecteurs, présence, présentation simple, duplication, annotations personnelles ; anticiper le modèle, livrer progressivement.
- **Could :** tableur, vidéo, PDF, cartes mentales intégrées, exports enrichis, sondages, objets dynamiques et autres intégrations avancées.
- **Won't pour le MVP :** moteur scientifique généraliste, tableur équivalent à Excel, replay audio complet, IA de génération, mode offline complet, remplacement du LMS/ENT ou visioconférence intégrée.

« Won't pour le MVP » n'implique pas l'abandon de la vision à long terme. Les priorités pourront évoluer après validation auprès d'enseignants.

## 15. Backlog et user stories

Épic proposé : `WB — Whiteboard pédagogique et collaboratif`. Identifiants nouveaux, à rapprocher du backlog Odoo réel sans écraser ses tâches existantes.

| ID | User story / résultat attendu | Critère d'acceptation principal | Lot |
|---|---|---|---|
| WB-US-01 | En tant qu'utilisateur, créer plusieurs tableaux | Deux tableaux ont des contenus indépendants et sont retrouvables | 0.1 |
| WB-US-02 | Naviguer librement dans le canevas | Déplacement/zoom sans décalage d'objets ni surface fixe | 0.1 |
| WB-US-03 | Sélectionner et transformer des objets | Manipulations conservées dans le repère monde | 0.1 |
| WB-US-04 | Écrire et dessiner comme au tableau | Stylet/souris, couleur, gomme et sauvegarde des traits | 0.2 |
| WB-US-05 | Insérer texte et formules | Rendu fidèle après rechargement, source rééditable | 0.2 |
| WB-US-06 | Insérer images, formes et liens | Médias validés, transformations persistantes | 0.2 |
| WB-US-07 | Retrouver mon travail sauvegardé | Rechargement sans perte d'opérations confirmées | 0.2 |
| WB-US-08 | Partager un tableau avec une classe ou des absents | Seuls les destinataires autorisés peuvent consulter | 0.3 |
| WB-US-09 | Choisir les objets modifiables par les étudiants | L'élève peut éditer l'exercice mais pas l'énoncé | 0.3 |
| WB-US-10 | Masquer les corrections | Aucun contenu masqué dans réponse REST/socket/export non autorisé | 0.3 |
| WB-US-11 | Modifier les droits pendant le cours | Révocation immédiatement applicable côté serveur | 1.0 |
| WB-US-12 | Collaborer simultanément | Deux clients modifient des objets distincts et convergent | 1.0 |
| WB-US-13 | Reprendre après coupure | Opérations non confirmées rejouées sans duplication ou rejet explicite | 1.0 |
| WB-US-14 | Suivre les participants | Curseurs et présence visibles sans divulgation de contenu privé | 1.0 |
| WB-US-15 | Organiser et présenter un cours | Navigation par zones et suivi caméra facultatif | 1.1 |
| WB-US-16 | Préparer, enseigner en direct ou combiner | Les trois usages possibles dans le même document | 1.0 / 1.1 |
| WB-US-17 | Réutiliser un modèle | Deux instances n'écrasent ni le modèle ni leurs contributions | 1.1 |
| WB-US-18 | Annoter le cours à titre personnel | Notes invisibles aux autres participants | 1.1 |
| WB-US-19 | Intégrer plusieurs cartes mentales | Création/insertion et contrôle des droits de la ressource | 1.1 |
| WB-US-20 | Organiser un travail par groupe | Chaque groupe édite seulement son espace autorisé | 1.1 |
| WB-US-21 | Insérer un tableur | Cellules éditables, formules simples et sauvegarde | 1.2 |
| WB-US-22 | Insérer des vidéos/PDF/graphiques | Consultation, navigation et autorisations respectées | 1.2 |
| WB-US-23 | Exporter ou copier le cours | Seuls les éléments autorisés sont inclus | 1.1 / 1.2 |
| WB-US-24 | Demander une contribution temporaire | Accord/refus, expiration et contrôle de l'enseignant | 1.1 |
| WB-US-25 | Lancer des exercices et sondages | Réponses collectées avec publication contrôlée | 2.0 |
| WB-US-26 | Relier des objets calculables | Recalcul correct et erreurs/cycles traités | 2.0 |
| WB-US-27 | Transformer le cours en ressources de révision | Brouillons éditables de cartes/Leitner/exercices | 2.0 |
| WB-US-28 | Afficher mes niveaux de maîtrise | Indicateurs personnels privés et traçables | 2.0 |
| WB-US-29 | Consulter et restaurer l'historique | Restauration créant une nouvelle révision | 3.0 |
| WB-US-30 | Revoir la construction du cours | Replay fidèle des événements autorisés | 3.0 |
| WB-US-31 | Éditer sans connexion | Reprise après fermeture et traitement des conflits/droits | 3.0 |
| WB-US-32 | Utiliser le tableau au clavier ou au tactile | Parcours essentiels réalisables sans souris | Transversal |

### 15.1 Premières tâches concrètes

1. Inspecter le code `dev` : interpréteur, composants cartes mentales, partage, modèles utilisateurs/groupes, API et stratégie de tests.
2. Créer une ADR de rendu hybride et un prototype Vue Konva dans une branche dédiée.
3. Vérifier zoom/pan, stylet, bloc DOM éditable, superposition, performances et export de principe.
4. Concevoir les schémas d'objet, permissions et opérations avant de figer les migrations.
5. Faire un POC Socket.IO à deux clients : modifications simultanées, révocation, coupure, déduplication.
6. Valider les POC ; réestimer les lots, puis développer WB 0.1 à WB 1.0 par incréments testés.
7. Montrer le prototype à des enseignants et recueillir des retours avant d'étendre le catalogue.

## 16. Tests et critères de recette

### 16.1 Stratégie de tests

| Niveau | Scénarios |
|---|---|
| Unitaires | Transformations caméra, sérialisation, validation payload, résolution ACL, dépendances/calculs, déduplication |
| Intégration API/BDD | CRUD, isolation, transactions, migrations, versions concurrentes, média et export filtrés |
| Intégration Socket.IO | Handshake, join autorisé, propagation, conflits, refus, reconnexion, révocation pendant édition |
| E2E multi-utilisateurs | Contextes navigateur distincts enseignant/étudiants, cours complet, annotations, partage |
| Sécurité | IDOR/BOLA REST/WSS, injection, élévation de droits, fuites via caches/historique/miniatures, abuse de débit |
| Charge | 31 participants, flux de traits/curseurs, plusieurs classes, tempête de reconnexions, CPU/RAM/BDD |
| UX/accessibilité | Clavier, lecteur d'écran, contrastes, tactile, stylet et TNI réels |
| Exploitation | Redémarrage de pod, restauration backup, perte de réseau, migration et rollback |

### 16.2 Scénarios de recette critiques

| ID | Étant donné / Quand | Alors |
|---|---|---|
| T01 | Un enseignant crée A et B puis modifie A | B reste inchangé |
| T02 | L'utilisateur zoome puis dessine | Le trait reste ancré dans les coordonnées correctes |
| T03 | Un étudiant a lecture seule sur un objet et envoie une commande directe | Le serveur refuse ; état et historique métier inchangés |
| T04 | Un étudiant peut éditer le contenu mais pas transformer/supprimer | Seule l'action de contenu autorisée réussit |
| T05 | Deux étudiants modifient des objets distincts | Les deux mutations persistent et tous les clients autorisés convergent |
| T06 | Deux étudiants modifient le même champ avec la même version | Fusion prévue ou conflit explicite ; pas d'écrasement silencieux |
| T07 | Une correction est masquée | Aucun contenu ni média associé accessible aux clients non autorisés |
| T08 | L'enseignant retire un droit durant une session | Les opérations ultérieures sont refusées, les abonnements réévalués |
| T09 | Le réseau coupe après commit mais avant ACK | Le rejeu du même operationId ne crée pas une seconde mutation |
| T10 | Un client manque des événements | Resynchronisation vers l'état autorisé courant, même en présence de trous de visibilité |
| T11 | Un utilisateur d'un autre établissement tente d'accéder au tableau | Accès refusé sans fuite de contenu |
| T12 | Un étudiant annote son calque personnel | Les autres étudiants et le professeur ne reçoivent pas cette annotation privée |
| T13 | Le serveur redémarre après confirmation d'une mutation | Le tableau retrouvé contient la mutation persistée |
| T14 | L'enseignant duplique un modèle pour deux classes | Les données privées et permissions historiques ne sont pas copiées par défaut |
| T15 | Un export est demandé par un lecteur limité | Le fichier ne contient que les éléments autorisés à exporter |
| T16 | Une ressource pédagogique liée est inaccessible | L'intégration ne permet pas de contourner ses droits |
| T17 | Une classe de 30 étudiants rejoint le professeur | Objectifs de charge et latence mesurés ; résultat documenté |
| T18 | Une opération offline n'est plus autorisée après reconnexion | Rejet explicite et possibilité de traiter le brouillon local selon la politique |

### 16.3 Definition of Done

Une story est terminée lorsque ses critères d'acceptation sont vérifiés, ses tests passent, les droits sont vérifiés côté serveur, les données sont validées et migrables, les cas d'erreur sont traités, l'accessibilité pertinente est testée, la documentation est mise à jour et la PR est revue. Une fonctionnalité non stabilisée reste derrière un feature flag si le projet dispose de ce mécanisme ou en introduit un.

## 17. Risques et arbitrages

| Risque | Impact | Réponse proposée |
|---|---|---|
| Complexité du rendu hybride | Élevé | POC avant choix définitif ; niveaux de détail et stratégie d'empilement |
| Conflits et perte d'opérations | Élevé | Versionnage, idempotence, journal durable, reprise et tests concurrents |
| Fuite de contenus masqués/privés | Critique | ACL centrale, filtrage de toutes les projections, tests adversariaux |
| Intégration CRDT incompatible avec ACL | Élevé | Documents isolés par audience et autorisations serveur ; POC dédié |
| Surcharge de PostgreSQL ou du cluster | Élevé | Grouper les écritures utiles, mesurer débit, quotas, tests de classes |
| Coût du stockage multimédia | Élevé | Liens externes autorisés, quotas, rétention, mesures d'usage |
| UX trop complexe pour enseigner en direct | Élevé | Outils de base immédiatement disponibles, tests enseignants réels |
| Dérive vers un clone de Miro/Excel/Moodle | Élevé | Prioriser l'intégration pédagogique et le MVP |
| Indisponibilité réseau en cours | Élevé | État local, sauvegarde des opérations, mode dégradé et reprise |
| Dépendances/licences et migration du format | Moyen à élevé | Inventaire, vérification des licences et versions, format métier indépendant |
| Temps de développement limité | Élevé | Incréments courts, POC, réévaluation des estimations et pilotes précoces |
| Enregistrement audio et données scolaires | Élevé | Fonction facultative, cadrage juridique et confidentialité avant activation |

Arbitrages à réaliser : bibliothèque tableur, intégration exacte de l'interpréteur, stratégie d'empilement DOM/Canvas, politique ACL finale, CRDT ou commandes métier par type, modèle de stockage des médias et rétention, niveau de support mobile/TNI, limites et quotas commerciaux.

## 18. Déploiement pilote et modèle économique

### 18.1 Pilote

Tester le concept auprès d'un petit nombre d'enseignants, idéalement avec des usages différents (cours scientifique, TD, formation professionnelle). Le contact existant avec Move to Learn Academy peut être une piste, sans supposer un engagement ou un besoin déjà validé.

Mesurer : temps de préparation, facilité d'écriture, fiabilité des sessions, taux de réutilisation des tableaux, consultation après cours, fréquence des contributions, incidents et demandes de support. Interroger les enseignants sur leur volonté de poursuivre l'usage, pas seulement sur leur intérêt pour la démonstration. Ne pas déduire d'un usage fréquent une amélioration démontrée des résultats scolaires.

### 18.2 Offre commerciale envisagée (non actée pour le module)

Conserver l'hypothèse actuelle de l'offre étudiant gratuite et de l'offre établissement à 4 €/élève/mois comme point de départ à valider.

| Usage personnel | Usage établissement |
|---|---|
| Whiteboards personnels, révision, annotations | Cours partagés, modèles et groupes classes |
| Partage de base selon quotas | Gestion des participants et permissions pédagogiques avancées |
| Accès aux outils essentiels | Sessions collectives, intégrations, stockage et historique étendus selon contrat |

Les limites doivent être fondées sur les mesures de coûts et les retours du pilote. Ne pas facturer ou promettre des fonctionnalités non livrées. Le modèle économique du whiteboard, y compris les quotas et fonctionnalités gratuites, reste à arbitrer.

## 19. Décisions et références

### 19.1 Décisions issues des échanges

- Plusieurs whiteboards indépendants par utilisateur, dont les enseignants.
- Canevas virtuellement infini, navigation, zoom et objets variés.
- Liberté pédagogique : préparer à l'avance, construire en direct ou mixer les deux.
- Dessin manuscrit, texte et interpréteur, tableur, images, vidéos, cartes mentales et conservation du cours pour les absents.
- Partage en lecture et/ou écriture, avec choix précis des objets modifiables par les étudiants.
- Édition simultanée de l'enseignant et des étudiants autorisés, synchronisée en temps réel via WebSocket.
- Vision enrichie retenue : zones, calques personnels et collectifs, modèles et instances, navigation guidée, objets interactifs, connexions aux modules de révision.
- Roadmap incrémentale : les fonctionnalités peuvent être retenues dans la vision sans être disponibles dans le MVP.

### 19.2 Propositions techniques non encore validées

Konva/vue-konva, Socket.IO, Yjs conditionnel, rendu hybride, modèle de données, contrats d'événements, règles de résolution ACL, stockage S3, quotas, objectifs de performance, fourchettes de charge et nommage des versions. Ils constituent un cadrage pour la discussion, non des décisions d'architecture déjà intégrées au dépôt.

### 19.3 Références projet

- Échanges de cadrage Whiteboard du 11 décembre 2026 : source principale des décisions fonctionnelles.
- `MyMemoMaster2025.pdf` : vision d'intégration entre cartes mentales, Leitner, exercices, interpréteur et groupes classes.
- `1_Description_du_projet_MyMemoMaster_v1.1.docx`, `7_User_stories_MyMemoMaster_v1.1.docx`, `8_Liste_fonctionnalites_MyMemoMaster_v1.1.docx`, `9_Decoupage_MVP_versions_MyMemoMaster_v1.1.docx` : cadrage produit initial.
- `13_Benchmark_architecture_MyMemoMaster.docx`, `14_Veille_Techno.docx` : architecture N-tiers et principes de sécurité/exploitation.
- Dépôt : <https://github.com/entrezunfredici/MyMemoMaster/tree/dev> ; branches `main` et `dev_devops` selon workflow du projet.

### 19.4 Documentation technique (consultée le 11 décembre 2026)

- [Konva — Vue](https://konvajs.org/docs/vue/index.html)
- [Konva — Infinite Canvas](https://konvajs.org/docs/sandbox/Infinite_Canvas.html)
- [Konva — Canvas Editor](https://konvajs.org/docs/sandbox/Canvas_Editor.html)
- [Konva — Free Drawing](https://konvajs.org/docs/sandbox/Free_Drawing.html)
- [Konva — Zoom relative au pointeur](https://konvajs.org/docs/sandbox/Zooming_Relative_To_Pointer.html)
- [Socket.IO — fonctionnement](https://socket.io/docs/v4/how-it-works/)
- [Socket.IO — Rooms](https://socket.io/docs/v4/rooms/)
- [Socket.IO — garanties de livraison](https://socket.io/docs/v4/delivery-guarantees/)
- [Socket.IO — Redis adapter](https://socket.io/docs/v4/redis-adapter/)
- [Yjs — FAQ, notamment les permissions](https://docs.yjs.dev/api/faq)
- [Yjs — mises à jour de documents](https://docs.yjs.dev/api/document-updates)
- [Yjs — mode hors connexion](https://docs.yjs.dev/getting-started/allowing-offline-editing)

### 19.5 Limites du document

Ce cahier des charges ne résulte pas d'un nouvel audit du code des branches Git, ni de tests de charge, ni de retours enseignants recueillis spécifiquement pour le whiteboard. Les contrats, schémas et diagrammes sont conceptuels. Les fonctionnalités existantes à réutiliser doivent être vérifiées dans le code avant développement. Le document ne modifie aucun fichier du dépôt ni aucune tâche Odoo.

**Prochaine étape recommandée :** POC Vue Konva + un bloc Vue riche, puis POC Socket.IO avec permissions par objet et reprise de connexion. Valider l'architecture et ajuster la charge avant d'engager le développement de l'ensemble du module.
