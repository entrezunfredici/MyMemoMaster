# Vidéo 2 — Parcours guidé de révision, « ARE » (≈ 5 min)

**Message** : l'application décide quoi réviser et dans quel ordre, puis guide l'étudiant pas à pas pendant sa séance, avec un bilan honnête à la fin.

- **Compte** : `lea@demo.mymemomaster.local` (compte rempli)
- **Seeder avant la prise** : `npm run seed:demo -- --confirm --with-today-session`
- **Départ** : connecté en tant que Léa, sur l'accueil (`/`).
- **Ce que contient le compte** : 3 systèmes de cartes (« Physique — Mécanique » 24 cartes dont 14 dues, « Maths — Dérivées », « Anglais — Voyage »), un exercice « Forces et mouvement », une carte mentale « Les forces — synthèse » liée au système de physique, un **DS de physique dans 6 jours**, des disponibilités déjà réglées (lundi–vendredi, 17h–20h, séances de 25 min, 2 par jour), des vacances du J+12 au J+19, et **une séance déjà planifiée aujourd'hui à 18h** (« Révision — Physique, mécanique », liée au système et à l'exercice).

Clé de réponses pour les cartes de physique : **annexe en bas de ce fichier**.

---

## Séquence 2.1 — Le calendrier de Léa [0:00 – 0:30]

| À l'écran | Voix off |
|-----------|----------|
| **(Carte-titre 3 s)** « Réviser avec un guide » | — |
| Menu → **Calendrier** (`/calendar`). Choisir la vue **« Mois »**. Montrer : les cours (mardi et jeudi), l'échéance « DS Mécanique » dans 6 jours, les **jours de vacances** teintés comme les week-ends (du J+12 au J+19). Cliquer sur le DS pour en afficher le détail (nom, date). | « Le calendrier de Léa réunit ses cours, les échéances fixées par son enseignant et les vacances de son établissement. Un devoir surveillé de physique arrive dans six jours. » |

## Séquence 2.2 — Planifier ses révisions [0:30 – 1:30]

| À l'écran | Voix off |
|-----------|----------|
| Cliquer **« Planifier mes révisions »**. La fenêtre « Plan de révision des 7 prochains jours » s'ouvre (le texte « Calcul de votre plan de révision… » apparaît un instant). | « Plutôt que de décider seule, Léa demande un plan pour les sept prochains jours. » |
| Montrer le bloc **« Mes disponibilités »** (Jours, Pas avant 17:00, Pas après 20:00, Durée maximale 25 min, Max par jour 2). **Ne rien modifier.** | « Elle a indiqué ses disponibilités : après les cours, en semaine. » |
| La liste des séances proposées s'affiche. **Pointer la première ligne** : c'est la **matière du DS (Physique-Chimie)** qui passe en premier, et qui revient plus souvent. ⚠ à confirmer à l'écran : si Physique n'est pas en tête, noter l'ordre réel dans le compte rendu et ne pas commenter l'ordre. | « Le plan met en premier la matière qui a un examen proche, et revient plus souvent sur ce qui est le moins maîtrisé. » |
| **Cocher deux séances** (la première et une autre). Cliquer **« Ajouter 2 séances »**. | « Rien n'est ajouté sans sa validation : elle garde ce qui lui convient. » |
| Les séances apparaissent dans le calendrier. | — |

## Séquence 2.3 — Lancer la séance du jour [1:30 – 2:00]

| À l'écran | Voix off |
|-----------|----------|
| Menu → **To-do** (`/todo`). Montrer la séance du jour **« Révision — Physique, mécanique »** (18:00–18:30). Cliquer sur **« Commencer ma révision »** (⚠ libellé du bouton à confirmer : « Commencer / Reprendre ma révision »). | « Aujourd'hui, une séance est prévue. Léa la lance depuis sa liste de tâches. » |

## Séquence 2.4 — L'écran de préparation [2:00 – 2:30]

L'écran « Parcours de révision guidé » s'ouvre.

| À l'écran | Voix off |
|-----------|----------|
| Montrer le nom de la séance, « Cartes : Physique — Mécanique », « Exercices : Forces et mouvement ». Lire à l'écran le paragraphe « My Memo Master choisit pour vous la meilleure activité à chaque étape… ». | « L'application connaît la séance : les cartes à revoir, la carte mentale, l'exercice. Elle choisira l'activité la plus utile à chaque étape, selon les résultats et le temps disponible. » |
| Champ **« Durée à consacrer (minutes) »** → saisir `8`. Cocher **« C'est un nouveau chapitre pour moi »**. Cliquer **« Commencer ma révision »**. | « Léa dispose de huit minutes, et découvre ce chapitre : le parcours commencera donc par sa carte mentale. » |

