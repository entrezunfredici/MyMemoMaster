# W-02.01 — Étude juridique : notes saisies et produites dans MyMemoMaster

| | |
|---|---|
| Fonctionnalité | W-02 — Résultats scolaires (V3, hors périmètre MVP) |
| Statut | **Projet à relire** par le chef de projet et un DPO ou juriste. Ce n'est pas un avis juridique. |
| Date des vérifications | 30 novembre 2026 |
| Droit examiné | RGPD et droit français |

## 1. Positionnement de la première version

- **Aucun accès ni connexion à un ENT**, ni à Pronote, EcoleDirecte ou autre logiciel.
- C'est une **fonction établissement**, désactivée par défaut, que chaque établissement choisit d'activer.
- Elle porte sur les **notes et la moyenne personnelle** uniquement. Pas de vie scolaire, pas d'accès parents.
- Une note vient de l'une de deux sources : le résultat d'une **série d'exercices créée comme évaluation** par l'enseignant, ou une **note saisie par l'enseignant**.
- Les résultats d'un étudiant ne sont consultables que par **lui-même, son enseignant et son établissement**. Aucune note publique.
- L'établissement peut **exporter** les notes au format JSON.

## 2. Conclusion

| Question | Réponse proposée |
|---|---|
| Est-ce légalement possible ? | **Oui, sous conditions.** Nous n'avons identifié aucune interdiction pour un éditeur privé agissant pour le compte d'un établissement. La recherche n'est pas exhaustive. |
| Rôle de chacun | L'établissement est responsable du traitement ; MyMemoMaster est son sous-traitant. |
| Peut-on l'ouvrir avec l'application actuelle ? | **Non.** Des failles d'accès sont à corriger et les comptes ne sont pas rattachés à un établissement (§9). |
| Analyse d'impact (AIPD) | **Requise à notre lecture**, portée par l'établissement avec l'aide de MyMemoMaster. |
| Ces notes sont-elles « officielles » ? | Seulement si l'établissement les désigne comme telles. La V1 ne produit **pas** de bulletin officiel. |

## 3. Périmètre de données

| Donnée | V1 | Motif |
|---|---|---|
| Évaluation : matière, intitulé, barème, coefficient, date, période | Oui | Cœur du besoin |
| Note de l'étudiant, avec sa source (série d'exercices ou saisie) | Oui | Idem |
| Moyenne personnelle | Oui, calculée | Idem |
| Réponses de l'étudiant à une évaluation sur série | Oui | Nécessaires pour revoir et contester la note |
| Appréciations et commentaires libres | **Non** | Peuvent révéler la santé ou la situation personnelle (art. 9) |
| Absences, retards, sanctions | **Non** | Hors V1 |
| Moyenne de classe, rang, classement | **Non** | Non demandé ; une moyenne de petit groupe permet de deviner des notes |
| INE, NIR, date de naissance complète, photo | **Non** | Minimisation (art. 5.1.c) |

Une note n'est pas en elle-même une donnée sensible au sens de l'article 9, mais elle est à fort enjeu pour la personne.

**Moyenne personnelle (proposition)** : notes ramenées sur 20 et pondérées par coefficient, par matière et par période. Une évaluation non rendue ou une dispense ne vaut pas zéro sans décision de l'enseignant. La règle est affichée à l'étudiant.

## 4. Responsabilités et base légale

### Répartition

| | Établissement | MyMemoMaster |
|---|---|---|
| Rôle | Responsable du traitement | Sous-traitant (art. 28) |
| Décide d'activer, des finalités, des destinataires, des durées | Oui | Non |
| Informe les personnes et répond à leurs demandes | Oui | Assiste |
| AIPD | La réalise | Fournit les éléments (art. 28.3.f) |
| Registre | Art. 30.1 | Art. 30.2 |
| Violation de données | Notifie la CNIL sous 72 h | Prévient l'établissement sans délai injustifié (art. 33.2) |

**Le point le plus structurant** : MyMemoMaster est déjà responsable du compte et des données de révision de l'étudiant. Pour les notes d'établissement, il devient sous-traitant. Les deux ensembles doivent rester **séparés** :

- aucune réutilisation des notes pour les statistiques personnelles, la gamification, les rappels ou la personnalisation ;
- la suppression du compte personnel par l'étudiant **ne supprime pas à elle seule** les notes que l'établissement doit conserver ;
- à la fin du contrat, restitution ou suppression selon le choix de l'établissement (art. 28.3.g).

### Base légale (à déterminer par chaque établissement)

