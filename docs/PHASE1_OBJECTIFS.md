> **English summary.** Internal checklist of Phase 1 (data and detection engine), written in French during the hackathon and updated at each step. A box is ticked only when checked on the files or by a reproducible command. It lists how to rebuild everything (`build_cell_lines_db.py`, unit tests, `audit_preprints.py fetch` and `scan`, `evaluate_validation.py`) and records that Phase 1 was finished on 2026-12-12 at 23:30 GMT with engine v2 after human labelling, with two stated limits.

---

*Original document (French) below.*

# Phase 1 (Data) : suivi des objectifs

Écrit pour : l'équipe CellLedger (suivi interne, mis à jour à chaque étape).
Règle : une case n'est cochée que si c'est vérifié sur les fichiers ou par une commande reproductible. Sinon : `[ ]` et on dit pourquoi.

Dernière mise à jour : 2026-12-12, 23:30 GMT (moteur v2, après l'étiquetage humain). **Phase 1 terminée**, avec deux limites assumées (lignes 26 et 56).

## Comment tout régénérer

```bash
.venv/bin/python scripts/build_cell_lines_db.py          # data/cell_lines_db.json (besoin des 2 fichiers bruts, hors dépôt)
.venv/bin/python -m unittest discover -s tests            # tests hors-ligne, dont 25 pièges et 13 vrais cas
.venv/bin/python scripts/audit_preprints.py fetch         # réseau, environ 10 min, ajoute au cache data/raw/
.venv/bin/python scripts/audit_preprints.py scan          # environ 20 s : public/reports.json (+ échantillon, jamais réécrit s'il est étiqueté)
.venv/bin/python scripts/evaluate_validation.py        # précision à partir des étiquettes humaines
```

## Objectif 1. Base de données unifiée

- [x] Sources brutes hors dépôt (`cellosaurus.obo.txt`, xlsx ICLAC). Le xlsx reste dans l'historique (auto-sync de 18:22). La licence CC BY-NC-ND 4.0, trouvée par Loïc, autorise une copie conforme non commerciale avec attribution : voir `human-request.md` A1.
- [x] Cellosaurus : statuts `Contaminated`, `Misidentified`, `Misidentified/contaminated` uniquement. Table 3 ignorée.
- [x] Comptes ICLAC vérifiés sur le fichier : 560 / 48 / 1. Normalisation `CVCL＿ZV94` et `CVCL_1637 / CVCL_X507`.
- [x] 3 niveaux : `CRITICAL_NO_STOCK` 559, `ACTIONABLE_REPLACEMENT` 48, `CELLOSAURUS_CONTAMINATED` 575 (1 182 entrées). Correction de jointure U-87 MG (ICLAC-00535) : le niveau Table 2 était posé sur la lignée authentique d'Uppsala (CVCL_GP63) au lieu du stock ATCC mal identifié (CVCL_0022). Corrigé et documenté dans `scripts/build_cell_lines_db.py`.
- [x] Synonymes, fautes d'orthographe connues, sexe, maladie, taxon, catalogues ATCC / DSMZ / ECACC / JCRB / RIKEN.
- [x] **Nouveau :** chaque alias a un mode (`off` / `strict` / `normal`) avec la raison écrite. 35 alias désactivés (nombres seuls, phrases descriptives, homonymes dominants comme HEK et HAP1).
- [x] Licence Cellosaurus CC BY 4.0 (en-tête du fichier), attribution dans `meta.attribution`.
- [x] `Authentic Stock Location` : affiché seulement quand c'est une banque + un numéro de catalogue (23 des 48 lignes Table 2). **Limite assumée** : pour les 25 autres, on renvoie vers ICLAC au lieu d'inventer un stock.
- [x] Niveau 3 : on ne dit jamais « nouvelles contaminations » (sur 576 entrées avant la correction U-87 MG, 351 sont des dérivées d'un parent contaminé et 532 n'ont aucune référence PubMed dans Cellosaurus). Libellé validé par Loïc : « Flagged by Cellosaurus v57.0 (not in ICLAC v14 Register) » (`human-request.md` B2).

## Objectif 2. Détection

- [x] Source : **littérature en accès ouvert, revues + preprints 2025-2026, via Europe PMC** (décision équipe, après l'Incident 1).
- [x] Section Methods seule, phrase exacte conservée avec la position du nom. Papier sans Methods ou sans XML : compté à part.
- [x] **Moteur v2** (`scripts/detector.py`) : preuve d'entité obligatoire, noms courts stricts, frontières de noms, contexte de réactif, abréviations, espèce, RRID. Chaque rejet a une raison comptée dans `reports.json`.
- [x] Règles figées par le commit `9ff0f42` **avant** de télécharger le jeu de validation.
- [x] Homonymes : `HOMONYM_VERIFY_ID` (alias partagé avec une lignée hors base) ou `MULTIPLE_DB_CANDIDATES`. Un RRID tranche.
- [x] Faux positif évité : une phrase qui critique la lignée donne `FALSE_POSITIVE_AVOIDED` (vrai cas trouvé : une revue systématique qui critique CNE-2 et SUNE1).
- [x] `IMPOSSIBLE_STR_CLAIM` vu sur un vrai cas : article du 2026-12-03, SMMC-7721 + « All cell lines were STR-authenticated ».
- [x] OpenAlex : recherche par DOI puis PMID puis PMCID, cache 24 h, date de récupération affichée, sur chaque rapport publié (module de l'autre agent, commit `7ec38c0`). Libellé : « bibliographic attention, not confirmed reuse ».
- [x] Tests hors-ligne : 25 phrases pièges tirées de vraies erreurs, 13 vrais usages, règles STR, critique, RRID, extraction Methods, entrées invalides en 4xx.
- [x] Recherche par DOI / PMID et PDF testée le 2026-12-12 avec le moteur v2 :
  - `lookup --doi 10.1186/s43556-026-00700-4` : SMMC-7721, critique + contradiction STR, OpenAlex ok (28 s) ;
  - `lookup --pmid 42851861` : BT-20, Table 2 (13 s) ;
  - DOI ou PMID invalide : erreur 400 avec un message clair ;
  - `pdf` : PDF de test construit à partir du texte Methods du cas démo (Europe PMC refuse le téléchargement automatique des PDF, code 403, non contourné). SMMC-7721 + STR détectés ; HeLa et L-02 dans le résumé et BEL-7402 dans la discussion sont bien ignorés. Pas encore testé sur un vrai PDF d'éditeur.
  - **Attention web :** une recherche par DOI/PMID prend 13 à 28 s (texte intégral Europe PMC). Elle ne tient pas dans la limite de 10 s d'une fonction Vercel par défaut. Le calcul lui-même prend moins d'une seconde : c'est le téléchargement qui est lent.

## Objectif 3. Export JSON

- [x] `public/reports.json` : 87 rapports. Chaque rapport porte son jeu (`dataset` : tuning ou heldout) et son type (`doc_type`).
  - Mise à jour 2026-12-12 : 67 rapports (63 signalés), held-out uniquement. Les 17 articles de réglage ne sont plus publiés. La revue humaine (`data/validation_sample_50.csv`) retire 3 faux positifs et 1 drapeau STR, journalisés dans `meta.human_review`. Statistiques inchangées (calculées avant ce filtre). La méta contient les sources, les comptes de littérature, un bloc `honesty`, les limites et les rejets par règle.
- [x] Cas démo (`meta.demo_candidates`), tous de vrais articles **à relire par un humain avant la vidéo** :
  - critique : `43127129`, SMMC-7721 + affirmation STR, publié le 2026-12-03 ;
  - réparable : `42851861`, BT-20 (stock authentique ATCC HTB-19) ;
  - faux positif évité : `40217097`, revue systématique qui *critique* CNE-2 et SUNE1 ;
  - papier propre : `39882260`.

## Objectif 4. Échantillon d'audit manuel

- [x] `data/validation_sample_50.csv` : 50 lignes, **uniquement des papiers jamais vus pendant le réglage**. Strates : 24 détections de l'échantillon général (A1), 14 détections de la recherche ciblée (A2), 8 « nom présent hors Methods, non signalé » (B), 4 contrôles (C).
- [x] Étiquetage humain (`human-request.md` A2), par Loïc, 2026-12-12.
- [x] Précision calculée : `scripts/evaluate_validation.py` -> `data/validation_metrics.json`, repris dans `public/reports.json` (`meta.honesty.precision_recall`).
- [ ] Rappel : non mesuré (seulement 12 cas de contrôle). À dire tel quel.

## Incident 1 (résumé)

Le moteur v1 a signalé 122 papiers sur 403 (30 %), surtout à tort (`horse serum`, `HEK 293T`, `[19]`, `T1`...). La source « preprints seuls » couvrait environ 7 % des preprints. Correction : moteur v2, passage aux revues + preprints, séparation réglage / validation. Détails : `docs/INCIDENT_01_FAUX_POSITIFS.md`.

## Questions de validation du concept

### Q1. Combien de publications faut-il analyser pour trouver une utilisation critique ?

Jeu de validation, échantillon général : **256 articles avec une section Methods lisible** (presque tous des articles de revues en accès ouvert mentionnant des lignées cellulaires, 2025-2026). Source : `public/reports.json`, `meta.concept_stats`.

| Mesure (détections automatiques) | Papiers | Taux | IC 95 % (Wilson) | 1 papier sur |
|---|---|---|---|---|
| Au moins une lignée problématique | 24 | 9,4 % | 6,4 - 13,6 % | 11 |
| Lignée Table 1 (aucun stock sain) | 9 | 3,5 % | 1,9 - 6,6 % | **28** |
| Lignée Table 2 (stock sain existe) | 14 | 5,5 % | 3,3 - 9,0 % | 18 |
| Lignée signalée par Cellosaurus seul | 2 | 0,8 % | 0,2 - 2,8 % | 128 |
| `IMPOSSIBLE_STR_CLAIM` | 1 | 0,4 % | 0,1 - 2,2 % | 256 |

(Table 2 et Cellosaurus seul : après la correction U-87 MG, un papier avec `RRID:CVCL_0022` passe du niveau 3 à la Table 2.)

**Après vérification humaine** (les 24 détections de l'échantillon général ont toutes été étiquetées : c'est un recensement, pas un tirage) :

| Mesure confirmée par l'humain | Papiers | Taux | IC 95 % (Wilson) | 1 papier sur |
|---|---|---|---|---|
| Utilise une lignée problématique | 21 / 256 | 8,2 % | 5,4 - 12,2 % | 12 |
| Utilise une lignée Table 1 (aucun stock sain) | 8 / 256 | 3,1 % | 1,6 - 6,0 % | **32** |

**Réponse à Q1 :** dans cet échantillon, il faut analyser environ **32 articles** de culture cellulaire en accès ouvert pour trouver une utilisation d'une lignée sans stock authentique (IC 95 % : 1 sur 17 à 1 sur 63). C'est un minimum, car le rappel n'est pas mesuré.

Limites : population = articles qui mentionnent « cell line(s) » ou « cell culture » ; tirage = premiers résultats Europe PMC de chaque mois, pas un tirage uniforme ; Methods seulement, donc le rappel est incomplet ; les papiers trouvés par recherche ciblée sont exclus de ce calcul.

Comparaison, à ne pas compter comme mesure (sur-apprentissage) : sur le jeu de réglage (preprints seuls), le moteur v2 signale 16 papiers sur 403 (4 %). Cela suggère que les preprints contiennent moins ces lignées que les revues.

### Q2. Combien de faux positifs pour 100 détections ?

**Réponse : 7,9 faux positifs pour 100 détections** (3 sur 38 ; précision 92 %, IC 95 % 79-97 %). Étiquettes de Loïc, `data/validation_metrics.json`.

| Strate | Correctes | Précision | IC 95 % |
|---|---|---|---|
| A1 échantillon général | 21 / 24 | 88 % (12,5 FP pour 100) | 69 - 96 % |
| A2 recherche par nom de lignée | 14 / 14 | 100 % | biaisé vers ces noms |
| Contradiction STR confirmée | 1 / 2 | trop peu de cas | |
| Oublis, strate B (nom hors Methods, non signalé) | 1 / 8 | | |
| Oublis, strate C (contrôle) | 0 / 4 | | |

Les 3 faux positifs : un article de méta-recherche qui *étudie* des lignées mal identifiées (BGC-823, BEL-7402...) ; U87 cité comme jeu de données DepMap ; BT20 comme données de validation croisée informatique. Les trois sont des **données ou des objets d'étude**, pas du matériel de culture. L'oubli : U-937 dans un panel de 9 lignées AML (le nom n'était pas dans la section Methods lue).

Erreur de drapeau STR (1 sur 2) : pour HL-7702, le papier dit qu'il n'existe *pas* de profil STR validé et vérifie l'identité autrement. La négation n'a pas été reconnue.

Limites : un seul étiqueteur, membre de l'équipe, qui voyait la sortie automatique ; quelques lignes jugées sur la phrase seule ; 38 détections, donc un intervalle large.

## Points ouverts

1. Fait : étiquetage (A2), licence ICLAC (A1, option a), libellés (B2), sources (B1).
2. Moteur v3, s'il y a le temps : traiter les « données, pas des cellules » (DepMap, validation croisée), les listes de méta-recherche, la négation « no validated STR profile ». Ne l'annoncer qu'avec une nouvelle validation.
3. Après étiquetage : corriger les erreurs dans un moteur v3, puis valider de nouveau sur de nouveaux papiers. Ne jamais utiliser les 50 lignes étiquetées à la fois pour régler les règles et pour les mesurer.