## Séquence 2.5 — Première activité : la carte mentale [2:30 – 3:00]

L'écran « Ma révision » s'ouvre.

| À l'écran | Voix off |
|-----------|----------|
| Montrer le **temps restant** et l'activité proposée **« Carte mentale »** avec sa raison : « Vous découvrez ce chapitre : commencez par consulter votre carte mentale. » Cliquer **« Commencer cette activité »**. | « Le parcours explique toujours pourquoi il propose une activité. » |
| La carte mentale s'ouvre **en lecture seule** (« Consultation · lecture seule »), avec le **bandeau « Parcours de révision »** (temps restant, boutons Continuer / Passer / Pause / Terminer). Laisser 5 secondes, puis cliquer sur **« J'ai terminé de consulter la carte mentale et je poursuis ma révision »**. | « Elle relit son schéma, puis poursuit. Le bandeau reste affiché pour garder la main à tout moment. » |

## Séquence 2.6 — Les cartes, avec des erreurs volontaires [3:00 – 4:00]

De retour sur « Ma révision », l'activité proposée est **« Révision des cartes »** (raison : « Vous avez des cartes à revoir aujourd'hui : entraînez votre mémoire. »). Cliquer **« Commencer cette activité »**. La session de cartes s'ouvre dans la limite du temps (environ 5 à 8 cartes).

| À l'écran | Voix off |
|-----------|----------|
| Répondre aux cartes dans l'ordre où elles arrivent, en utilisant l'**annexe** : **3 réponses justes** (taper la réponse de l'annexe), puis **3 réponses fausses**. Pour une **réponse fausse**, valider la carte sans rien taper ou taper `Je ne sais pas`. | « Les cartes à revoir sont celles dont l'échéance est arrivée. Léa répond de mémoire. » |
| Pour **l'une des réponses justes**, taper une **reformulation** plutôt que la réponse exacte (exemple : au principe d'inertie, taper « sans force, un objet reste immobile ou file tout droit à vitesse constante »). Si la correction l'accepte, le montrer à l'écran. Sinon, ne rien commenter. | « La correction juge le sens de la réponse, pas les mots exacts. » |
| Pour **chaque carte**, laisser le résultat et la réponse attendue visibles 2 secondes avant de continuer. | — |
| **Exigence pour la suite** : pour que le moteur propose de retravailler la carte mentale, il faut **au moins 5 réponses prises en compte avec moins de 70 % de bonnes** (par exemple 3 justes sur 6 = 50 %). Si la session s'arrête avant 5 cartes, **recommencer la prise avec une durée de 10 minutes**. | — |
| À la fin de la session, cliquer **« Continuer »** (bandeau ou bouton de fin) pour revenir à « Ma révision ». | — |

## Séquence 2.7 — Le moteur s'adapte, pause et reprise [4:00 – 4:30]

De retour sur « Ma révision » :

| À l'écran | Voix off |
|-----------|----------|
| Le parcours propose maintenant **« Carte mentale : notions à retravailler »** (raison : « Certaines réponses sont à retravailler : revenez sur les notions signalées par votre carte mentale. »). **Ne pas commencer cette activité.** Montrer le texte. ⚠ à confirmer à l'écran : si une autre activité est proposée (« Exercices », « Nouvelle tentative sur vos erreurs »), la montrer de la même façon et adapter la voix off au titre affiché. | « Et là, le parcours s'adapte : Léa s'est trompée plusieurs fois, il lui propose de retravailler ces notions avant d'aller plus loin. » |
| Cliquer **« Mettre en pause »**. Le message « Votre parcours est en pause : le temps est suspendu. » s'affiche. Attendre 2 secondes. Cliquer **« Reprendre »**. | « Elle peut aussi faire une pause : le temps est suspendu, et elle reprend où elle s'était arrêtée. » |

## Séquence 2.8 — Le bilan [4:30 – 5:00]

| À l'écran | Voix off |
|-----------|----------|
| Cliquer **« Terminer ma révision »**, puis confirmer si une confirmation est demandée. Le **« Bilan de votre révision »** s'affiche. Montrer successivement : **« Votre effort »** (temps de révision, cartes traitées, activités terminées), **« Vos résultats »** (taux de bonnes réponses du premier coup), **« Et maintenant »** (cartes encore à revoir, prochaine échéance). | « Le bilan distingue l'effort fourni des résultats obtenus, et dit ce qu'il reste à faire. Terminer une séance ne veut pas dire maîtriser le chapitre : l'application ne le prétend jamais. » |
| Si le message **« Votre séance est validée dans votre calendrier. »** apparaît, le laisser 3 secondes ; sinon, montrer la phrase « Pour valider la séance, il restait : … ». | « La séance n'est validée que si un vrai travail a eu lieu, pas parce qu'on a coché une case. » |
| **(Carte de fin)** « Suite : suivre sa progression » | — |

