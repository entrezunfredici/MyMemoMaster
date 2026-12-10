# Vidéo 1 — Parcours guidé de création (≈ 6 min)

**Message** : en cinq minutes, un étudiant qui découvre l'application crée une carte mentale, des flashcards, une série d'exercices et planifie sa première révision, guidé pas à pas.

- **Compte** : `lea.creation@demo.mymemomaster.local` (compte vierge)
- **Seeder avant la prise** : `npm run seed:demo -- --confirm`
- **Départ** : navigateur sur la page de connexion `/auth`, déconnecté.
- **Contenu fixe à saisir** (reprendre exactement ces valeurs) :
  - Carte mentale : nom `Forces et mouvement`, matière `Physique-Chimie`, nœuds `Poids` et `Deuxième loi de Newton`
  - Système de cartes : nom `Physique — Mécanique`
  - Carte : question `Quelle est l'expression du poids d'un objet de masse $m$ ?` — réponse `$P = m \times g$`
  - Exercice : titre `Forces et mouvement`
  - Séance : nom `Révision — Forces et mouvement`

La vidéo suit les quatre étapes du bandeau « 🧭 Parcours de création guidé » : carte mentale → système de Leitner et première carte → série d'exercices → séance de révision.

**Préalable : base propre.** Sur la base de développement habituelle, la page Exercices de ce compte « vierge » affiche des exercices existants (sans propriétaire : visibles par tous les comptes) et les listes de matières contiennent des données de test (« TEST-Sujet », « Astronomie »…). Devant un jury, la voix off « elle n'a encore rien » serait contredite par l'écran. **Tourner sur une base de tournage propre** (voir `00-LISEZ-MOI.md`, § « Base de tournage propre »). Contrôle avant la prise : la page Exercices de `lea.creation` est **vide**, et la liste des matières ne contient que `Anglais`, `Mathématiques` et `Physique-Chimie`.

**Réglages d'affichage de cette vidéo** : zoom du navigateur à **110 %**. À 125 %, l'éditeur de carte mentale déborde de l'écran : le nœud central passe en bas et le bandeau du parcours sort de la fenêtre. Si c'est encore le cas à 110 %, passer à **100 % pour la séquence 1.2 uniquement**.

**Champs préremplis** : le parcours reprend la valeur de l'étape précédente (nom du système = nom de la carte, titre de l'exercice = nom de la carte, nom de la séance = nom du système). **Avant chaque saisie, effacer le champ (clic dans le champ, `Ctrl+A`, puis taper).**

---

## Séquence 1.1 — Connexion et accueil [0:00 – 0:40]

| À l'écran | Voix off |
|-----------|----------|
| **(Carte-titre 3 s)** « Créer ses supports de révision » | — |
| Page `/auth`. Saisir l'email `lea.creation@demo.mymemomaster.local` et le mot de passe (hors champ : voir `00-LISEZ-MOI.md`, § « Saisir le mot de passe sans l'afficher »). Valider. | « Voici Léa, étudiante en terminale. Elle vient de créer son compte et n'a encore rien. » |
| **La visite de l'interface démarre toute seule** (premier login ; bulle « Bienvenue », étape 1/15). Un toast vert « Connexion réussie » s'affiche en même temps : **attendre qu'il disparaisse**. La laisser afficher **une seule étape** (2 à 3 secondes) puis la fermer avec la touche **Échap**. | « L'application lui propose d'abord une visite de l'interface, qu'elle peut revoir à tout moment. » |
| Accueil. **Survoler lentement le bouton « 🧭 Parcours de création guidé »** (sous-titre : « Créez pas à pas votre carte mentale, vos flashcards, vos exercices et planifiez vos révisions. ») | « Mais l'essentiel est ici : un parcours guidé qui l'accompagne de son premier contenu jusqu'à sa première révision. » |
| **Cliquer sur « Parcours de création guidé ».** | « Quatre étapes, un bandeau qui reste visible pendant tout le parcours. » |

