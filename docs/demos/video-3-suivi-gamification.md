# Vidéo 3 — Suivi et gamification (≈ 4 min)

**Message** : l'étudiant voit sa progression réelle et reste motivé sans tricher, parce que les indicateurs reposent sur du temps réellement travaillé ; il garde la main sur ce qu'il affiche et sur ce qu'il partage.

- **Compte** : `lea@demo.mymemomaster.local` (compte rempli)
- **Seeder avant la prise** : `npm run seed:demo -- --confirm` (sans `--with-today-session`)
- **Départ** : connecté en tant que Léa, sur l'accueil (`/`).
- **Ce que contient le compte** : 19 jours d'activité sur ~25 jours, une série en cours (hier et les jours précédents), **92 cartes déjà revues** (le badge « 100 cartes revues » tombe après 8 cartes de plus), 5 badges déjà obtenus (Premier élan, 7 jours de suite, Premier pas, Score parfait, Première révision), 3 matières (Physique-Chimie, Mathématiques, Anglais), 7 passages d'exercices dont un 3/3, objectif quotidien réglé (10 cartes, 1 exercice), badges visibles par les enseignants, partage de ses KPI accordé à M. Martin.

**Cette vidéo se tourne dans l'ordre** : la séquence 3.4 (mini-session) change l'état du compte. Ne pas la tourner avant 3.1 à 3.3.

---

## Séquence 3.1 — L'accueil motivant [0:00 – 0:40]

| À l'écran | Voix off |
|-----------|----------|
| **(Carte-titre 3 s)** « Suivre sa progression » | — |
| Accueil de Léa. Montrer successivement, avec le curseur : la **flamme de série** dans l'en-tête (nombre de jours consécutifs), l'**anneau d'objectif quotidien**, la carte **« Défi du jour »** (🎯, avec ses boutons « Réviser mes cartes » et « Faire un exercice »), la carte **« Mes succès »**. | « Dès l'accueil, Léa voit où elle en est : sa série de jours consécutifs, son objectif du jour, un défi quotidien, et ses derniers succès. » |

## Séquence 3.2 — Les indicateurs de progression [0:40 – 1:30]

| À l'écran | Voix off |
|-----------|----------|
| Ouvrir **« Ma progression »** (`/kpi`). Faire défiler lentement : **« Révision & Régularité »** (on y distingue « Prévu » et « Fait »), le **« Temps total de révision »**, le **« Streak actuel »**. | « Cette page distingue ce que Léa prévoit dans son calendrier de ce qu'elle fait vraiment. » |
| Montrer le bloc **« Discipline »** (« Score discipline (30 j) ») puis **« Scores aux exercices »** (exercices passés, score moyen, meilleur score, tendance, courbe des 10 derniers scores). | « Le temps de révision n'est pas déclaré : il est chronométré pendant les sessions de cartes, les exercices et la consultation des cartes mentales. Cocher une case ne suffit pas. » |
| Montrer **« Exercices de classe »** (scores à part) puis **« Succès & Badges »**. | « Les exercices donnés par l'enseignant sont comptés à part : ils ne faussent pas les indicateurs personnels. » |

## Séquence 3.3 — Niveau par matière [1:30 – 1:50]

| À l'écran | Voix off |
|-----------|----------|
| Cliquer **« Voir tous mes badges »** (ou menu Profil → badges, `/profile/badges`). Descendre jusqu'à **« Mes matières »**. Montrer le niveau de chaque matière et la phrase « Prochain niveau : … ». | « Chaque matière a son niveau, avec ce qu'il reste à faire pour passer au suivant. » |

## Séquence 3.4 — Un badge en direct [1:50 – 2:50]

