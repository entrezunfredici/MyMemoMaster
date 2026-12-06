# Vidéos de démonstration — Jury RNCP

> Document de travail : liste des vidéos prévues et plan séquence de chacune.
> Les libellés d'écran cités (boutons, onglets) viennent du manuel d'utilisation et des routes du front : **à confirmer à l'écran au moment du tournage**.

---

## 1. Vue d'ensemble

| # | Vidéo | Public visé dans la vidéo | Durée cible | Ordre de visionnage |
|---|-------|---------------------------|-------------|---------------------|
| 1 | Parcours guidé de création | Étudiant | 6 min | 1 |
| 2 | Parcours guidé de révision (ARE) | Étudiant | 5 min | 2 |
| 3 | Suivi et gamification | Étudiant | 4 min | 3 |
| 4 | Établissement, enseignants et administration | Enseignant, gérant, admin | 5 min | 4 |

**Total : environ 20 minutes.** Le jury regarde rarement davantage ; le reste se traite à l'oral.

### Fil rouge

Un seul étudiant fictif et une seule matière suivent les vidéos 1 à 3, pour que le jury reconnaisse les données d'une vidéo à l'autre. La vidéo 4 réutilise la même classe et la même matière côté enseignant.

- Étudiant : **Léa** (deux comptes de démo : un vierge pour la vidéo 1, un rempli pour les vidéos 2 à 4 — voir §7)
- Matière : **à choisir une fois pour toutes** (une matière avec des formules, pour montrer KaTeX, ex. physique-chimie ou mathématiques)
- Enseignant : **M. Martin** (compte de démo)
- Gérant d'établissement : compte de démo
- Administrateur plateforme : compte de démo

### Règles de tournage communes

- Résolution fixe (1920×1080), zoom navigateur à 110 % ou 125 % pour la lisibilité.
- Données **seedées** avant chaque prise (voir §7) : jamais de base vide, jamais de vraies données personnelles.
- Une voix off posée, sans lire l'écran : dire **pourquoi** on fait l'action, pas **quoi**.
- Curseur visible, clics non précipités, pas de mouvement de souris inutile.
- Jamais d'attente visible sur un appel IA : couper au montage et signaler « accéléré ».
- Chaque vidéo commence par une carte-titre de 3 secondes et finit par un récapitulatif d'une phrase.

---

> **Les scripts de tournage (actions exactes, valeurs à saisir, voix off rédigée) sont dans `docs/demos/`** : `00-LISEZ-MOI.md` (commande du seeder, comptes, règles) puis un fichier par vidéo. **Ils font foi.** Les tableaux ci-dessous sont le plan initial, écrit avant lecture des écrans : la vidéo 1 y est décrite à tort comme une création libre de contenus, alors qu'elle suit le « Parcours de création guidé » de l'accueil (carte mentale → système de Leitner → exercices → séance planifiée).

## 2. Vidéo 1 — Parcours guidé de création (étudiant, ~6 min)

**Message à faire passer** : en quelques minutes, un étudiant transforme un cours en supports de révision de trois sortes, avec de vrais formules, et sans repartir de zéro grâce à la génération assistée par IA.

**Routes concernées** : `/onboarding`, `/flashcards`, `/flashcards/:systemId/cards`, `/exercises`, `/mindmaps`, `/subjects`

**État de départ** : compte Léa connecté, aucun contenu dans la matière choisie, extrait de cours prêt (texte ou image) à coller.