| Établissement | Base envisageable |
|---|---|
| Public, ou privé chargé d'une mission d'intérêt public | Mission d'intérêt public (art. 6.1.e) |
| Autre établissement privé | Contrat de scolarité (art. 6.1.b) ou intérêt légitime (art. 6.1.f), à valider |

**Le consentement de l'étudiant n'est pas adapté** : face à son établissement, il peut difficilement refuser librement. La fonction n'est pas une option que l'étudiant accepte, mais il doit en être informé (art. 13 et 14).

## 5. Qui voit, qui saisit, qui exporte

| Rôle | Consultation | Écriture | Export JSON |
|---|---|---|---|
| Étudiant | Ses notes et sa moyenne uniquement | Répond aux évaluations | Les siennes, via l'export de ses données |
| Enseignant | Notes des évaluations qu'il gère, pour ses classes | Crée, saisit, corrige, publie | Non en V1 |
| Établissement (personne habilitée) | Notes de ses étudiants | Non en V1 | Oui |
| Autres étudiants, autres enseignants, groupes informels | Aucune | Aucune | Aucun |
| Autres établissements | Aucune | Aucune | Aucun |
| Parents | Aucune en V1 | Aucune | Aucun |
| Administrateur de la plateforme | **Aucun accès au contenu** | Aucune | Aucun |

Le support technique n'accède aux données que sur instruction écrite de l'établissement, avec trace.

Aucun lien public ni partage par l'application. Cela ne retire pas le droit d'accès : l'étudiant peut demander ses données à l'établissement.

### Export JSON par l'établissement

- Réservé à une personne habilitée, avec authentification renforcée.
- Limité à ses étudiants, filtrable par classe et période.
- Format versionné et documenté : étudiant (nom, e-mail), classe, matière, évaluation, note, barème, coefficient, date, source.
- Fichier produit à la demande, sans copie conservée sur le serveur ni lien partageable.
- Chaque export est journalisé (qui, quand, quel périmètre).
- Une fois téléchargé, le fichier relève de la responsabilité de l'établissement : le contrat et l'écran d'export le rappellent.

## 6. Notes issues des séries d'exercices

Une évaluation notée n'est pas un exercice de révision. Elle doit être **distincte**, avec les garanties suivantes.

| Sujet | Exigence |
|---|---|
| Information | L'étudiant sait **avant de commencer** que le résultat sera une note transmise à l'établissement |
| Séparation | Un exercice de révision ne devient jamais une note, et ses résultats passés ne sont jamais repris |
| Correction humaine | L'enseignant voit les réponses, peut modifier la note et la publie : pas de note définitive purement automatique (art. 22) |
| Contestation | Réponses conservées avec la note ; historique des modifications |
| Stabilité | Questions et barème figés dès le premier passage ; supprimer la série ne supprime pas les notes |
| Intégrité | Nombre de tentatives défini ; réponses attendues jamais envoyées au navigateur avant la fin de l'évaluation |
| Données de révision | Une évaluation n'alimente ni statistiques personnelles, ni badges, ni séries de jours, ni planning |

### Correction automatique et IA

- Les QCM, textes à trous et remises en ordre sont corrigés par **comparaison exacte** : ce n'est pas de l'IA.
- Les **questions ouvertes** sont corrigées par **Mistral AI**, avec un modèle local en repli. Ce fonctionnement est **conservé** pour les évaluations.

**Ce que Mistral reçoit** : la consigne de correction, la question, les réponses attendues et la réponse de l'étudiant. D'après la construction du message dans le code, il ne reçoit ni nom, ni e-mail, ni classe, ni notes enregistrées, ni moyenne.

**Ce que cela ne règle pas** :

