# Compte rendu de tournage — vidéos de démo MyMemoMaster

Rédigé par l'agent de tournage. Le mot de passe des comptes de démo n'apparaît nulle part dans ce fichier.

## Préparation — 2026-12-10

### Écarts dans `00-LISEZ-MOI.md` (procédure de seeder)

1. **Le seeder lancé depuis l'hôte vise une autre base que l'application.** Le LISEZ-MOI dit de lancer `npm run seed:demo -- --confirm` depuis `my_memo_master_api`. Sur l'hôte, `.env` contient `PG_HOST=localhost`, donc la ligne affichée serait `PostgreSQL localhost:5432/mymemomasterdb`. Or, dans `docker-compose.yml` (profil `dev`), l'API utilise `PG_HOST: postgres`, et le service `postgres` n'expose aucun port vers l'hôte. Résultat : soit le seeder échoue, soit il remplit un autre PostgreSQL local que l'application ne lit pas.
   → Commande qui marche (validée par Fred) : `docker compose --profile dev exec -e DEMO_USER_PASSWORD api npm run seed:demo -- --confirm`, après avoir chargé `DEMO_USER_PASSWORD` dans l'environnement PowerShell. Le LISEZ-MOI est à mettre à jour.
2. **`DEMO_USER_PASSWORD` n'est pas transmis au conteneur `api`.** Il est absent du bloc `environment` de `docker-compose.yml`, et `seed-demo.js` charge `../../.env`, qui n'existe pas dans le conteneur. Il faut donc le passer par `-e` (voir ci-dessus). À documenter.
3. **`TWO_FACTOR_DISABLED` n'est pas défini dans `.env`.** Le compose prend alors `false` par défaut, donc `admin` et `gerante` (vidéo 4) demanderont un code par email. Il faudra ajouter la ligne avant la vidéo 4 et la retirer après.
4. **Variable de `.env` contenant `$`.** `ADMIN_SEED_PASSWORD` contient des `$`, que `docker compose` interprète comme des variables : c'est l'origine des avertissements « The "S" variable is not set » et « The "fJUvk" variable is not set ». La valeur arrive tronquée dans les conteneurs qui l'utilisent. Il faut échapper les `$` (`$$`) ou mettre la valeur entre apostrophes. À vérifier : est-ce que cela gêne le seeder admin au démarrage ?

### Lancement du 2026-12-10 vers 09:58 (vidéo 1, `--confirm`)

- Base visée affichée : **`PostgreSQL postgres:5432/mymemomasterdb`** (correcte).
- **Stack dev incomplète.** `docker compose --profile dev ps` ne liste que `mymemomaster-api-1`, avec l'état « Up 7 seconds (health: starting) », puis « Up 1 second » 35 s plus tard, alors que le conteneur a été créé il y a 13 à 14 h. L'API redémarre donc en boucle. **`postgres` et `front` n'apparaissent pas : ils ne tournent pas.**
- **Le seeder n'a rien fait.** Il s'arrête après la ligne « Base visée », sans « Données de démo précédentes supprimées », sans « Jeu de démo créé » et sans message d'erreur. Très probablement, le redémarrage du conteneur a tué le `exec`. Deux essais, même résultat.
- Le navigateur intégré n'ouvre ni `http://localhost/auth` ni `http://127.0.0.1:5173/auth`, ce qui est cohérent avec un front arrêté.
- **Vidéo 1 non répétée.** En attente du redémarrage de la stack par Fred.

### Reprise à 10:03 (après le démarrage de Docker par Fred)

- **Le front répond** : `http://localhost/auth` s'ouvre (« Authentification - MyMemoMaster »).
- **L'API ne répond pas.** `GET /api/v1/health` renvoie la page HTML du front au lieu de la réponse de l'API, même après 20 s d'attente. Traefik n'a donc pas de route `mmm-api` active (`Host(localhost) && PathPrefix(/api)`), ce qui arrive quand le conteneur `api` est arrêté, ou en état unhealthy et retiré du routage. Hypothèse : l'API redémarre toujours en boucle.
- **Le seeder n'a pas été relancé depuis le démarrage**, faute de sortie transmise. Le jeu de démo n'existe donc probablement pas encore.
- **Vidéo 1 toujours pas répétée.**

### 10:05 — stack dev opérationnelle

- `ps` : `api`, `front`, `postgres` et `redis` sont « healthy », `traefik` et `pgadmin` sont « Up ». Depuis le navigateur, `GET /api/v1/health` renvoie `200 {"status":"ok"}`.
- Logs `api` : migrations et seed admin passés, modèle d'embeddings chargé, « Database connection OK ». À noter : le seed admin a tourné avec une valeur `ADMIN_SEED_PASSWORD` tronquée (voir le point 4).
- Service IA (Mistral) : non vérifiable sans session connectée. Il sera testé pendant la répétition (cartes à réponse libre, séquence bonus).
- Seeder de démo : à relancer, puisque la stack est désormais saine.

