# Phase 1 (Data) : suivi des objectifs

Écrit pour : l'équipe CellLedger (suivi interne, à mettre à jour à chaque étape).
Règle : une case n'est cochée que si c'est vérifié sur les fichiers ou par une commande reproductible. Sinon : `[ ]` et on dit pourquoi.

Dernière mise à jour : 2026-12-12 (en cours)

## Objectif 1. Base de données unifiée

Commande : `.venv/bin/python scripts/build_cell_lines_db.py` -> `data/cell_lines_db.json`

- [x] Sources brutes hors dépôt : `cellosaurus.obo.txt` ignoré dès le départ.
- [ ] **Le `.xlsx` ICLAC est dans l'historique public.** L'auto-sync l'a commité (18:22 GMT) et poussé avant qu'il soit ignoré. Il n'est plus suivi à partir de maintenant (`git rm --cached` + `.gitignore`), mais il reste dans l'historique. Décision à prendre (voir "Points ouverts").
- [x] Extraction Cellosaurus : statuts `Contaminated`, `Misidentified`, `Misidentified/contaminated` uniquement.
- [x] Table 3 (Withdrawn) ignorée (B2-17 absente de la base).
- [x] Comptes ICLAC vérifiés sur le fichier : Table 1 = 560 lignes, Table 2 = 48, Table 3 = 1.
- [x] Normalisation `CVCL＿ZV94` (tiret bas pleine largeur) et `CVCL_1637 / CVCL_X507` (X507 n'existe pas dans le .obo : signalé dans `meta.counts.iclac_acs_missing_from_obo`).
- [x] 3 niveaux : `CRITICAL_NO_STOCK` 559, `ACTIONABLE_REPLACEMENT` 48, `CELLOSAURUS_CONTAMINATED` 576. Total **1 183** entrées, pas ~1 100 : les 1 183 incluent toutes les lignes ICLAC même quand Cellosaurus ne les marque pas.
- [x] Synonymes, sexe, maladie (NCIt / ORDO), taxon, numéros de catalogue ATCC / DSMZ / ECACC / JCRB / RIKEN avec statut "discontinued".
- [ ] `Authentic Stock Location` : seulement 23 des 48 lignes Table 2 ont une banque + numéro de catalogue exploitable. Les autres sont du texte libre (laboratoire, société). Non affiché, pour ne rien inventer.
- [x] Licences : Cellosaurus CC BY 4.0 confirmée dans l'en-tête du fichier, attribution dans `meta.attribution`. ICLAC "CC BY-NC-ND" : **non vérifiée**, le xlsx ne contient aucun texte de licence.

**Réserve sur le niveau 3.** Le brief dit "nouvelles contaminations détectées dans Cellosaurus hors ICLAC". Les données ne le montrent pas : sur 576 entrées, 351 sont des lignées dérivées d'un parent contaminé (`via_parent_line`) et 532 n'ont aucune référence PubMed dans le commentaire Cellosaurus. Libellé à utiliser dans l'interface : "signalée par Cellosaurus, absente du registre ICLAC v14". Pas "nouvelle contamination" tant qu'une source ne le prouve pas.

## Objectif 2. Détection dans les preprints (Europe PMC)

Commandes : `scripts/audit_preprints.py fetch` puis `scan`. Tests : `.venv/bin/python -m unittest discover -s tests`

- [x] Europe PMC accessible (9 137 preprints bioRxiv / medRxiv, texte intégral libre, 2025-2026, au moment du test).
- [x] Extraction de la section Methods seule (`<sec>` par `sec-type` ou titre). Papier sans section Methods ou sans XML : compté à part, jamais scanné ailleurs.
- [x] Phrase exacte de preuve conservée avec la position du match.
- [ ] **ÉCHEC constaté sur données réelles (voir Incident 1).** Noms courts : sensibles à la casse, mot exact, mot de culture cellulaire proche (80 caractères). Les noms de 4 lettres (WISH) sont aussi protégés : le brief dit "moins de 4" mais cite WISH, qui en a 4.
- [ ] **Insuffisant (Incident 1).** Homonymes : `HOMONYM_VERIFY_ID`, jugé sur l'alias trouvé dans le papier, jamais `critical`.
- [x] Faux positif évité : phrase qui critique la lignée (misidentified, ICLAC, "not used"...) -> `FALSE_POSITIVE_AVOIDED`.
- [x] 13 tests hors-ligne passent, **mais ils ne couvraient pas les vrais cas d'erreur** (Incident 1) (noms courts, homonymes, critique, STR, extraction Methods, entrées invalides en 4xx).
- [x] `IMPOSSIBLE_STR_CLAIM` : ligne Table 1 + affirmation STR positive dans les Methods. `local` (2 phrases) -> critical, `paper_wide` -> high.
- [x] OpenAlex : testé en conditions réelles le 2026-12-12 (scan sur copie : 37 rapports, 37 trouvés par DOI). Recherche DOI puis PMID puis PMCID, cache 24 h dans `data/raw/openalex_cache.jsonl`, date de récupération affichée. Libellé obligatoire : "bibliographic attention, not confirmed reuse".
- [ ] Scan à grande échelle : essai en cours, puis scan complet.
- [ ] Recherche par DOI / PMID et PDF : code écrit, pas encore exécuté sur un vrai cas.

## Objectif 3. Export JSON pour Vercel

Fichier : `public/reports.json`

- [ ] Fichier généré par `scan`.
- [ ] Cas démo "critique" (SMMC-7721 ou L-02) : **dépend des données**. Je ne peux pas garantir qu'un vrai preprint récent existe. Si aucun n'est trouvé, on le dira, on n'en fabriquera pas.
- [ ] Cas démo "réparable" (BT-20).
- [ ] Cas démo "propre / faux positif évité".

## Objectif 4. Échantillon d'audit manuel

Fichier : `data/validation_sample_50.csv` (colonnes de label vides, à remplir par un humain)

- [ ] 50 lignes générées. Trois strates : A = détectés (précision), B = nom présent hors Methods mais non détecté (rappel / faux négatifs possibles), C = tirage au hasard sans nom (contrôle).
- [ ] Étiquetage humain fait.
- [ ] Précision et rappel calculés.

## Incident 1 (2026-12-12, soir) : faux positifs massifs + couverture insuffisante

Constat (cache de 866 preprints, 403 lisibles) : 122 papiers signalés sur 403 (30 %), surtout des erreurs. Exemples : `horse serum` -> lignée Horse, `HEK 293T` -> lignée ICLAC HEK, `[19]` (référence) -> JHU-019, `T1` (point de temps), `GmbH & Co.` -> CO, `McCoy's 5A` (milieu), `Mass Spectrometry (MS)`.
Prototype de règles strictes : 23 papiers signalés sur 403, surtout des cas plausibles (MA104, SK-N-MC, U87MG, MDA-MB-435S, H157). Il reste des erreurs (CHO K1, DH10B T1, OE, YAP).
Couverture : Europe PMC n'a le texte intégral que d'environ 7 % des preprints bioRxiv/medRxiv, avec 1 à 2 mois de retard. Les erreurs 500 tombent par mois entiers. Recherche plein texte 2025-2026 : SMMC-7721 apparaît dans 769 articles de revues en accès ouvert et dans 0 preprint ; L-02 dans 347 contre 1.
Scan arrêté à 866 papiers. Plan de correction : voir la réponse de l'agent du 2026-12-12, à valider.

## Questions de validation du concept

Ces deux questions sont celles de la note personnelle. Les chiffres ci-dessous seront remplis par le script, jamais à la main.

### Q1. Combien de publications faut-il analyser pour trouver une utilisation critique ?

Mesure : sur l'échantillon "général" (tirage stratifié par mois, filtré sur les preprints qui mentionnent la culture cellulaire), nombre de papiers scannés par papier avec au moins une détection `CRITICAL_NO_STOCK` non ambiguë, non critique.

| Mesure | Valeur |
|---|---|
| Papiers scannés (échantillon général) | à remplir |
| dont Methods lisible | à remplir |
| Papiers avec ligne Table 1 (hors homonyme) | à remplir |
| **Papiers scannés pour 1 détection Table 1** | à remplir |
| Papiers avec `IMPOSSIBLE_STR_CLAIM` | à remplir |
| Intervalle de confiance (Wilson 95 %) | à remplir |

Limite : l'échantillon est filtré sur "cell line / cell culture" dans le texte intégral, donc le ratio vaut pour "preprints de culture cellulaire", pas pour tous les preprints. Les papiers du scan ciblé (recherche par nom de lignée) sont exclus de ce calcul, sinon il serait gonflé.

### Q2. Combien de faux positifs pour 100 détections ?

**Aucun chiffre tant qu'un humain n'a pas étiqueté `data/validation_sample_50.csv`.** Un faux positif se mesure contre une vérité terrain, et je n'en ai pas. Je ne vais pas me noter moi-même. Ce que le script peut déjà donner sans étiquette :

- Noms les plus fréquemment détectés (un nom très fréquent et suspect = candidat faux positif à relire en priorité).
- Part des détections marquées `HOMONYM_VERIFY_ID`, `FALSE_POSITIVE_AVOIDED`.

Avec 25 détections étiquetées, l'incertitude est grande : une précision observée de 80 % (20/25) a un intervalle de confiance à 95 % d'environ 61-91 %. À écrire tel quel dans la section honnêteté.

## Points ouverts (décisions à prendre)

1. **Historique public et `.xlsx` ICLAC.** Le fichier est dans l'historique du dépôt public. La règle du projet interdit de réécrire l'historique (et le concours exige l'historique complet). Options : (a) laisser tel quel et vérifier la licence ICLAC, (b) demander à ICLAC, (c) si la licence l'interdit, purger l'historique en connaissance de cause. Décision humaine.
2. **Données ICLAC dans `cell_lines_db.json`.** La base publique contient le niveau Table 1 / Table 2, l'identifiant ICLAC et la référence de stock authentique. Si la licence est bien CC BY-NC-ND, c'est peut-être une œuvre dérivée. À trancher avec le point 1.
3. **"Impossible" est trop fort.** Une lignée Table 1 + STR n'est pas forcément contradictoire : le papier peut avoir utilisé le STR justement pour découvrir la contamination. Le nom `IMPOSSIBLE_STR_CLAIM` est imposé par le brief, mais l'interface devrait dire "contradiction à vérifier".
4. **Cas démo garantis.** Si le scan ne trouve pas de vrai cas SMMC-7721 / L-02 récent, on garde un autre vrai cas Table 1, ou on le dit dans la vidéo. Pas de cas fabriqué.