- La réponse de l'étudiant reste une donnée personnelle, et peut contenir ce qu'il y écrit de lui-même.
- Même sans lire les notes, Mistral **propose** les points d'une question ouverte, qui entrent dans la note. À notre lecture, c'est une IA qui évalue les acquis d'apprentissage, catégorie « haut risque » du règlement européen sur l'IA (annexe III). Cela n'interdit pas l'usage, mais crée des obligations (gestion des risques, documentation, journalisation, contrôle humain, évaluation de conformité) qui pèseraient probablement sur MyMemoMaster comme fournisseur du système. Selon des [sources secondaires](https://www.quantic-avocats.com/2026/07/22/ai-act-digital-omnibus-report-obligations-haut-risque/), elles s'appliquent au 2 décembre 2027. **Qualification à faire confirmer par un juriste** ; le texte n'a pas été relu.

**Conditions proposées** :

- L'enseignant relit la correction et **valide la note avant publication** ; il peut la modifier.
- L'étudiant sait avant de commencer qu'une IA corrige les questions ouvertes.
- Mistral figure parmi les sous-traitants ultérieurs au contrat (conditions de conservation, de localisation et de non-entraînement à vérifier).
- L'établissement ou l'enseignant peut désactiver la correction par IA et corriger à la main.

## 7. Mineurs, étudiants majeurs et parents

- Le public post-bac comprend des **BTS et des CPGE en lycée**, et peut comprendre des étudiants de 17 ans.
- La règle des 15 ans ne s'applique pas à la base légale retenue : elle concerne le consentement à un service en ligne ([art. 45 de la loi n° 78-17](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000037823135)). La protection renforcée des mineurs reste à prendre en compte dans l'AIPD.
- **Parents** : aucun accès en V1. L'établissement peut avoir des obligations d'information envers eux, avec des règles particulières pour les majeurs ; les sources consultées ne concordent pas. **Il les informe par ses moyens habituels**, et le contrat doit le dire.

## 8. Règles propres au scolaire

| Sujet | Constat | Conséquence |
|---|---|---|
| Notifications | Une [circulaire de 2025](https://www.education.gouv.fr/bo/2025/Hebdo28/MENE2519904C) prévoit que les ENT et logiciels de vie scolaire suspendent la diffusion de nouvelles informations le soir et en fin de semaine | À prévoir si la publication d'une note déclenche une notification. Lue par résumé de recherche : champ d'application à vérifier. |
| Doctrine technique du numérique pour l'éducation | Le ministère publie un [référentiel](https://www.education.gouv.fr/sites/default/files/2025-09/doctrine-technique-du-num-rique-pour-l-ducation---r-f-rentiel-du-num-rique-responsable-pour-l-ducation-439554.pdf) ; selon un résumé de recherche, le décret n° 2025-1165 l'impose aux collèges et lycées publics | **Non lu.** À lire avant de proposer la fonction à un lycée public : des exigences de sécurité et d'interopérabilité pourraient s'appliquer à l'éditeur, y compris à l'export. |
| ENT (arrêté du 30 novembre 2006) | Sans connexion à un ENT, MyMemoMaster n'en reçoit aucune donnée | Un juriste doit dire si la fonction fait de MyMemoMaster un service relevant de ce cadre. |

## 9. État actuel du code : ce qui manque

Constats par lecture du code, sans essai en conditions réelles.

### Failles existantes, à corriger indépendamment de W-02

| Constat | Conséquence |
|---|---|
| Les routes de lecture des questions (`GET /questions`, `/questions/:id`, `/questions/tests/:testId`, `/questions/correction/:id`) ne demandent **aucune authentification**, et le contenu des questions inclut les réponses attendues | Les questions et leurs réponses sont lisibles sans compte. **Bloquant** pour toute évaluation notée. |
| Les analyses de groupe (`/:id/kpi` et `/:id/kpi/students`) sont ouvertes à tout compte « admin établissement », sans vérifier que le groupe est le sien | Un établissement peut voir noms, e-mails et résultats d'étudiants d'un autre |
| L'assignation d'une série à des groupes ne vérifie pas que l'auteur y enseigne | Une évaluation pourrait être imposée à une classe étrangère |

### Manques pour la fonction

| Constat | Conséquence |
|---|---|
| `User` et `ClassGroup` n'ont aucun rattachement à un établissement | **Bloquant** : cloisonnement impossible |
| Le périmètre d'un établissement est déduit des groupes créés par son gérant ([limite connue](../docs/DOC_administration_etablissements.md)) | Idem |
| Tout utilisateur connecté peut créer un groupe classe | Aucune note ne doit exister dans un groupe informel |
| Une série d'exercices n'a pas de mode « évaluation » ; seuls le score et le total sont enregistrés, pas les réponses | Correction humaine et contestation impossibles |
| La soumission renvoie immédiatement les réponses attendues et alimente badges et planning | Incompatible avec une évaluation |
| L'administrateur plateforme a un accès complet aux routes établissement | Ne pas reproduire ce modèle |
| Aucun chiffrement applicatif de champ trouvé dans l'API | À ajouter ou à écarter par décision motivée dans l'AIPD |
| La [politique de confidentialité](../docs/mobile/POLITIQUE_CONFIDENTIALITE_BROUILLON.md) est un brouillon | À finaliser et compléter |

## 10. Exigences avant mise en service

### Juridiques et organisationnelles

| # | Exigence |
|---|---|
| J1 | Identifier la structure juridique qui signe pour MyMemoMaster |
| J2 | Contrat de sous-traitance par établissement (art. 28), avec la liste des sous-traitants ultérieurs |
| J3 | Activation par une personne habilitée de l'établissement, avec preuve datée et contrat signé au préalable |
| J4 | AIPD validée avant la première donnée réelle (évaluation ou notation, données très personnelles, personnes vulnérables si mineurs) |
| J5 | Modèle de notice d'information fourni à l'établissement |
| J6 | Procédure pour les demandes de droits et les violations de données |
| J7 | Durées de conservation fixées par écrit par l'établissement |
| J8 | Préciser au contrat que l'outil ne remplace ni le bulletin officiel, ni le livret scolaire, ni l'information des parents |

La [liste CNIL des traitements à AIPD obligatoire](https://www.cnil.fr/sites/cnil/files/atoms/files/liste-traitements-aipd-requise.pdf) n'a pas de ligne correspondant exactement à ce cas ; l'obligation vient du [cumul d'au moins deux critères](https://www.cnil.fr/fr/ce-quil-faut-savoir-sur-lanalyse-dimpact-relative-la-protection-des-donnees-aipd).

### Techniques

| # | Exigence |
|---|---|
| T0 | Corriger les trois failles du §9 |
| T1 | Rattachement explicite des comptes et des classes à un établissement |
| T2 | Fonction désactivée par défaut, activable par établissement |
| T3 | Droits du §5 vérifiés côté API, avec tests de cloisonnement entre établissements, enseignants et étudiants |
| T4 | Évaluation distincte de l'exercice de révision, avec les garanties du §6 |
| T5 | Journal des consultations, modifications et exports, sans le contenu des notes |
| T6 | Aucun texte libre saisi par l'enseignant sur un étudiant |
| T7 | Aucune note dans les logs, métriques, e-mails ou notifications push |
| T8 | À Mistral AI : uniquement la question, les réponses attendues et la réponse à corriger. Jamais d'identité, de note enregistrée ni de moyenne. Correction par IA désactivable, note validée par l'enseignant |
| T9 | Exclusion du consentement KPI existant et de toute gamification |
| T10 | Export JSON selon le §5 ; purge selon les durées de l'établissement ; sort des sauvegardes documenté |
| T11 | La suppression du compte personnel n'efface pas les notes que l'établissement doit conserver |
| T12 | Authentification renforcée imposée aux enseignants et aux personnes habilitées |
| T13 | Chiffrement en transit et au repos ; données fictives uniquement hors production |

**Hébergement** : le stockage objet configuré est chez Infomaniak, en Suisse selon l'adresse du service ; la Suisse bénéficie d'une [décision d'adéquation](https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection/adequacy-decisions_en). La localisation de la base et des sauvegardes est à confirmer, et un établissement peut avoir ses propres exigences.

## 11. Écart avec le planning

Les tâches W-02.02 à W-02.06 ont été écrites pour un connecteur ENT.

| Tâche actuelle | Proposition |
|---|---|
| W-02.02 Étude technique ENT, formats, protocoles | Conception : rattachement établissement, rôles, modèle des évaluations et des notes |
| W-02.03 Connecteur ENT | API des évaluations, saisie des notes, export JSON |
| W-02.04 Stockage sécurisé et chiffrement | Conserver |
| W-02.05 Consultation des résultats | Conserver, avec les écrans enseignant et établissement |
| W-02.06 Tests conformité RGPD | Conserver (accès, suppression, portabilité, cloisonnement) |

La charge est à rechiffrer : rattachement établissement, mode évaluation et écrans de saisie n'étaient pas prévus.

**Reporté** : connexion ENT, vie scolaire, appréciations, accès parents. Chaque ajout demandera une mise à jour de cette étude et de l'AIPD.

## 12. Questions à trancher

1. Correction par Mistral dans les évaluations : un juriste confirme-t-il la qualification « haut risque », et le projet accepte-t-il les obligations qui en découlent ?
2. L'enseignant doit-il pouvoir exporter les notes de ses classes ?
3. Quels établissements sont visés en premier : lycée (BTS, CPGE), université, école privée, organisme de formation ?
4. Quelle structure juridique porte MyMemoMaster ?
5. Qui valide cette étude ?

## 13. Limites de cette étude

**Non lu** : doctrine technique du numérique pour l'éducation et décret n° 2025-1165 ; textes sur l'information des parents ; règles propres à l'enseignement supérieur (examens, conservation des notes et des copies) et aux organismes de formation ; texte du règlement IA. Les articles du RGPD sont cités sans relecture du texte à cette date.

## Validation

| Rôle | Nom | Date | Décision |
|---|---|---|---|
| Chef de projet | | | |
| DPO ou juriste | | | |