---

## Vidéo 1 — Parcours guidé de création (répétition)

- **Date** : 2026-12-10, de 10:35 à 10:50 environ.
- **Base visée** : `PostgreSQL postgres:5432/mymemomasterdb`. Seeder `--confirm` relancé par Fred vers 10:30, sortie non transmise à l'agent.
- **Mode** : répétition pilotée par l'agent dans le navigateur intégré, fenêtre émulée en 1536×864 (soit 1920×1080 à 125 %). **Pas d'enregistrement vidéo** : c'est Fred qui filmera.
- **Durée réelle** : non représentative, car les gestes de l'agent sont lents et entrecoupés de captures. Tout le parcours 1.1 à 1.6 passe sans blocage. Avec les adaptations ci-dessous, la cible de 6 minutes paraît tenable, sans certitude.
- **Résultat global** : parcours complet, les quatre étapes sont validées et le récapitulatif « 🎉 Bravo, parcours terminé ! » s'affiche avec les quatre lignes cochées. Le service IA répond : génération de 8 cartes en moins de 10 s.

### Préalable hors script : le mot de passe
- Fred ne connaissait pas la valeur de `DEMO_USER_PASSWORD`. Solution utilisée : `Set-Clipboard -Value $env:DEMO_USER_PASSWORD` puis collage dans le champ, et vider le presse-papiers ensuite. **À ajouter au LISEZ-MOI.**
- La saisie sécurisée de l'agent (fiche mot de passe) refuse les adresses `http://` : c'est forcément quelqu'un devant l'écran qui saisit le mot de passe.

### Séquence 1.1 — Connexion et accueil
| Script | Constaté | Gravité |
|---|---|---|
| La visite démarre seule au premier login. | ✅ Conforme : bulle « Bienvenue » (étape 1/15, boutons Précédent / Suivant). **Échap la ferme.** Une croix « Close » existe aussi. | — |
| Un toast apparaît à la connexion. | Toast vert « Connexion réussie » en bas à droite pendant la visite. | Mineur : attendre qu'il disparaisse avant d'enchaîner. |
| Bouton « 🧭 Parcours de création guidé » avec sous-titre. | ✅ Libellé et sous-titre conformes. ⚠ Le bouton cliquable **n'a pas de nom accessible** (lecteur d'écran) : le texte est dans un élément enfant. | Mineur (RGAA), pas visible à l'écran. |
| Le clic affiche le bandeau, puis mène aux Mindmaps. | Le clic **ouvre directement `/mindmaps`** avec le bandeau « Étape 1/4 ». Pas de bouton « Aller à la page de l'étape → ». | Mineur : le script prévoyait déjà ce cas. |

### Séquence 1.2 — Étape 1/4 : la carte mentale
| Script | Constaté | Gravité |
|---|---|---|
| Fenêtre « Nouvelle carte mentale » : Nom, puis Matière `Physique-Chimie`. | ✅ Conforme. La matière est **présélectionnée sur « Physique »** : il faut la changer explicitement. | Mineur : le geste « choisir » reste valable. |
| Liste des matières. | Elle contient **« TEST-Sujet »**, ainsi que Physique, Astronomie, Mathématiques et Anglais. Ces sujets sont visibles à l'écran (filtres et listes déroulantes de toutes les pages). | **À corriger** (seeder ou base) : « TEST-Sujet » fait mauvais effet devant un jury. |
| Éditeur : bouton « + » du nœud central. | Le « + » est **un petit rond à droite du nœud**, peu visible. Une fois le premier enfant créé, il se retrouve **sous la flèche du lien** mais reste cliquable. | Mineur : prévoir un geste lent. |
| En 1536×864, l'éditeur tient dans la fenêtre. | Le nœud central est **en bas de la fenêtre**, à moitié visible. Il faut **faire défiler la page**, et le bandeau du parcours sort alors de l'écran. | **Moyen** : au tournage, défiler avant d'ajouter les nœuds, puis remonter pour montrer le « ✅ C'est fait ! ». Autre option : zoom 110 %. |
| Double-clic sur le nœud enfant (« Double-clic pour saisir… »), puis saisir `Poids`. | **Écart.** Un nœud a **deux zones** : un **titre** (« Nouvel item » par défaut) et un **contenu**, prérempli lui aussi « Nouvel item », sans texte d'aide. Un double-clic au centre édite le **contenu** : on obtient un nœud titré « Nouvel item » avec « Poids » en dessous. Geste adapté : double-clic **sur le titre**, Ctrl+A, saisie de `Poids`, puis double-clic sur le contenu, Ctrl+A, Suppr. Le contenu affiche alors « Double-clic pour ajouter… ». | **À corriger dans le script** (geste et texte du bouton d'aide). |
| — | Les liens créés portent une étiquette automatique **« Appartenance »** (la seconde est « 2. Appartenance »), coupée à l'affichage (« partenan… »). | Mineur, cosmétique. |
| « Sauvegarder », puis éventuellement la fenêtre « Enregistrer la carte mentale ». | **Aucune fenêtre** : toast « Carte sauvegardée. » et mention « Sauvegardé ✓ ». | Conforme au cas prévu. Retirer la mention ⚠ du script. |
| Le bandeau passe à « ✅ C'est fait ! Vous pouvez passer à la suite. » | ✅ Conforme. | — |