| Séq. | Temps | Écran | Action | Voix off (idée) |
|------|-------|-------|--------|-----------------|
| 1.1 | 0:00–0:20 | Accueil, onboarding (`/onboarding`) | Montrer la liste des premières actions proposées | « À la première connexion, l'application guide l'étudiant vers ses premières actions. » |
| 1.2 | 0:20–1:30 | Flashcards (`/flashcards`) | **Nouveau système** : nom + sujet, validation. Redirection automatique vers la gestion des cartes | « Un système de Leitner est créé avec ses 5 boîtes aux intervalles réels, de 1 à 30 jours. » |
| 1.3 | 1:30–2:30 | Gestion des cartes | Créer 1 carte à la main (réponse libre), puis **génération IA** : coller le cours, lancer, passer par l'écran de validation, accepter 3-4 cartes, en modifier une | « L'IA propose, l'étudiant valide. Chaque réponse de référence reçoit un avertissement de qualité si elle est douteuse. » |
| 1.4 | 2:30–3:15 | Carte avec formule | Saisir une formule avec `$…$`, ouvrir le bouton ƒ (interpréteur) : palette, zone éditable, aperçu KaTeX | « Les formules sont saisies visuellement, stockées en LaTeX, et corrigées par équivalence algébrique. » |
| 1.5 | 3:15–4:30 | Exercices (`/exercises`) | **Nouvel exercice** : nom, sujet, ajouter une question de chaque type (réponse libre, QCM, texte à trous avec `{{0}}`, phrase à remettre en ordre). Montrer aussi la génération IA d'exercices | « Quatre types de questions, corrigés côté serveur. » |
| 1.6 | 4:30–5:30 | Cartes mentales (`/mindmaps`) | Créer une carte, nœud texte (`Maj + clic`), nœud enfant (bouton +), nœud formule, nœud **graphique** y = f(x) avec curseur, une zone colorée. Sauvegarde automatique | « Pour les contenus visuels : schéma, formules et courbes dans le même éditeur. » |
| 1.7 | 5:30–6:00 | Mes contenus par sujet (`/subjects`) | Montrer que système, exercice et carte apparaissent regroupés dans la matière ; recherche globale | « Tout est regroupé par matière, prêt pour la révision. Voir la vidéo suivante. » |

**Points d'attention**
- Faire l'appel IA une seule fois en conditions réelles, pré-enregistrer le reste si la latence est trop longue.
- Si le montage dépasse 7 minutes, sortir la séquence 1.6 (cartes mentales) en vidéo séparée.
- Ne pas détailler les 4 types de questions : en montrer 2 en entier, survoler les 2 autres.

---

## 3. Vidéo 2 — Parcours guidé de révision, ARE (étudiant, ~5 min)

**Message à faire passer** : l'application décide quoi réviser et dans quel ordre, puis guide l'étudiant pas à pas dans une séance, avec un bilan à la fin.

**Routes concernées** : `/calendar`, `/todo`, `/guided-revision/start/:sessionId`, `/guided-revision/:runId`, `/flashcardssession/:systemId`, `/mindmaps?open=`, `/exercises/:id`

**État de départ** : Léa a plusieurs systèmes avec des cartes dues, un exercice, une carte mentale, un examen proche dans une matière, des vacances configurées, **aucune séance planifiée**.

| Séq. | Temps | Écran | Action | Voix off (idée) |
|------|-------|-------|--------|-----------------|
| 2.1 | 0:00–0:25 | Calendrier (`/calendar`), vue Mois | Montrer cours, échéance d'un enseignant, jours de vacances teintés comme les week-ends | « Le calendrier réunit les cours, les échéances de la classe et les vacances de l'établissement. » |
| 2.2 | 0:25–1:30 | Fenêtre **Planifier mes révisions** | Régler les disponibilités, durée maximale et max par jour. Lancer la proposition : séances sur 7 jours, matière avec examen proche en premier. Cocher les séances à garder, valider | « Le plan tient compte de la maîtrise, des examens proches et des disponibilités. Rien n'est ajouté sans validation. » |
| 2.3 | 1:30–2:00 | To-do (`/todo`) ou calendrier | Ouvrir la séance du jour, cliquer **Commencer ma révision** | « Le point d'entrée du parcours guidé est la séance planifiée du jour. » |
| 2.4 | 2:00–2:40 | Écran de préparation (`/guided-revision/start/:sessionId`) | Montrer ce que le parcours propose : cartes, carte mentale, exercice, durée estimée. Lancer | « Le moteur choisit les activités selon ce que l'étudiant sait déjà. » |
| 2.5 | 2:40–3:30 | Bandeau + session de cartes | Faire 3 ou 4 cartes (une réponse juste, une fausse, une reformulée acceptée par la correction sémantique). Montrer le bandeau : Continuer, Passer, Pause, Terminer | « Le bandeau reste visible : l'étudiant garde la main à tout moment. » |
| 2.6 | 3:30–4:00 | Carte mentale ou exercice lié | Le parcours ouvre directement la carte mentale ou l'exercice ; cliquer **Passer** sur une étape | « Les étapes enchaînent les trois types de supports. » |
| 2.7 | 4:00–4:20 | Pause puis reprise | Mettre en pause, montrer l'état, reprendre | « On peut interrompre et reprendre sans perdre la séance. » |
| 2.8 | 4:20–5:00 | Bilan du parcours | Terminer. Montrer le bilan : travail réel effectué, séance validée automatiquement | « La séance n'est validée que si un vrai travail a eu lieu, pas parce qu'on a coché une case. » |