| À l'écran | Voix off |
|-----------|----------|
| Menu → **Flashcards** (`/flashcards`). Sur le système **« Physique — Mécanique »**, cliquer **« Lancer la session »**. | « Il lui manque quelques cartes pour atteindre cent cartes revues. Elle lance une courte session. » |
| Répondre aux cartes avec la **clé de réponses de la vidéo 2** (annexe), en tapant des réponses courtes et exactes pour limiter l'attente de la correction par l'IA. La session en propose 14 : **il en faut au moins 8** de corrigées pour atteindre 100 cartes (92 au départ). Aller au bout des 14 est le plus simple ; on peut aussi cliquer sur « ← Retour » après 9 cartes (une session partielle est comptée). ⚠ à confirmer à l'écran | « Chaque réponse est corrigée par l'application, et la carte change de boîte selon le résultat. » |
| En fin de session, l'écran **« Session terminée ! »** affiche le récapitulatif (« Répartition par boîte », « Dernières erreurs »), puis un **message d'encouragement**. Attendre : la **fenêtre d'obtention de badge** (« 100 cartes revues ») apparaît. La laisser **4 secondes**. ⚠ Si elle n'apparaît pas : noter le nombre de cartes corrigées et relancer le seeder ; le badge exige 100 cartes en tout (92 au départ). | « Et voilà : cent cartes revues. Le badge est attribué à l'instant, pas le lendemain. » |

## Séquence 3.5 — Le profil gamifié [2:50 – 3:30]

| À l'écran | Voix off |
|-----------|----------|
| Revenir sur **`/profile/badges`** (« Mes badges »). Montrer : le **nouveau badge**, la section **« Prochains badges »**, **« Tous les badges »**, puis **« Mon activité »** (calendrier d'activité des 12 dernières semaines, avec la série). Cliquer sur un badge pour ouvrir son détail (« Obtenu avec … »). | « Son profil réunit ses badges, ses prochains objectifs et son calendrier d'activité. Chaque badge indique ce qui l'a débloqué. » |
| Descendre sur **« Réglages de gamification »**. Montrer les options : « Objectif quotidien », « Rappel si ma série est menacée », **« Montrer mes badges à mes enseignants »**, « Animations d'obtention », **« Mode zen »**. | « Tout est réglable. Léa décide ce qu'elle montre à ses enseignants, et peut couper les animations. » |

## Séquence 3.6 — Le mode zen et le consentement [3:30 – 4:00]

| À l'écran | Voix off |
|-----------|----------|
| Activer **« Mode zen »**. La page affiche **« Mode zen activé — Les badges, séries et objectifs sont masqués. Tu les retrouveras quand tu voudras. »** Laisser 3 secondes, puis **désactiver** le mode zen. | « Pour ne pas se mettre la pression, elle peut tout masquer d'un clic. Rien n'est perdu : tout revient quand elle le veut. » |
| Menu → **Classe** (`/classroom`, vue étudiante). Ouvrir l'onglet **« Partage de mes KPI »** : montrer le partage accordé à **M. Martin** (« Toutes mes matières (accès global) ») et le bouton **« Révoquer »**. **Ne pas cliquer sur Révoquer.** | « Ses indicateurs ne sont visibles de son enseignant que si elle l'accepte, par un consentement explicite qu'elle peut retirer à tout moment. C'est ce que montrera la dernière vidéo, côté enseignant. » |
| **(Carte de fin)** « Suite : l'établissement et les enseignants » | — |

---

## Si l'écran diffère de ce qui est écrit

- **La flamme de série affiche 0** : la série est comptée si le dernier jour d'activité est hier ou aujourd'hui. Relancer le seeder (les dates sont calculées depuis la date du jour).
- **Le badge « 100 cartes revues » est déjà obtenu avant la séquence 3.4** : la base a déjà servi à une prise. **Relancer le seeder.**
- **Le défi du jour ou l'anneau d'objectif sont absents** : ils sont masqués si le mode zen est activé. Le désactiver.
- **L'onglet « Partage de mes KPI » est introuvable** : sur `/classroom`, vue étudiante, ⚠ le libellé de l'onglet est à confirmer à l'écran.

## Après la prise

Relancer `npm run seed:demo -- --confirm`.
