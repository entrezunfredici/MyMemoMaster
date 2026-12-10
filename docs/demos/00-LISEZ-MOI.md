# Vidéos de démo (jury RNCP) — instructions pour l'agent de tournage

Quatre vidéos, une par fichier de ce dossier. Chaque script donne, séquence par séquence : **l'action exacte à faire à l'écran** (avec les valeurs à saisir) et **le texte de la voix off** à lire.

| Fichier | Vidéo | Durée | Compte | Lancer le seeder avec |
|---------|-------|-------|--------|-----------------------|
| `video-1-creation-guidee.md` | Parcours guidé de création | ~6 min | `lea.creation` | `--confirm` |
| `video-2-revision-guidee.md` | Parcours guidé de révision (ARE) | ~5 min | `lea` | `--confirm --with-today-session` |
| `video-3-suivi-gamification.md` | Suivi et gamification | ~4 min | `lea` | `--confirm` |
| `video-4-etablissement.md` | Établissement, enseignants, administration | ~5 min | `admin`, `gerante`, `martin`, `lea` | `--confirm` |

Ordre de montage : 1, 2, 3, 4. Fil rouge : Léa crée ses contenus (1), les révise avec l'application (2), suit sa progression (3) ; son enseignant et son établissement les voient côté classe (4).

---

## 1. Commande du seeder

À lancer **avant chaque prise**. Le seeder doit viser **la même base que l'API**. Avec la stack Docker de développement (`docker compose --profile dev`), l'API tourne dans le conteneur `api` avec `PG_HOST=postgres`, et Postgres n'est **pas exposé** à l'hôte : lancé depuis l'hôte, le seeder viserait `localhost:5432`, c'est-à-dire une autre base, ou rien. **Le lancer dans le conteneur `api`** (le dossier `my_memo_master_api` y est monté) :

```bash
# Depuis la racine du dépôt. DEMO_USER_PASSWORD est lu dans le shell de l'hôte (aucun mot de passe dans la commande).
# PowerShell :   $env:DEMO_USER_PASSWORD = "<mot de passe>"
# Bash :         export DEMO_USER_PASSWORD="<mot de passe>"
docker compose --profile dev exec -e DEMO_USER_PASSWORD api npm run seed:demo -- --confirm                       # vidéos 1, 3 et 4
docker compose --profile dev exec -e DEMO_USER_PASSWORD api npm run seed:demo -- --confirm --with-today-session  # vidéo 2 (séance planifiée aujourd'hui à 18h)
docker compose --profile dev exec -e DEMO_USER_PASSWORD api npm run seed:demo -- --confirm --reset-only         # supprime les données de démo
```

La ligne « Base visée » doit alors afficher `PostgreSQL postgres:5432/<nom de la base>`. Si elle affiche `localhost`, le script n'est pas lancé dans le conteneur : arrêter.

### Charger `DEMO_USER_PASSWORD` dans le terminal, sans l'afficher

```powershell
# PowerShell, à la racine du dépôt : lit la valeur dans .env sans l'écrire à l'écran
$l = Select-String -Path .env -Pattern '^DEMO_USER_PASSWORD=' | Select-Object -First 1
$env:DEMO_USER_PASSWORD = ($l.Line -split '=',2)[1].Trim('"').Trim("'")
```

### Saisir le mot de passe dans le navigateur sans l'afficher

L'agent ne peut pas saisir un mot de passe sur une adresse `http://` : c'est la personne devant l'écran qui le fait. Sans jamais l'afficher :

```powershell
Set-Clipboard -Value $env:DEMO_USER_PASSWORD   # copie le mot de passe dans le presse-papiers
# coller (Ctrl+V) dans le champ « Mot de passe »
Set-Clipboard -Value ' '                        # vider le presse-papiers juste après
```

Ne pas filmer ce geste : couper au montage ou le faire hors champ.

### Base de tournage propre (recommandé avant la vidéo 1)