### Séquence 1.3 — Étape 2/4 : le système de Leitner
| Script | Constaté | Gravité |
|---|---|---|
| Nom du système → `Physique — Mécanique`. | Le champ Nom est **prérempli avec le nom de la carte mentale** (« Forces et mouvement ») : il faut l'effacer avant de saisir. | **À ajouter au script** (Ctrl+A avant la saisie). |
| Sujet et carte mentale liée déjà remplis. | ✅ « Physique-Chimie » et « Forces et mouvement ». Un champ **Tags (optionnel)** existe aussi. | — |
| Cinq boîtes de 1 à 30 jours. | ✅ B1 1 j, B2 3 j, B3 7 j, B4 14 j, B5 30 j. | — |
| « + Ajouter une carte », Type de question sur réponse libre. | ✅ Les deux boutons s'appellent **« Ouverte »** (sélectionné) et « QCM ». | Mineur (vocabulaire). |
| Formules entre dollars. | ✅ Aperçu KaTeX en direct sous chaque champ, et badge **« Bonne qualité »** avant même l'enregistrement. | Point fort à montrer. |
| Message « ✓ Carte enregistrée. » | Le message réel est **« ✓ Carte enregistrée — réponse créée. »**, accompagné d'un toast « Carte ajoutée avec succès ». **La fenêtre reste ouverte** (« Ajouter une autre carte » / « Fermer ») : il faut cliquer sur **« Fermer »** avant « Étape suivante → ». | **À ajouter au script.** |
| — | La fenêtre propose aussi **« Nœud de la carte mentale (optionnel) »** avec la carte miniature, pour relier la carte au nœud « Poids ». | Idée : le montrer appuierait le message « tout reste relié ». |

### Séquence 1.4 — Étape 3/4 : la série d'exercices
| Script | Constaté | Gravité |
|---|---|---|
| **Compte vierge.** | **Incohérence du seeder ou de la base** : la page Exercices de `lea.creation` affiche **deux exercices existants**, « Mécanique du point - Rappels » et « Thermodynamique - Essentiels MPSI » (sujet Physique, « Privé », avec boutons Modifier / Supprimer). Leur origine n'est pas vérifiée : seeder de démo, autre seeder, ou exercices visibles par tous. | **Important** : contredit le texte « elle n'a encore rien ». |
| Titre → saisir `Forces et mouvement`. | Le titre est **déjà prérempli** « Forces et mouvement », et le Sujet « Physique-Chimie ». | Script à adapter : montrer le préremplissage au lieu de taper. |
| « + Ajouter une question » pour la première question. | **Une « Question 1 » (Question ouverte) existe déjà** dans le formulaire. Cliquer sur « + Ajouter une question » d'abord laisserait une question vide. | **À corriger dans le script** : remplir la Question 1, puis « + Ajouter une question » pour le QCM et le texte à trous. |
| Libellés des types. | ✅ « Question ouverte », « QCM (choix multiple) », « Texte à trou », « Phrase à constituer ». | — |
| QCM : options Oui (correcte) / Non. | ✅ Deux options vides par défaut, bouton radio « correcte » à gauche de chaque option. | — |
| Texte à trous : seul le champ **Texte** est à remplir. | **Écart bloquant.** Le formulaire a un champ **« Énoncé »** en plus du « Texte avec trous », et il est **obligatoire** : sans lui, « Créer l'exercice » est refusé (« Veuillez renseigner ce champ. »). Les champs « Trou 0 » et « Trou 1 » apparaissent dès que les `{{0}}` et `{{1}}` sont tapés. Valeur utilisée : `Complétez la phrase.` | **À ajouter au script** (valeur fixe pour l'Énoncé). |
| Montrer « Phrase à constituer » dans la liste. | Possible : c'est une liste déroulante native. | — |
| Barre de défilement. | La fenêtre défile : avec trois questions, le bouton « Créer l'exercice » est en bas. | Mineur. |
| Bandeau « ✅ C'est fait ! ». | ✅ Toast « Exercice créé avec succès ! », trois exercices listés. | — |

