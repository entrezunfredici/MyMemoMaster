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

---

## Séquence 1.1 — Connexion et accueil [0:00 – 0:40]

| À l'écran | Voix off |
|-----------|----------|
| **(Carte-titre 3 s)** « Créer ses supports de révision » | — |
| Page `/auth`. Saisir l'email `lea.creation@demo.mymemomaster.local` et le mot de passe (hors champ). Valider. | « Voici Léa, étudiante en terminale. Elle vient de créer son compte et n'a encore rien. » |
| **La visite de l'interface démarre toute seule** (premier login). La laisser afficher **une seule étape** (2 à 3 secondes) puis la fermer (croix ou touche Échap). ⚠ à confirmer à l'écran | « L'application lui propose d'abord une visite de l'interface, qu'elle peut revoir à tout moment. » |
| Accueil. **Survoler lentement le bouton « 🧭 Parcours de création guidé »** (sous-titre : « Créez pas à pas votre carte mentale, vos flashcards, vos exercices et planifiez vos révisions. ») | « Mais l'essentiel est ici : un parcours guidé qui l'accompagne de son premier contenu jusqu'à sa première révision. » |
| **Cliquer sur « Parcours de création guidé ».** | « Quatre étapes, un bandeau qui reste visible pendant tout le parcours. » |

## Séquence 1.2 — Étape 1/4 : la carte mentale [0:40 – 2:00]

Le bandeau affiche « Étape 1/4 — Créez votre carte mentale » et mène à la page `/mindmaps`.

| À l'écran | Voix off |
|-----------|----------|
| Page Mindmaps. Si le bandeau propose « Aller à la page de l'étape → », cliquer dessus. Cliquer sur **« + Nouvelle carte »**. | « Première étape : la carte mentale, pour organiser le chapitre. » |
| Fenêtre « Nouvelle carte mentale » : champ **Nom** → saisir `Forces et mouvement`. Champ **Matière** → choisir `Physique-Chimie`. Cliquer **« Créer »**. | « Elle choisit un nom et une matière. La matière sera reprise automatiquement aux étapes suivantes. » |
| L'éditeur s'ouvre avec le nœud central. **Cliquer sur le bouton « + » du nœud central** : un nœud enfant apparaît. **Double-clic** dessus (« Double-clic pour saisir… »), saisir `Poids`, valider (clic ailleurs). | « Elle ajoute ses idées une par une, autour du thème central. » |
| Répéter : **« + »** sur le nœud central, double-clic, saisir `Deuxième loi de Newton`. *(Option : un troisième nœud `Énergie cinétique`.)* | « Au moins deux nœuds sont demandés pour valider l'étape. » |
| Cliquer **« Sauvegarder »** (barre d'actions de l'éditeur). Si la fenêtre « Enregistrer la carte mentale » apparaît, vérifier Nom et Matière, cliquer **« Valider »**. ⚠ à confirmer à l'écran | « Elle enregistre sa carte. » |
| **Le bandeau passe à « ✅ C'est fait ! Vous pouvez passer à la suite. »** Le laisser lisible 2 secondes. Cliquer **« Étape suivante → »**. | « Le parcours détecte que l'étape est faite et débloque la suivante. » |

**Vérifier** : si « Étape suivante → » reste grisé, il manque un nœud (minimum 2 autour du centre) ou la carte n'est pas sauvegardée.

## Séquence 1.3 — Étape 2/4 : le système de Leitner et sa première carte [2:00 – 3:15]

La page `/flashcards` s'ouvre ; le bandeau dit « Étape 2/4 — Créez votre système de Leitner et sa première flashcard ».

| À l'écran | Voix off |
|-----------|----------|
| Cliquer **« + Nouveau système »**. | « Deuxième étape : les flashcards, qui servent à mémoriser durablement. » |
| Fenêtre de création : **Nom du système** → `Physique — Mécanique`. Montrer que **Sujet** est déjà `Physique-Chimie` et que **Carte mentale liée** est déjà la carte qu'elle vient de créer. Cliquer **« Créer »**. | « La matière et la carte mentale sont déjà sélectionnées : tout reste relié. Le système est créé avec ses cinq boîtes, de un à trente jours. » |
| La page « cartes » du système s'ouvre. Le bandeau dit « Votre système est créé. Ajoutez maintenant au moins une carte. » Cliquer **« + Ajouter une carte »**. | « Il ne reste qu'à écrire sa première carte. » |
| Fenêtre de carte : laisser **Type de question** sur la réponse libre. **Question** → `Quelle est l'expression du poids d'un objet de masse $m$ ?` **Réponse correcte** → `$P = m \times g$`. Cliquer **« Ajouter »**. Le message « ✓ Carte enregistrée. » apparaît. | « Les formules s'écrivent entre dollars. Et pour les réponses libres, c'est une correction par similarité de sens qui juge : une reformulation correcte est acceptée. » |
| Bandeau « ✅ C'est fait ! ». Cliquer **« Étape suivante → »**. | — |

## Séquence 1.4 — Étape 3/4 : la série d'exercices [3:15 – 4:30]

