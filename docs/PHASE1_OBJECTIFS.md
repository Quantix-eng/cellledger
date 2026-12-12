# Phase 1 (Data) : suivi des objectifs

Écrit pour : l'équipe CellLedger (suivi interne, mis à jour à chaque étape).
Règle : une case n'est cochée que si c'est vérifié sur les fichiers ou par une commande reproductible. Sinon : `[ ]` et on dit pourquoi.

Dernière mise à jour : 2026-12-12, 20:30 GMT (moteur v2, après l'Incident 1).

## Comment tout régénérer

```bash
.venv/bin/python scripts/build_cell_lines_db.py          # data/cell_lines_db.json (besoin des 2 fichiers bruts, hors dépôt)
.venv/bin/python -m unittest discover -s tests            # tests hors-ligne, dont 25 pièges et 13 vrais cas
.venv/bin/python scripts/audit_preprints.py fetch         # réseau, environ 10 min, ajoute au cache data/raw/
.venv/bin/python scripts/audit_preprints.py scan          # environ 20 s : public/reports.json + data/validation_sample_50.csv
```

## Objectif 1. Base de données unifiée

- [x] Sources brutes hors dépôt (`cellosaurus.obo.txt`, xlsx ICLAC). Le xlsx reste dans l'historique (auto-sync de 18:22). La licence CC BY-NC-ND 4.0, trouvée par Loïc, autorise une copie conforme non commerciale avec attribution : voir `human-request.md` A1.
- [x] Cellosaurus : statuts `Contaminated`, `Misidentified`, `Misidentified/contaminated` uniquement. Table 3 ignorée.
- [x] Comptes ICLAC vérifiés sur le fichier : 560 / 48 / 1. Normalisation `CVCL＿ZV94` et `CVCL_1637 / CVCL_X507`.
- [x] 3 niveaux : `CRITICAL_NO_STOCK` 559, `ACTIONABLE_REPLACEMENT` 48, `CELLOSAURUS_CONTAMINATED` 576 (1 183 entrées).
- [x] Synonymes, fautes d'orthographe connues, sexe, maladie, taxon, catalogues ATCC / DSMZ / ECACC / JCRB / RIKEN.
- [x] **Nouveau :** chaque alias a un mode (`off` / `strict` / `normal`) avec la raison écrite. 35 alias désactivés (nombres seuls, phrases descriptives, homonymes dominants comme HEK et HAP1).
- [x] Licence Cellosaurus CC BY 4.0 (en-tête du fichier), attribution dans `meta.attribution`.
- [ ] `Authentic Stock Location` : seulement 23 des 48 lignes Table 2 ont un numéro de catalogue exploitable. Les autres ne sont pas affichées.
- [ ] **Réserve sur le niveau 3 :** « nouvelles contaminations » n'est pas démontré. Sur 576 entrées, 351 sont des dérivées d'un parent contaminé et 532 n'ont aucune référence PubMed dans Cellosaurus. Libellé proposé : « signalée par Cellosaurus, absente du registre ICLAC v14 » (`human-request.md` B2).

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
- [ ] Recherche par DOI / PMID et PDF : code présent, pas encore exécuté sur un vrai cas avec le moteur v2.

## Objectif 3. Export JSON

- [x] `public/reports.json` : 87 rapports. Chaque rapport porte son jeu (`dataset` : tuning ou heldout) et son type (`doc_type`). La méta contient les sources, les comptes de littérature, un bloc `honesty`, les limites et les rejets par règle.
- [x] Cas démo (`meta.demo_candidates`), tous de vrais articles **à relire par un humain avant la vidéo** :
  - critique : `43127129`, SMMC-7721 + affirmation STR, publié le 2026-12-03 ;
  - réparable : `42851861`, BT-20 (stock authentique ATCC HTB-19) ;
  - faux positif évité : `40217097`, revue systématique qui *critique* CNE-2 et SUNE1 ;
  - papier propre : `39882260`.

## Objectif 4. Échantillon d'audit manuel

- [x] `data/validation_sample_50.csv` : 50 lignes, **uniquement des papiers jamais vus pendant le réglage**. Strates : 24 détections de l'échantillon général (A1), 14 détections de la recherche ciblée (A2), 8 « nom présent hors Methods, non signalé » (B), 4 contrôles (C).
- [ ] Étiquetage humain (`human-request.md` A2).
- [ ] Précision et rappel calculés.

## Incident 1 (résumé)

Le moteur v1 a signalé 122 papiers sur 403 (30 %), surtout à tort (`horse serum`, `HEK 293T`, `[19]`, `T1`...). La source « preprints seuls » couvrait environ 7 % des preprints. Correction : moteur v2, passage aux revues + preprints, séparation réglage / validation. Détails : `docs/INCIDENT_01_FAUX_POSITIFS.md`.

## Questions de validation du concept

### Q1. Combien de publications faut-il analyser pour trouver une utilisation critique ?

Jeu de validation, échantillon général : **256 articles avec une section Methods lisible** (presque tous des articles de revues en accès ouvert mentionnant des lignées cellulaires, 2025-2026). Source : `public/reports.json`, `meta.concept_stats`.

| Mesure (détections automatiques, pas encore vérifiées) | Papiers | Taux | IC 95 % (Wilson) | 1 papier sur |
|---|---|---|---|---|
| Au moins une lignée problématique | 24 | 9,4 % | 6,4 - 13,6 % | 11 |
| Lignée Table 1 (aucun stock sain) | 9 | 3,5 % | 1,9 - 6,6 % | **28** |
| Lignée Table 2 (stock sain existe) | 13 | 5,1 % | 3,0 - 8,5 % | 20 |
| Lignée signalée par Cellosaurus seul | 3 | 1,2 % | 0,4 - 3,4 % | 85 |
| `IMPOSSIBLE_STR_CLAIM` | 1 | 0,4 % | 0,1 - 2,2 % | 256 |

**Lecture honnête :** environ 1 article de culture cellulaire sur 28 porterait une lignée Table 1. Ce chiffre ne deviendra une affirmation publique que quand la précision mesurée par l'humain sera connue. Avec une précision de 80 % par exemple, le taux réel serait d'environ 1 sur 35.

Limites : population = articles qui mentionnent « cell line(s) » ou « cell culture » ; tirage = premiers résultats Europe PMC de chaque mois, pas un tirage uniforme ; Methods seulement, donc le rappel est incomplet ; les papiers trouvés par recherche ciblée sont exclus de ce calcul.

Comparaison, à ne pas compter comme mesure (sur-apprentissage) : sur le jeu de réglage (preprints seuls), le moteur v2 signale 16 papiers sur 403 (4 %). Cela suggère que les preprints contiennent moins ces lignées que les revues.

### Q2. Combien de faux positifs pour 100 détections ?

**Pas encore de chiffre.** Il faut l'étiquetage humain des 38 détections de l'échantillon (strates A1 et A2). Avec 38 détections, l'incertitude restera large : 30 correctes sur 38 donnerait une précision de 79 %, avec un IC 95 % d'environ 64 à 89 %.

Ce qu'on sait déjà, sans le compter comme mesure :
- moteur v1 : 122 papiers signalés sur 403, la grande majorité à tort ;
- moteur v2 sur les mêmes 403 : 16 signalés, tous plausibles à la relecture par l'agent (non compté, puisque l'agent a écrit les règles) ;
- sur le jeu de validation, l'agent a repéré à la lecture au moins 3 détections douteuses (voir `docs/INCIDENT_01_FAUX_POSITIFS.md`, section 7). Elles n'ont **pas** été corrigées, pour ne pas fausser la validation.

## Points ouverts

1. Étiquetage humain (A2) : bloque Q2 et la section honnêteté du site.
2. ICLAC et données dérivées (A1, deuxième case).
3. Libellés « Cellosaurus seul » et `IMPOSSIBLE_STR_CLAIM` (B2).
4. Après étiquetage : corriger les erreurs dans un moteur v3, puis valider de nouveau sur de nouveaux papiers. Ne jamais utiliser les 50 lignes étiquetées à la fois pour régler les règles et pour les mesurer.