### Séquence 1.5 — Étape 4/4 : la séance
| Script | Constaté | Gravité |
|---|---|---|
| Bouton « + » (« Nouvelle séance de révision »). | ✅ Conforme (nom accessible exact). | — |
| Nom → `Révision — Forces et mouvement`. | Le Nom est **prérempli « Physique — Mécanique »** (nom du système) : il faut l'effacer avant de saisir. | **À ajouter au script.** |
| Date, Début, Fin, Système de Leitner lié. | ✅ Champs Date (jj/mm/aaaa), Début, Fin, Système déjà sur « Physique — Mécanique », Description optionnelle. | — |
| La séance apparaît dans le calendrier. | ✅ Toast « Séance créée. », séance visible le 10 et dans l'agenda « Aujourd'hui 18:00 ». | — |
| — | Dès l'arrivée sur le calendrier, l'agenda « Aujourd'hui » affiche « Physique — Mécanique (1) » : c'est la carte à revoir. | Rien à corriger. |

### Séquence 1.6 — Récapitulatif
| Script | Constaté | Gravité |
|---|---|---|
| « Terminer le parcours 🎉 » | ✅ Ce libellé est **déjà affiché (grisé) dès l'arrivée à l'étape 4**, pas seulement après « C'est fait ». | Conforme. |
| « 🎉 Bravo, parcours terminé ! » et quatre lignes cochées. | ✅ Conforme : Carte mentale, Système de Leitner avec sa première flashcard, Série d'exercices, Séance de révision planifiée. Un second bouton **« Retour à l'accueil »** s'ajoute à « Commencer mes révisions ». | — |
| L'écran « Parcours de révision guidé » affiche le nom de la séance, « Cartes : Physique — Mécanique », « **Exercices : Forces et mouvement** », la durée et la case « nouveau chapitre ». | Nom ✅, date et heure ✅, « Cartes : Physique — Mécanique » ✅, durée 30 min (« Prévu au calendrier : 30 min ») ✅, case ✅. **La ligne « Exercices : Forces et mouvement » n'apparaît pas.** La fenêtre de séance ne propose d'ailleurs pas de lier un exercice. | **À corriger** : soit le script (retirer la ligne de l'annonce), soit l'application (lien séance ↔ exercice). La voix off « L'application choisira elle-même… » reste juste. |

### Séquence bonus — Génération IA
| Script | Constaté | Gravité |
|---|---|---|
| Libellé du bouton ⚠ | Bouton **« ✨ Générer par IA »**, fenêtre **« Générer des cartes par IA »**. On y trouve : Coller du texte / Importer un PDF, Matière (préremplie « Physique-Chimie »), un curseur « Nombre de cartes souhaité » (8 par défaut), un type de cartes (Question ouverte / QCM / Les deux) et un quota (« 10 / 10 générations »). | Script à mettre à jour avec ces libellés. |
| Génération, puis attente à couper au montage. | **Moins de 10 s** pour 8 cartes : la coupe n'est peut-être même pas nécessaire. **Le service IA (Mistral) est joignable.** | — |
| Accepter 3 ou 4 cartes, en modifier une. | Écran « Cartes proposées (8) » : **les 8 sont cochées par défaut** (« 8 acceptées ») et il y a un bouton « Tout accepter (8) ». Pour n'en garder que 3 ou 4, il faut **décocher les autres**. Chaque carte a un crayon (modifier) et un bouton pour la rejeter. | Script à préciser. |
| Indication de qualité. | ✅ Badges « Bonne qualité » et **« À vérifier »**. Une carte avec `P = m × g` est signalée « Une expression ressemble à une formule non balisée en $…$/LaTeX ». Excellente illustration du message de la voix off. | Point fort à montrer. |
| — | Génération **annulée** par l'agent : aucune carte ajoutée. Quota consommé : 1 sur 10 pour la journée. | — |

### Données du seeder (vidéo 1)
- `lea.creation` est bien un compte neuf pour la visite (elle démarre seule), pour les cartes mentales (0), pour les systèmes (0) et pour les badges (0 / 14, série 0 j).
- **Incohérence** : deux exercices « Physique » existants (voir 1.4).
- **Données de test visibles** : sujet « TEST-Sujet » (et autres sujets) dans toutes les listes.

### Après la prise
- Données créées pendant la répétition : carte mentale « Forces et mouvement », système « Physique — Mécanique » (1 carte), exercice « Forces et mouvement », séance « Révision — Forces et mouvement » du 10/12 à 18:00. Le seeder `--confirm` doit les supprimer. **À relancer par Fred.**