La page `/exercises` s'ouvre ; le bandeau dit « Étape 3/4 — Créez une série d'exercices ».

| À l'écran | Voix off |
|-----------|----------|
| Cliquer **« + Créer un exercice »**. | « Troisième étape : s'entraîner avec une série d'exercices. » |
| Fenêtre de création : **Titre de l'exercice** → `Forces et mouvement`. **Sujet** déjà prérempli à `Physique-Chimie`. | « Encore une fois, la matière est préremplie. » |
| Cliquer **« + Ajouter une question »**. **Type** : `Question ouverte`. **Énoncé** → `Quelle est l'unité du poids ?`. **Réponse attendue** → `Le newton (N)`. | « Quatre types de questions sont possibles. D'abord une question ouverte, corrigée par le sens de la réponse. » |
| Cliquer **« + Ajouter une question »**. **Type** : `QCM (choix multiple)`. **Énoncé** → `Le poids dépend-il du lieu ?`. Options : `Oui` (**cocher « correcte »**), `Non`. | « Ensuite un QCM, corrigé de façon exacte. » |
| Cliquer **« + Ajouter une question »**. **Type** : `Texte à trou`. **Texte** → `Le poids est une {{0}} dirigée vers le {{1}} de la Terre.` **Réponses attendues** : trou 0 → `force`, trou 1 → `centre`. | « Un texte à trous… » |
| *(Montrer rapidement, sans la remplir, la liste des types : « Phrase à constituer ».)* Cliquer **« Créer l'exercice »**. | « … et une phrase à remettre en ordre. Toutes les corrections se font côté serveur. » |
| Bandeau « ✅ C'est fait ! ». Cliquer **« Étape suivante → »**. | — |

**Vérifier** : le texte à trous doit contenir `{{0}}` et `{{1}}` exactement (accolades doubles, numérotation à partir de 0).

## Séquence 1.5 — Étape 4/4 : planifier la révision [4:30 – 5:15]

La page `/calendar` s'ouvre ; le bandeau dit « Étape 4/4 — Planifiez vos révisions ».

| À l'écran | Voix off |
|-----------|----------|
| Cliquer sur le bouton **« + »** (« Nouvelle séance de révision »). | « Dernière étape : réserver un créneau dans le calendrier. Réviser régulièrement compte plus que réviser longtemps. » |
| Fenêtre « Nouvelle séance » : **Nom** → `Révision — Forces et mouvement`. **Date** → **aujourd'hui**. **Début** → `18:00`, **Fin** → `18:30`. Montrer que **Système de Leitner lié** est déjà `Physique — Mécanique`. Cliquer **« Créer la séance »**. | « La séance est reliée à son système de cartes. C'est ce lien qui permettra à l'application de guider la révision. » |
| La séance apparaît dans le calendrier. | — |

## Séquence 1.6 — Récapitulatif et passage à la révision [5:15 – 6:00]

| À l'écran | Voix off |
|-----------|----------|
| Le bandeau affiche « ✅ C'est fait ! » : cliquer **« Terminer le parcours 🎉 »** (c'est le libellé de « Étape suivante → » à la dernière étape). Le bandeau affiche alors **« 🎉 Bravo, parcours terminé ! »** avec les quatre lignes cochées : carte mentale, système de Leitner avec sa première flashcard, série d'exercices, séance de révision planifiée. **Laisser 4 secondes à l'écran.** | « En quelques minutes, Léa a un contenu complet : une carte, des cartes de mémorisation, des exercices, et un créneau réservé. » |
| Cliquer **« Commencer mes révisions »**. | « Et la suite est tout aussi guidée. » |
| L'écran « Parcours de révision guidé » s'affiche (nom de la séance, « Cartes : Physique — Mécanique », « Exercices : Forces et mouvement », durée, case « C'est un nouveau chapitre pour moi »). **S'arrêter là** : ne pas cliquer sur « Commencer ma révision ». | « L'application choisira elle-même la meilleure activité à chaque étape. C'est l'objet de la prochaine vidéo. » |
| **(Carte de fin)** « Suite : le parcours de révision guidé » | — |

---

## Séquence bonus (hors durée, à tourner à part) — Génération assistée par IA

À monter seulement si la vidéo dure moins de 5 min 30. Même compte, après la séquence 1.3 (page « cartes » du système).

1. Dans la page « cartes », ouvrir la génération par IA (⚠ le libellé du bouton est à confirmer à l'écran : la fenêtre s'appelle « générer des cartes »). Coller le contenu de `my_memo_master_api/seeds/demo/cours-physique-forces.txt`.
2. Lancer la génération. **Couper l'attente au montage** et indiquer « accéléré ».
3. Écran de validation : **accepter 3 ou 4 cartes, en modifier une**. Montrer, si elle apparaît, l'indication de qualité d'une réponse de référence.

Voix off : « Pour aller plus vite, l'étudiant peut coller son cours : l'IA propose des cartes, et c'est lui qui valide. Chaque réponse de référence est évaluée, et signalée si elle paraît douteuse. »

## Après la prise

Relancer `npm run seed:demo -- --confirm` : tout ce que Léa a créé est supprimé.