---

## Annexe — Clé de réponses des 24 cartes « Physique — Mécanique »

Pour une réponse **juste**, taper la réponse courte ci-dessous. Les formules s'écrivent entre `$…$`, mais une réponse en toutes lettres est acceptée pour le sens. Les 4 QCM se répondent en cliquant sur la bonne option.

| Question | Réponse juste |
|----------|---------------|
| Énoncer la deuxième loi de Newton. | La somme des forces est égale à la masse fois l'accélération |
| Quelle est l'unité de la force dans le Système international ? | Le newton (N) |
| Donner l'expression du poids d'un objet de masse $m$. | $P = m \times g$ |
| Quelle est la valeur de $g$ à la surface de la Terre ? | 9,81 N/kg |
| Énoncer le principe d'inertie. | Si la somme des forces est nulle, le système est au repos ou en mouvement rectiligne uniforme |
| Quelle différence y a-t-il entre masse et poids ? | La masse est invariable (kg), le poids est une force (N) qui dépend du lieu |
| Donner l'expression de l'énergie cinétique. | $E_c = \frac{1}{2} m v^2$ |
| Dans quelle unité s'exprime l'énergie ? | Le joule (J) |
| Que dit la troisième loi de Newton ? | Les actions réciproques sont égales et opposées |
| Qu'est-ce qu'une chute libre ? | Un mouvement où le système n'est soumis qu'à son poids |
| Quelle est la vitesse après $t$ secondes d'une chute libre sans vitesse initiale ? | $v = g\,t$ |
| Qu'est-ce qu'un référentiel galiléen ? | Un référentiel dans lequel le principe d'inertie est vérifié |
| Un objet de 2 kg subit une force résultante de 10 N. Quelle est son accélération ? | 5 m/s² |
| Calculer le poids d'un objet de 5 kg sur Terre. | Environ 49 N |
| Quelles sont la direction et le sens du poids ? | Vertical, vers le centre de la Terre |
| Quelle est l'énergie cinétique d'une masse de 2 kg à 3 m/s ? | 9 J |
| *(QCM)* Quelle est l'unité de l'accélération ? | `m/s²` |
| *(QCM)* Si la somme des forces est nulle, le mouvement est… | `rectiligne uniforme ou au repos` |
| *(QCM)* Par rapport à la Terre, le poids d'un objet sur la Lune est… | `plus faible` |
| *(QCM)* Qui a formulé les trois lois du mouvement ? | `Newton` |
| Qu'est-ce que le travail d'une force ? | Le produit scalaire de la force par le déplacement de son point d'application |
| Quelle relation lie force et accélération ? | Elles sont proportionnelles, de même direction et de même sens |
| Pourquoi un astronaute en orbite semble-t-il en apesanteur ? | Il est en chute libre permanente autour de la Terre |
| Citer deux exemples de forces de contact. | La réaction du support et les frottements |

---

## Si l'écran diffère de ce qui est écrit

- **La séance du jour n'apparaît pas dans la to-do** : le seeder n'a pas été lancé avec `--with-today-session`. Relancer avec cette option.
- **Le parcours ne commence pas par la carte mentale** : la case « C'est un nouveau chapitre pour moi » n'était pas cochée, ou le système n'est pas lié à une carte mentale. Recommencer en cochant la case ; si le problème persiste, noter-le dans le compte rendu.
- **La session de cartes s'arrête avant 5 cartes** : le bloc de cartes est borné par la durée. Recommencer avec 10 minutes.
- **Aucune carte à réviser** (« Aucune carte à réviser ! ») : les cartes ne sont plus dues, la base a déjà servi à une prise. **Relancer le seeder.**
- **Plan B si aucune séance du jour n'est proposée** (l'heure du tournage est tardive, ou la séance a été validée) : utiliser, sur l'accueil, le bouton **« Parcours de révision guidé »**. Il crée la séance du jour à partir du système qui a le plus de cartes dues. Dans ce cas, l'écran de préparation est sauté et le parcours commence par les cartes (ce n'est pas un « nouveau chapitre »).

## Après la prise

Relancer `npm run seed:demo -- --confirm --with-today-session` pour retrouver des cartes dues. Pour enchaîner sur la vidéo 3, relancer **sans** `--with-today-session`.