## Séquence 1.2 — Étape 1/4 : la carte mentale [0:40 – 2:00]

Le bandeau affiche « Étape 1/4 — Créez votre carte mentale » et mène à la page `/mindmaps`.

| À l'écran | Voix off |
|-----------|----------|
| Page Mindmaps : le clic sur le bouton du parcours a ouvert directement cette page, avec le bandeau « Étape 1/4 » (pas de bouton « Aller à la page de l'étape → »). Cliquer sur **« + Nouvelle carte »**. | « Première étape : la carte mentale, pour organiser le chapitre. » |
| Fenêtre « Nouvelle carte mentale » : champ **Nom** → saisir `Forces et mouvement`. Champ **Matière** : **présélectionnée sur une autre matière, il faut la changer** → choisir `Physique-Chimie`. Cliquer **« Créer »**. | « Elle choisit un nom et une matière. La matière sera reprise automatiquement aux étapes suivantes. » |
| L'éditeur s'ouvre avec le nœud central. **Cliquer sur le petit rond « + » à droite du nœud central** (peu visible : geste lent) : un nœud enfant apparaît, titré « Nouvel item ». | « Elle ajoute ses idées une par une, autour du thème central. » |
| **Renommer le nœud** : un nœud a deux zones, un **titre** et un **contenu**, tous deux « Nouvel item ». **Double-clic sur le TITRE** (pas au centre du nœud, qui édite le contenu), `Ctrl+A`, saisir `Poids`, cliquer ailleurs. Puis **double-clic sur le contenu**, `Ctrl+A`, `Suppr`, cliquer ailleurs : le contenu affiche « Double-clic pour ajouter… ». | « Chaque idée a un titre, et au besoin un contenu détaillé. » |
| Répéter pour le second nœud : **« + »** sur le nœud central (il peut se trouver sous la flèche du premier lien, mais reste cliquable), renommer le titre en `Deuxième loi de Newton`, vider le contenu. *(Option : un troisième nœud `Énergie cinétique`.)* | « Au moins deux nœuds sont demandés pour valider l'étape. » |
| Cliquer **« Sauvegarder »** (barre d'actions de l'éditeur). **Aucune fenêtre ne s'ouvre** : le toast « Carte sauvegardée. » et la mention « Sauvegardé ✓ » apparaissent. | « Elle enregistre sa carte. » |
| **Le bandeau passe à « ✅ C'est fait ! Vous pouvez passer à la suite. »** Le laisser lisible 2 secondes. Cliquer **« Étape suivante → »**. | « Le parcours détecte que l'étape est faite et débloque la suivante. » |

**Vérifier** : si « Étape suivante → » reste grisé, il manque un nœud (minimum 2 autour du centre) ou la carte n'est pas sauvegardée.

## Séquence 1.3 — Étape 2/4 : le système de Leitner et sa première carte [2:00 – 3:15]

La page `/flashcards` s'ouvre ; le bandeau dit « Étape 2/4 — Créez votre système de Leitner et sa première flashcard ».

| À l'écran | Voix off |
|-----------|----------|
| Cliquer **« + Nouveau système »**. | « Deuxième étape : les flashcards, qui servent à mémoriser durablement. » |
| Fenêtre de création : le champ **Nom du système** est **prérempli avec le nom de la carte** (« Forces et mouvement ») : clic dans le champ, `Ctrl+A`, saisir `Physique — Mécanique`. Montrer que **Sujet** est déjà `Physique-Chimie` et que **Carte mentale liée** est déjà la carte qu'elle vient de créer. Cliquer **« Créer »**. | « La matière et la carte mentale sont déjà sélectionnées : tout reste relié. Le système est créé avec ses cinq boîtes, de un à trente jours. » |
| La page « cartes » du système s'ouvre (boîtes B1 à B5 : 1, 3, 7, 14, 30 jours). Le bandeau dit « Votre système est créé. Ajoutez maintenant au moins une carte. » Cliquer **« + Ajouter une carte »**. | « Il ne reste qu'à écrire sa première carte. » |
| Fenêtre de carte : laisser **Type de question** sur **« Ouverte »** (l'autre choix est « QCM »). **Question** → `Quelle est l'expression du poids d'un objet de masse $m$ ?` **Réponse correcte** → `$P = m \times g$`. **Laisser l'aperçu des formules et le badge « Bonne qualité » visibles 3 secondes** (ils s'affichent avant l'enregistrement). *(Option : montrer le champ « Nœud de la carte mentale (optionnel) » qui relie la carte au nœud « Poids ».)* Cliquer **« Ajouter »**. Le message « ✓ Carte enregistrée — réponse créée. » apparaît, avec le toast « Carte ajoutée avec succès ». | « Les formules s'écrivent entre dollars et s'affichent en direct. Pour les réponses libres, c'est le sens qui est jugé : une reformulation correcte est acceptée. » |
| **La fenêtre reste ouverte** (boutons « Ajouter une autre carte » et « Fermer ») : cliquer **« Fermer »**. Le bandeau passe à « ✅ C'est fait ! ». Cliquer **« Étape suivante → »**. | — |

## Séquence 1.4 — Étape 3/4 : la série d'exercices [3:15 – 4:30]

La page `/exercises` s'ouvre ; le bandeau dit « Étape 3/4 — Créez une série d'exercices ».

| À l'écran | Voix off |
|-----------|----------|
| Cliquer **« + Créer un exercice »**. | « Troisième étape : s'entraîner avec une série d'exercices. » |
| Fenêtre de création : le **Titre de l'exercice** est **prérempli** (« Forces et mouvement », repris de la carte) et le **Sujet** est déjà `Physique-Chimie` : **les montrer tels quels, ne rien retaper**. | « Encore une fois, tout est prérempli : le titre et la matière viennent de l'étape précédente. » |
| **Une « Question 1 » (Question ouverte) existe déjà dans le formulaire** : la remplir d'abord, sans cliquer sur « + Ajouter une question ». **Énoncé** → `Quelle est l'unité du poids ?`. **Réponse attendue** → `Le newton (N)`. | « Quatre types de questions sont possibles. D'abord une question ouverte, corrigée par le sens de la réponse. » |
| Cliquer **« + Ajouter une question »**. **Type** : `QCM (choix multiple)`. **Énoncé** → `Le poids dépend-il du lieu ?`. Options : `Oui` (**cocher le bouton « correcte » à gauche de l'option**), `Non`. | « Ensuite un QCM, corrigé de façon exacte. » |
| Cliquer **« + Ajouter une question »**. **Type** : `Texte à trou`. **Énoncé** (obligatoire : sans lui, « Créer l'exercice » est refusé) → `Complétez la phrase.`. **Texte avec trous** → `Le poids est une {{0}} dirigée vers le {{1}} de la Terre.` Les champs « Trou 0 » et « Trou 1 » apparaissent : `force` et `centre`. | « Un texte à trous… » |
| *(Ouvrir la liste déroulante « Type » pour montrer « Phrase à constituer », sans la remplir : choisir ensuite de nouveau un type déjà rempli, ou ne pas ajouter cette question.)* Faire défiler jusqu'en bas du formulaire et cliquer **« Créer l'exercice »**. Le toast « Exercice créé avec succès ! » apparaît. | « … et une phrase à remettre en ordre. Toutes les corrections se font côté serveur. » |
| Bandeau « ✅ C'est fait ! ». Cliquer **« Étape suivante → »**. | — |

**Vérifier** : le texte à trous doit contenir `{{0}}` et `{{1}}` exactement (accolades doubles, numérotation à partir de 0). Ne pas laisser de question vide dans le formulaire.

## Séquence 1.5 — Étape 4/4 : planifier la révision [4:30 – 5:15]

La page `/calendar` s'ouvre ; le bandeau dit « Étape 4/4 — Planifiez vos révisions ».

| À l'écran | Voix off |
|-----------|----------|
| Cliquer sur le bouton **« + »** (« Nouvelle séance de révision »). | « Dernière étape : réserver un créneau dans le calendrier. Réviser régulièrement compte plus que réviser longtemps. » |
| Fenêtre « Nouvelle séance » : le **Nom** est **prérempli avec le nom du système** (« Physique — Mécanique ») : clic dans le champ, `Ctrl+A`, saisir `Révision — Forces et mouvement`. **Date** → **aujourd'hui**. **Début** → `18:00`, **Fin** → `18:30`. Montrer que **Système de Leitner lié** est déjà `Physique — Mécanique`. Cliquer **« Créer la séance »**. | « La séance est reliée à son système de cartes. C'est ce lien qui permettra à l'application de guider la révision. » |
| La séance apparaît dans le calendrier. | — |

## Séquence 1.6 — Récapitulatif et passage à la révision [5:15 – 6:00]

| À l'écran | Voix off |
|-----------|----------|
| Le bandeau affiche « ✅ C'est fait ! » : cliquer **« Terminer le parcours 🎉 »** (c'est le libellé de « Étape suivante → » à la dernière étape). Le bandeau affiche alors **« 🎉 Bravo, parcours terminé ! »** avec les quatre lignes cochées : carte mentale, système de Leitner avec sa première flashcard, série d'exercices, séance de révision planifiée. **Laisser 4 secondes à l'écran.** | « En quelques minutes, Léa a un contenu complet : une carte, des cartes de mémorisation, des exercices, et un créneau réservé. » |
| Cliquer **« Commencer mes révisions »**. | « Et la suite est tout aussi guidée. » |
| L'écran « Parcours de révision guidé » s'affiche (nom de la séance, date et heure, « Cartes : Physique — Mécanique », durée « Prévu au calendrier : 30 min », case « C'est un nouveau chapitre pour moi »). **Il n'y a pas de ligne « Exercices : … »** : la séance créée dans le calendrier n'est liée qu'à un système de cartes, pas à un exercice. **S'arrêter là** : ne pas cliquer sur « Commencer ma révision ». | « L'application choisira elle-même la meilleure activité à chaque étape, selon les résultats et le temps disponible. C'est l'objet de la prochaine vidéo. » |
| **(Carte de fin)** « Suite : le parcours de révision guidé » | — |

---

## Séquence bonus (hors durée, à tourner à part) — Génération assistée par IA

À monter seulement si la vidéo dure moins de 5 min 30. Même compte, après la séquence 1.3 (page « cartes » du système).

1. Dans la page « cartes », cliquer **« ✨ Générer par IA »**. La fenêtre « Générer des cartes par IA » propose : Coller du texte / Importer un PDF, Matière (préremplie), « Nombre de cartes souhaité » (8 par défaut), type de cartes (Question ouverte / QCM / Les deux). Coller le contenu de `my_memo_master_api/seeds/demo/cours-physique-forces.txt` et lancer.
2. La génération de 8 cartes prend **moins de 10 secondes** : la couper au montage n'est sans doute pas nécessaire. **Quota : 10 générations par jour et par compte** ; la répétition en consomme au moins une, ne pas multiplier les prises.
3. Écran « Cartes proposées (8) » : **les 8 cartes sont cochées par défaut** (« 8 acceptées », bouton « Tout accepter (8) »). **Décocher** les cartes en trop pour n'en garder que 3 ou 4, et **modifier une carte** avec le crayon. Montrer les badges **« Bonne qualité »** et **« À vérifier »** (par exemple : « Une expression ressemble à une formule non balisée en $…$/LaTeX »).

Voix off : « Pour aller plus vite, l'étudiant peut coller son cours : l'IA propose des cartes, et c'est lui qui valide. Chaque réponse de référence est évaluée, et signalée si elle paraît douteuse. »

## Après la prise

Relancer `npm run seed:demo -- --confirm` : tout ce que Léa a créé est supprimé.
