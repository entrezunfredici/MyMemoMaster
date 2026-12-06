# Vidéo 4 — Établissement, enseignants et administration (≈ 5 à 6 min)

**Message** : l'outil se déploie dans une structure scolaire, avec des rôles distincts, un suivi pédagogique qui respecte le consentement de chaque étudiant, et une modération des contenus partagés.

- **Comptes** (un par fenêtre de navigation privée, déjà connectés avant la prise sauf indication) : `admin`, `gerante`, `martin`, `lea` — adresses `…@demo.mymemomaster.local`.
- **Seeder avant la prise** : `npm run seed:demo -- --confirm`
- **Départ** : 4 fenêtres de navigation privée ouvertes sur la page de connexion `/auth`, chacune prête à se connecter avec l'un des comptes. Le montage alterne entre les fenêtres.
- **Double authentification** : elle est obligatoire pour `admin` et `gerante`. Voir `00-LISEZ-MOI.md` (démarrer l'API avec `TWO_FACTOR_DISABLED=true`). Dans la voix off de la séquence 4.1, dire que la double authentification existe, sans la montrer.
- **Ce que contient le jeu** : l'établissement « Lycée Démo Jean-Moulin » (gérante : `gerante`), la classe « Terminale Spé A — Démo » (enseignant : M. Martin ; étudiants : Léa, Inès, Karim, Sarah, Tom), un planning de vacances propre à l'établissement (du J+12 au J+19), un cours de physique-chimie le mardi et le jeudi, un « DS Mécanique » dans 6 jours, **un signalement en attente** (motif « droits d'auteur » sur la ressource « Extrait de manuel (scan) »). Profils d'étudiants : Inès régulière (4/4), Karim irrégulier, **Tom peu actif et en difficulté (1/4, « à risque »)**, **Sarah ne partage pas ses KPI**.

**Sacrifiable si la vidéo dépasse 5 min 30** : la partie « `/admin` » de 4.2, et la séquence 4.6.

---

## Séquence 4.1 — Connexion de l'administrateur [0:00 – 0:25]

| À l'écran | Voix off |
|-----------|----------|
| **(Carte-titre 3 s)** « Déployer dans un établissement » | — |
| Fenêtre « admin » : page `/auth`, saisir l'email `admin@demo.mymemomaster.local` et le mot de passe (hors champ). | « Cinq rôles se partagent l'application : administrateur de la plateforme, administrateur d'établissement, enseignant, modérateur et étudiant. Les comptes à privilèges sont protégés par une double authentification par code envoyé par email. » |

## Séquence 4.2 — L'administrateur de la plateforme [0:25 – 1:10]

| À l'écran | Voix off |
|-----------|----------|
| Menu → **Classe** (`/classroom`) : la **vue plateforme** s'affiche, avec ses onglets **« Statistiques »**, **« Journal d'audit »**, **« Modération contenu »**, **« Gérant »**. Montrer la liste des établissements (« Lycée Démo Jean-Moulin »). | « L'administrateur de la plateforme crée les établissements et désigne leur gérant. » |
| Dans le formulaire **« Nouvel établissement »** : **Nom** → `Lycée Démo Sud`, **Code** → `DEMO02`. Cliquer **« Créer »**. Le nouvel établissement apparaît dans le tableau. *(Il sera supprimé par le prochain lancement du seeder.)* | « Un établissement, c'est un nom et un code. » |
| Ouvrir l'établissement **« Lycée Démo Jean-Moulin »** (panneau de détail). Montrer la zone qui désigne le gérant (« L'utilisateur trouvé sera promu en "Admin établissement" et pourra créer et gérer les groupes classes de cet établissement. »). **Ne rien valider.** | « Il désigne un gérant, qui peut ensuite gérer les classes de son établissement. » |
| **Sacrifiable** : menu → **Administration** (`/admin`). Montrer le compteur « N utilisateurs inscrits » et les onglets **Rôles**, **Comptes**, **Journal d'audit**, **Sauvegardes**, **Badges**. | « Il supervise la plateforme : nombre d'inscrits, comptes, journal d'audit de toutes les actions sensibles, sauvegardes. » |

## Séquence 4.3 — Le gérant de l'établissement [1:10 – 2:20]

| À l'écran | Voix off |
|-----------|----------|
| Fenêtre « gerante » : se connecter (`gerante@demo.mymemomaster.local`). Menu → **Classe** : la **vue établissement** s'affiche avec les onglets **Groupes**, **Statistiques**, **Journal**, **Contenu**, **Vacances**, **Comptes**. Cliquer l'onglet **« Vacances »**. | « La gérante pilote son établissement. Commençons par le calendrier des vacances. » |
| Onglet « Vacances » : montrer **« Vacances de l'établissement »** (options « Aucune vacance », zones A, B, C du calendrier officiel, ou un planning propre) et, dessous, **« Plannings propres à l'établissement »** avec « Vacances Lycée Démo » (une période de 8 jours à partir de J+12). **Noter les dates de cette période** pour la suite. | « Elle peut choisir le calendrier officiel d'une zone, ou créer le sien. Ici, une semaine de vacances approche. » |
| Onglet **« Groupes »**. Choisir le groupe **« Terminale Spé A — Démo »**. Cliquer sur **« Nouveau créneau »** : **Nom** → `Cours de mathématiques`, **Type d'événement** → `Cours`, **Fréquence** → `Hebdomadaire`, **Jours de la semaine** → **mercredi**, **Début de période** → aujourd'hui, **Fin de période** → aujourd'hui + 5 semaines, **Heure début** → `14:00`, **Heure fin** → `16:00`. Valider. ⚠ le libellé du bouton de validation est à confirmer à l'écran | « Pour un cours hebdomadaire, un seul geste suffit : le créneau est créé pour tout le semestre… » |
| Dans la liste des créneaux, montrer les mercredis générés : **le mercredi de la semaine de vacances est absent**. | « … en sautant automatiquement les jours de vacances de l'établissement. » |
| *(Rapide, sans valider)* Montrer le formulaire **« Inviter »** (champ Email) et parcourir les onglets **Statistiques** et **Journal** (3 secondes chacun). **Ne pas envoyer d'invitation : elle déclencherait un email.** | « Elle invite enseignants et étudiants par email, suit des statistiques, et dispose d'un journal d'audit des actions de son établissement. » |

## Séquence 4.4 — L'enseignant publie ses cours [2:20 – 3:30]

| À l'écran | Voix off |
|-----------|----------|
| Fenêtre « martin » : se connecter (`martin@demo.mymemomaster.local`). Menu → **Classe** : la **vue enseignant** s'affiche. Choisir le groupe **« Terminale Spé A — Démo »**. | « Place à l'enseignant. M. Martin retrouve sa classe. » |
| **« Créer une section / un rendu »** : **Titre** → `Chapitre 4 — L'énergie`, type **Section**, **Description** → `Cours, exercices et ressources du chapitre.` Valider. | « Il organise son cours en sections… » |
| **« Partager un document »** : **Titre** → `Thermodynamique — polycopié`, **Type de ressource** → `Cours`. **Glisser-déposer** le fichier `cours_exemples/Thermodynamique.pdf` (500 Ko) sur la zone « Glissez un fichier ici ou parcourez ». Valider. | « … y dépose ses documents par glisser-déposer… » |
| **« Ajouter une échéance »** : **Titre** → `Compte rendu de TP`, **Type d'échéance** → `Devoir / DM`, **Séance concernée** → choisir **la prochaine séance de cours** de la liste, **Date limite** → la date de cette séance, **Heure limite** → `08:00`, **Exercice associé (optionnel)** → `DS — Forces et mouvement`. Valider. | « … et fixe ses échéances, rattachées à une séance du calendrier, avec au besoin un exercice associé. Les étudiants les retrouvent dans leur calendrier. » |

## Séquence 4.5 — Le suivi de la classe, dans le respect du consentement [3:30 – 4:20]

| À l'écran | Voix off |
|-----------|----------|
| Toujours en tant que M. Martin : section **« Analyse pédagogique »**. Montrer les trois indicateurs : **« Actifs (7j) »**, **« À risque »**, **« Score semaine »**, puis la liste des étudiants. | « Le tableau d'analyse donne en un coup d'œil qui est actif, qui est en difficulté, et le score de la semaine. » |
| Cliquer sur **Tom Girard** (signalé **« À risque »**) pour déplier **« KPI personnels partagés »** : montrer « Streak révision », « Discipline 30j », « Maîtrise Leitner », puis les exercices (moyenne, tendance). | « Tom a peu révisé et ses résultats sont bas : l'enseignant peut intervenir avant l'examen. » |
| Cliquer sur **Sarah Lopez** : le message **« Cet étudiant n'a pas encore partagé ses KPI personnels. »** s'affiche. Le laisser 3 secondes. | « Mais Sarah n'a pas donné son accord : l'enseignant ne voit rien d'elle. Le partage repose sur le consentement de chaque étudiant, qui peut le retirer à tout moment. » |

## Séquence 4.6 — Côté étudiant, et le signalement [4:20 – 4:45] *(sacrifiable)*

| À l'écran | Voix off |
|-----------|----------|
| Fenêtre « lea » : se connecter (`lea@demo.mymemomaster.local`). Menu → **Classe** : montrer **« Échéances à venir »** (le « Compte rendu de TP » vient d'apparaître) et la ressource **« Thermodynamique — polycopié »**. | « Du côté de Léa, tout est synchronisé : l'échéance de son enseignant est dans son calendrier. » |
| À côté d'une ressource, cliquer **« Signaler »**. La fenêtre **« Signaler ce contenu »** s'ouvre : montrer les motifs, puis **annuler**. | « Et si un contenu partagé pose problème, n'importe quel étudiant peut le signaler, de façon confidentielle. » |

## Séquence 4.7 — La modération [4:45 – 5:30]

| À l'écran | Voix off |
|-----------|----------|
| Fenêtre « gerante » : menu → **Modération** (`/moderation`). Montrer la **« File de traitement »** (filtres Statut « À traiter (ouverts) », Motif, Type de contenu) et la ligne **« Extrait de manuel (scan) »** (motif « droits d'auteur »). | « Les signalements arrivent dans une file de traitement, les plus urgents d'abord. » |
| Cliquer **« Examiner »** sur cette ligne. Montrer le contenu, son auteur et le signalement (date, signalant, motif, commentaire). | « La gérante examine le contenu, son auteur et chaque signalement. » |
| Champ **« Motif de la décision (obligatoire) »** → `Scan de pages entières d'un manuel : masqué le temps de vérifier les droits.` Cliquer **« Masquer 30 jours »**. | « Chaque décision exige un motif, qui est conservé. Le contenu disparaît pour la classe, mais son auteur le voit encore, et il peut être rétabli. L'auteur et le signalant sont prévenus. » |
| **(Carte de fin)** « MyMemoMaster — créer, réviser, suivre, enseigner » | « De la création à la révision, du suivi à l'établissement : une seule plateforme, pensée pour apprendre durablement. » |

---

## Si l'écran diffère de ce qui est écrit

- **Aucune ligne dans la file de modération** : le seeder n'a pas été relancé depuis la dernière prise, ou elle a déjà été traitée. **Relancer le seeder.**
- **Pas de mercredi dans la liste des créneaux, ou tous présents** : vérifier que « Fin de période » est bien aujourd'hui + 5 semaines et que la période de vacances (J+12 à J+19) est comprise. Une période de 8 jours contient toujours exactement un mercredi.
- **La vue de l'établissement n'affiche que l'onglet « Groupes »** : le compte connecté n'est pas la gérante. Vérifier l'identifiant.
- **La double authentification bloque la connexion** : démarrer l'API avec `TWO_FACTOR_DISABLED=true`.
- **L'envoi d'un fichier est refusé** : le dépôt est limité à 10 Mo et aux PDF, Word, PowerPoint, Excel ; `Thermodynamique.pdf` fait environ 500 Ko. Si le stockage de fichiers n'est pas configuré en dev, ⚠ le noter dans le compte rendu.

## Après la prise

Relancer `npm run seed:demo -- --confirm` : l'établissement `DEMO02`, les créneaux, sections, ressources, échéances et la décision de modération créés pendant la prise sont supprimés. Les fichiers déposés dans le stockage ne sont pas supprimés.