**Points d'attention**
- C'est la vidéo la plus dépendante des données : faire la répétition complète avant de filmer.
- La proposition de séances dépend de la date du jour : régénérer le jeu de démo juste avant le tournage.
- Pour 2.5, préparer à l'avance quelles cartes sont dues et leurs réponses, pour contrôler le résultat.

---

## 4. Vidéo 3 — Suivi et gamification (étudiant, ~4 min)

**Message à faire passer** : l'étudiant voit sa progression réelle et reste motivé sans tricher, parce que les indicateurs reposent sur du temps réellement travaillé.

**Routes concernées** : `/` (accueil), `/kpi`, `/profile/badges`, `/profile`, `/settings`

**État de départ** : Léa avec 3 à 4 semaines d'historique seedé (sessions Leitner, exercices, consultations de cartes mentales), une série en cours, plusieurs badges déjà obtenus et un badge proche de l'être.

| Séq. | Temps | Écran | Action | Voix off (idée) |
|------|-------|-------|--------|-----------------|
| 3.1 | 0:00–0:40 | Accueil | Montrer la flamme de série dans l'en-tête, l'anneau d'objectif quotidien, le **défi du jour**, la carte « Mes succès » | « Dès l'accueil, l'étudiant voit sa série, son objectif et son défi du jour. » |
| 3.2 | 0:40–1:30 | Ma progression (`/kpi`) | Parcourir : régularité, taux de réussite, cartes revues, progression par sujet, temps de révision | « Le temps de révision est mesuré, pas déclaré : exercices, sessions de cartes et consultation des cartes mentales. » |
| 3.3 | 1:30–2:00 | Section « Mes matières » | Niveau par matière | « Chaque matière a son niveau. » |
| 3.4 | 2:00–3:00 | **Action en direct** : terminer une courte session de cartes | Faire une mini-session, voir le message de fin de session, le bonus de première session, la **modale d'obtention de badge** en temps réel | « Gagner un badge se fait pendant la session, pas le lendemain. » |
| 3.5 | 3:00–3:40 | Badges (`/profile/badges`) | Titre, vitrine, calendrier d'activité, détail « Obtenu avec », gel de série | « Le profil gamifié : titre, vitrine et calendrier d'activité. » |
| 3.6 | 3:40–4:00 | Réglages (`/settings`) | Mode zen, consentement de partage des KPI avec l'enseignant | « Tout est désactivable (mode zen), et le partage avec l'enseignant exige un consentement révocable. » |

**Points d'attention**
- Préparer le badge « presque obtenu » pour qu'une seule mini-session le débloque.
- Insister sur le consentement : c'est un point RGPD apprécié du jury.
- Si l'heure du tournage tombe près de 18 h, prévenir le rappel de série (cron 18 h) pour qu'il ne parasite pas la prise.

---

## 5. Vidéo 4 — Établissement, enseignants et administration (~5 min)

**Message à faire passer** : l'outil se déploie dans une structure scolaire avec des rôles distincts, un suivi pédagogique respectueux du consentement, et une modération.

**Routes concernées** : `/classroom` (vues enseignant, établissement, plateforme), `/admin`, `/moderation`, `/auth`

**Comptes** : admin plateforme, gérant d'établissement, enseignant (M. Martin), étudiante Léa.