La base de développement habituelle contient des données qui ne sont pas à montrer à un jury : des exercices sans propriétaire visibles par tous les comptes (la page Exercices du compte « vierge » n'est donc pas vide), des matières de test (« TEST-Sujet », « Astronomie »…). Le seeder ne supprime que les comptes de démo : il ne touche pas à ces données. **Pour filmer, utiliser une base vide** : un second projet Docker Compose, avec ses propres volumes, démarré à la place de la stack habituelle (les deux ne peuvent pas tourner ensemble : mêmes ports et même nom de réseau).

```powershell
# Procédure non testée. Les données de la stack habituelle sont conservées (pas de « -v »).
docker compose --profile dev down                    # arrête la stack habituelle
docker compose -p mmm-demo --profile dev up -d       # démarre une stack vierge (volumes préfixés mmm-demo_)
# attendre que api, front et postgres soient « healthy » (docker compose -p mmm-demo --profile dev ps),
# puis lancer le seeder dans CETTE stack :
docker compose -p mmm-demo --profile dev exec -e DEMO_USER_PASSWORD api npm run seed:demo -- --confirm

# Après le tournage : revenir à la stack habituelle
docker compose -p mmm-demo --profile dev down        # sans « -v » : le jeu de démo reste disponible
docker compose --profile dev up -d
```

Dans cette stack, **toutes les commandes du seeder de ce document prennent `-p mmm-demo`** (juste après `docker compose`). Le premier démarrage est plus long (installation des dépendances et migrations de la base). Contrôle avant la prise : la page Exercices de `lea.creation` est vide, et la liste des matières ne contient que `Anglais`, `Mathématiques` et `Physique-Chimie`.

Hors Docker (API lancée en natif avec `npm run dev` sur un PostgreSQL local), la forme équivalente est `npm run seed:demo -- --confirm` depuis `my_memo_master_api`, avec `DEMO_USER_PASSWORD` dans le `.env` racine ; la ligne « Base visée » doit alors nommer le PostgreSQL de cette API.

- **`DEMO_USER_PASSWORD` doit être défini** (fichier `.env` à la racine du dépôt, ou variable d'environnement). C'est le mot de passe de **tous** les comptes. Ne l'afficher à l'écran à aucun moment du tournage : le saisir hors champ, ou couper au montage.
- **Lire la ligne « Base visée : … »** que le script affiche en premier. Elle doit nommer la base de tournage. Si `PG_HOST` est défini dans le `.env`, c'est un PostgreSQL ; sinon un fichier SQLite. Si la base nommée n'est pas la bonne, arrêter.
- Le script refuse de tourner en production et en préproduction. Il supprime puis recrée **uniquement** les comptes `@demo.mymemomaster.local` et leurs données : il est sans danger pour les autres données de la base.
- Il ne démarre ni l'API ni le front. L'API doit tourner sur la même base, et le **service IA** (Mistral) doit être joignable : les cartes à réponse libre sont corrigées par l'IA.
- Le seeder doit être relancé **après chaque prise** : ce que la prise crée ou fait (cartes, séances, parcours de révision) fait partie des données de démo et serait supprimé au prochain lancement, mais il fausserait la prise suivante tant qu'il reste.

### Comptes

Tous en `@demo.mymemomaster.local`, mot de passe `DEMO_USER_PASSWORD` :

| Identifiant | Rôle |
|-------------|------|
| `lea.creation` | Étudiante, **compte vierge** (aucun contenu, visite de l'interface non vue) — vidéo 1 |
| `lea` | Étudiante, compte **rempli** — vidéos 2, 3 et côté étudiant de la 4 |
| `martin` | Enseignant (M. Martin) |
| `gerante` | Gérante de l'établissement « Lycée Démo Jean-Moulin » (rôle Admin établissement) |
| `admin` | Administrateur de la plateforme |
| `ines`, `karim`, `sarah`, `tom` | Autres étudiants de la classe |

L'adresse complète s'écrit par exemple `lea@demo.mymemomaster.local`.

**Double authentification** : elle est **obligatoire** pour `admin` et `gerante`. À la connexion, un champ « Code de vérification » apparaît et un code est envoyé par email. Deux solutions : disposer d'une boîte mail joignable pour ces adresses (peu probable avec des adresses en `.local`), ou désactiver la double authentification pour la durée du tournage. **Choisir la seconde et le dire dans la voix off de la vidéo 4 sans la montrer.** Avec la stack Docker : ajouter `TWO_FACTOR_DISABLED=true` au fichier `.env` à la racine, puis recréer l'API (`docker compose --profile dev up -d api`). Retirer cette ligne après le tournage (le compose rappelle de ne la poser que sur une stack jetable ; elle est ignorée si `NODE_ENV=production`).

---

## 2. Règles de tournage communes

- Résolution 1920×1080, navigateur à jour, zoom 110 % ou 125 %, fenêtre propre (pas de barre de favoris ni d'extensions visibles). Thème clair.
- Une fenêtre de navigation privée **par compte** quand un script change de compte (vidéo 4) : on évite les déconnexions à l'écran.
- Curseur visible, gestes lents, **une seconde de pause** après chaque clic qui change l'écran.
- Ne jamais montrer le mot de passe, ni l'adresse e-mail réelle de quelqu'un.
- Voix off : environ **130 mots par minute**. Poser la voix, ne pas lire les boutons : dire pourquoi on fait l'action. Les textes ci-dessous sont déjà au bon format, ne pas les rallonger.
- Les temps entre crochets sont des **cibles**. Le temps réel d'une réponse de l'IA varie : **couper l'attente au montage** et l'annoncer à l'écran (« accéléré »).
- Chaque vidéo commence par une **carte-titre de 3 secondes** (titre de la vidéo) et finit par une **phrase de conclusion** déjà écrite dans le script.
- Une action marquée **⚠ à confirmer à l'écran** vient d'une lecture du code : si l'écran diffère, adapter le geste (pas le message) et le noter dans le compte rendu de tournage.

## 3. Compte rendu attendu de l'agent de tournage

Après chaque prise, noter dans `docs/demos/COMPTE_RENDU_TOURNAGE.md` (à créer) :
- la vidéo, la date, la base visée ;
- chaque action qui a **échoué ou différé** de ce qui est écrit (texte du bouton, résultat inattendu) ;
- chaque donnée **manquante ou incohérente** dans le jeu de démo ;
- la durée réelle de la prise.

Ces retours servent à corriger les scripts et le seeder.

## 4. Fichiers utiles

- Extrait de cours pour la génération IA (séquence bonus de la vidéo 1) : `my_memo_master_api/seeds/demo/cours-physique-forces.txt`.
- Document à déposer comme ressource de cours (vidéo 4) : `cours_exemples/Thermodynamique.pdf` (à la racine du dépôt).