| Séq. | Temps | Écran | Action | Voix off (idée) |
|------|-------|-------|--------|-----------------|
| 4.1 | 0:00–0:30 | Connexion (`/auth`) | Connexion de l'admin avec le code de double authentification | « Connexion sécurisée : double authentification par code email. » |
| 4.2 | 0:30–1:15 | Administration (`/admin`, vue plateforme) | Compteur d'inscrits, création d'un **établissement**, désignation de son gérant, journal d'audit | « L'administrateur plateforme crée les établissements et désigne leur gérant. » |
| 4.3 | 1:15–2:15 | Vue gérant (`/classroom`) | Créer un groupe classe, inviter enseignants et étudiants, créer un **cours hebdomadaire récurrent** sur un semestre, onglet **Vacances** (zone A/B/C ou planning propre), montrer que les cours ne sont pas créés pendant les vacances | « Un cours hebdomadaire se crée en une fois, en évitant automatiquement les vacances. » |
| 4.4 | 2:15–3:30 | Vue enseignant (`/classroom`) | Créer une **section** avec ressource déposée par glisser-déposer, créer une **échéance** rattachée à une séance du calendrier, assigner un exercice au groupe | « L'enseignant publie ses cours, fixe ses échéances et assigne des exercices. » |
| 4.5 | 3:30–4:15 | Analyse de la classe | Tableau d'analyse par étudiant, alerte « à risque », mise en évidence que seuls les étudiants consentants apparaissent | « Le suivi pédagogique se limite à ce que chaque étudiant a accepté de partager. » |
| 4.6 | 4:15–4:45 | Vue étudiante (rapide) | Léa voit l'échéance dans son calendrier, dépose un rendu, **signale** un contenu | « Côté étudiant, tout se synchronise avec son calendrier. » |
| 4.7 | 4:45–5:15 | Modération (`/moderation`) | File de traitement par priorité, **Examiner**, masquer 30 jours avec motif | « Les signalements sont traités avec un motif obligatoire ; l'auteur et les signalants sont prévenus. » |

**Points d'attention**
- Enchaîner les changements de compte avec des fenêtres de navigation privée préconnectées, pour ne pas filmer de déconnexions.
- Pré-créer un signalement en attente pour 4.7 (sinon la file est vide).
- Si la vidéo dépasse 5 minutes, raccourcir 4.2 (admin plateforme) : c'est le rôle le moins parlant pour le jury.

---

## 6. Éléments à glisser dans la voix off (sans vidéo dédiée)

Ces points comptent pour un jury RNCP mais se montrent mal à l'écran. Une phrase suffit quand le contexte s'y prête, le reste va dans le dossier ou les diapositives.

| Sujet | Où l'évoquer | Source |
|-------|--------------|--------|
| Double authentification, OAuth Google/GitHub/Microsoft | Vidéo 4, séquence 4.1 | CHANGELOG_AGENT |
| Accessibilité RGAA (audit des 106 critères, tests axe-core) | Fin de la vidéo 1 ou 3 | `docs/AUDIT_RGAA.md` |
| Sécurité (audit OWASP, révocation JWT) | Dossier / oral | `docs/SECURITY_AUDIT_OWASP.md` |
| CI/CD, tests, SonarQube | Diapositives | `docs/CICD.png`, `docs/RAPPORT_TESTS_FINAL.md` |
| Export et suppression des données personnelles | Vidéo 3, séquence 3.6 | `/profile`, `/account` |
| Application Android | Dossier | `docs/MOBILE_ANDROID.md` |

---

## 7. Préparation des données (à faire avant chaque tournage)

Le script `my_memo_master_api/scripts/seed-demo.js` crée tout le jeu de démo. Il est **rejouable** : il supprime d'abord les données des comptes de démo (adresses en `@demo.mymemomaster.local`) puis les recrée, avec des dates calculées à partir d'**aujourd'hui**. Relancez-le juste avant chaque prise.

```bash
cd my_memo_master_api
# DEMO_USER_PASSWORD doit être défini (.env ou environnement) : c'est le mot de passe de tous les comptes
npm run seed:demo -- --confirm                       # crée / recrée le jeu de démo
npm run seed:demo -- --confirm --with-today-session  # + une séance planifiée aujourd'hui (plan B vidéo 2)
npm run seed:demo -- --confirm --reset-only          # supprime seulement les données de démo
```

Le script affiche la base visée avant d'agir, exige `--confirm`, et refuse de tourner en production ou préproduction. **Vérifiez la ligne « Base visée »** : si `PG_HOST` est défini dans votre `.env`, il vise ce PostgreSQL.

### Comptes

| Compte | Rôle | Sert dans |
|--------|------|-----------|
| `lea.creation@demo.mymemomaster.local` | Étudiante, **compte vierge** (onboarding non vu, aucun contenu) | Vidéo 1 |
| `lea@demo.mymemomaster.local` | Étudiante, **compte rempli** (voir ci-dessous) | Vidéos 2, 3, 4 (côté étudiant) |
| `martin@demo.mymemomaster.local` | Enseignant, classe « Terminale Spé A — Démo » | Vidéo 4 |
| `gerante@demo.mymemomaster.local` | Gérante de l'établissement « Lycée Démo Jean-Moulin » (rôle 4) | Vidéo 4 |
| `admin@demo.mymemomaster.local` | Administrateur plateforme (rôle 1) | Vidéo 4 |
| `ines`, `karim`, `sarah`, `tom` `@demo.mymemomaster.local` | Autres étudiants de la classe | Vidéo 4 (analyse de classe) |

Les deux comptes de Léa portent le même nom : à l'écran, c'est la même personne, d'abord au début de son usage (vidéo 1), puis après quelques semaines (vidéos 2 et 3).

La double authentification reste **obligatoire** pour l'admin et la gérante (rôles 1 et 4) : prévoir une boîte mail joignable pour la prise 4.1, ou démarrer l'API avec `TWO_FACTOR_DISABLED=true` si vous ne montrez pas cette étape. Elle est désactivée sur les autres comptes.

### Ce que contient le compte de Léa

- 3 systèmes de cartes (**Physique — Mécanique** 24 cartes avec formules, **Maths — Dérivées** 16, **Anglais — Voyage** 12), dont 27 cartes **dues aujourd'hui**.
- 3 exercices personnels avec 7 passages (dont un **3/3**), 2 cartes mentales avec formules et 5 consultations.
- 19 jours d'activité sur ~25 jours : série en cours d'au moins 11 jours (hier et les 10 jours précédents), 1 jour de grâce.
- **92 cartes déjà revues** : le badge « 100 cartes revues » se débloque après **8 cartes** de plus. C'est la mini-session de la séquence 3.4 : prévoir au moins 8 cartes.
- Badges déjà obtenus : Premier élan, 7 jours de suite, Premier pas, Score parfait, Première révision.
- Disponibilités préréglées (lun-ven, 17h-20h, séances de 25 min, 2 par jour) ; **aucune séance planifiée** (la séquence 2.2 la génère).
- Un **DS de physique dans 6 jours** (la matière passe en tête de la proposition), un devoir dans ~3 jours, des cours le mardi et le jeudi, des **vacances du J+12 au J+19** (jours teintés dans le calendrier).

### Ce que contient la classe (vidéo 4)

- Enseignant : une section de cours, un contrôle passé, le DS à venir, 2 échéances.
- Analyse de classe : Inès (régulière, 4/4), Karim (irrégulier), Tom (peu actif, 1/4 : **« à risque »**), Sarah (**ne partage pas** ses KPI : elle n'apparaît pas), Léa.
- Un **signalement en attente** (motif « droits d'auteur » sur une ressource) pour la séquence 4.7.

### Fichier pour la génération IA (vidéo 1)

`my_memo_master_api/seeds/demo/cours-physique-forces.txt` : un extrait de cours (lois de Newton, poids, énergie cinétique) à coller dans la fenêtre de génération de cartes ou d'exercices.

### Précautions

- Environnement de tournage : dev ou préprod, pas la production, avec le service IA joignable.
- **Relancer le script après chaque prise** de la vidéo 1 ou 2 : ce qui est créé ou fait pendant la prise (cartes, séance du jour, parcours) est supprimé avec les données de démo.
- Plan B de la vidéo 2 si la proposition de séances n'est pas exploitable à l'heure du tournage (ex. soirée) : relancer avec `--with-today-session`, ou utiliser le bouton « Réviser maintenant » de l'accueil, qui crée la séance du jour à la volée quand des cartes sont dues.

---

## 8. Avancement

| # | Vidéo | Plan | Données | Répétition | Tournage | Montage |
|---|-------|------|---------|------------|----------|---------|
| 1 | Création | Fait | Fait (`seed:demo`) | À faire | À faire | À faire |
| 2 | Révision (ARE) | Fait | Fait (`seed:demo`) | À faire | À faire | À faire |
| 3 | Suivi et gamification | Fait | Fait (`seed:demo`) | À faire | À faire | À faire |
| 4 | Établissement | Fait | Fait (`seed:demo`) | À faire | À faire | À faire |

Le seeder a été exécuté sur une base SQLite jetable (création, relance, `--reset-only`) mais **pas encore sur la base de tournage** ni vérifié à l'écran : la répétition de chaque vidéo servira de recette.
