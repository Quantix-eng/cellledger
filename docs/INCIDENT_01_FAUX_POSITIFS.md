> **English summary (Incident 1: mass false positives of engine v1, and weak preprint coverage, 2026-12-12)**
>
> - **What happened.** The first scan (engine v1) read 403 bioRxiv/medRxiv preprints with a readable Methods section and flagged **122 of 403 (30%)**, an implausible rate. Real examples: "5% horse serum" read as the cell line *Horse*, "HEK 293T" read as the ICLAC line *HEK*, "as previously described [19]" read as a line with alias `19`, "Longmont, CO, USA" read as line *CO*. The only "critical" case of the first `reports.json` was false.
> - **Causes.** A weak guard for short names (the word "cells" anywhere nearby); no name boundaries; dangerous Cellosaurus aliases taken as-is (bare numbers, descriptive phrases, misspellings shared with other lines); tests built on invented, clean sentences.
> - **Source problem found at the same time.** Europe PMC has full text for only about 7% of preprints, with a 1-2 month lag; problematic lines appear mostly in journals (SMMC-7721: 769 open-access journal articles, 0 preprints, 2025-2026). Decision: watch recent open-access literature, journals and preprints.
> - **What changed (engine v2).** Every candidate is accepted with a type of evidence (RRID, cell bank, "cells" right after the name, a "cell lines" list, a key-resources row) or rejected with a written reason; rejection counts are published. On the tuning set: 122 flagged with v1, **16 with v2**. Tests now come from real error sentences.
> - **What this does not prove.** The tuning set is not a precision measure (rules were written while looking at it). The rules were therefore frozen in commit `9ff0f42` **before** new papers were fetched, and precision is measured only on those held-out papers, labelled by a human (see README, "Measured results").
> - **Lessons.** Look at the most-detected names before publishing a count; build tests from real text; separate tuning and validation from the start and date it with a commit; measure a source's coverage before building on it.

---

*Original document (French) below.*

# Incident 1 : faux positifs massifs du détecteur v1 et couverture insuffisante des preprints

Écrit pour : l'équipe CellLedger et toute personne qui évalue nos chiffres (jury compris). Ce document dit ce qui n'a pas marché, comment on l'a vu, ce qu'on a changé, et ce qui reste non prouvé.

Date : 2026-12-12. Moteur concerné : `scripts/audit_preprints.py` (v1), remplacé par `scripts/detector.py` (v2).

## 1. Ce qui s'est passé

Le premier scan (moteur v1) portait sur 866 preprints bioRxiv/medRxiv récupérés via Europe PMC, dont 403 avec une section Methods lisible. Il a signalé **122 papiers sur 403 (30 %)**. Un taux pareil n'est pas crédible : un autre agent l'a relevé en regardant les noms les plus détectés.

Exemples réels de fausses détections :

| Texte du papier | Lu à tort comme |
|---|---|
| `5% horse serum` | lignée Horse (CVCL_9124) |
| `HEK 293T cells` | lignée ICLAC HEK (CVCL_M624), une lignée différente de HEK293 |
| `as previously described [19]` | JHU-019 (alias `19`) |
| `harvested at 7 (T1), 14 (T2)` | lignée T1 |
| `Paul Marienfeld GmbH & Co.` / `Longmont, CO, USA` | lignée CO |
| `McCoy's 5A medium` | lignée McCoy |
| `Mass Spectrometry (MS)` | lignée MS |
| `Countess II FL Automated Cell Counter` | lignée FL |
| `DH10B T1 electrocompetent cells` (E. coli) | lignée T1 |

Le seul cas « critique » du premier `reports.json` était faux.

## 2. Causes

1. **Garde-fou trop faible pour les noms courts.** v1 exigeait seulement le mot « cells » à moins de 80 caractères. Dans une section Methods, ce mot est presque partout, donc le filtre ne filtrait rien.
2. **Aucune notion de frontière de nom.** `HEK` était reconnu dans `HEK 293T`, `T1` dans `DH10B T1`.
3. **Alias dangereux pris tels quels depuis Cellosaurus :** nombres seuls (`19`, `2008`, `407`), phrases descriptives (`human embryonic kidney`), fautes d'orthographe connues qui sont aussi le nom d'une autre lignée (`HAP1`).
4. **Tests trop gentils.** Les 13 tests de v1 utilisaient des phrases inventées et propres. Aucun ne contenait un vrai piège de texte scientifique, donc ils passaient tous.

## 3. Problème de source découvert en même temps

- Europe PMC indexe 5 000 à 6 000 preprints bioRxiv/medRxiv par mois, mais n'a le **texte intégral que pour environ 7 %** d'entre eux. Le retard est de 1 à 2 mois : 62 textes intégraux pour octobre 2026, 0 pour novembre (mesuré le 2026-12-12).
- 447 téléchargements sur 866 ont échoué. Les échecs sont **concentrés par mois** (95 % d'échec en janvier-mars et août-novembre 2025), donc ce n'est pas un problème réseau passager.
- Les lignées problématiques apparaissent surtout dans les **revues**. Recherche plein texte Europe PMC, 2025-2026 : SMMC-7721 cité dans 769 articles de revues en accès ouvert et 0 preprint ; L-02 dans 347 articles et 1 preprint. Chiffres exacts et requêtes dans `data/literature_counts.json`.
- Le texte XML de bioRxiv est derrière une protection anti-robots. Nous ne la contournons pas.

**Décision (équipe, 2026-12-12) :** la surveillance porte sur la littérature biomédicale récente en accès ouvert (revues + preprints, 2025-2026), sous-titre « Open-Access Biomedical Literature & Cell-Line Integrity Watch ».

## 4. Ce qui a changé (moteur v2)

Chaque mention candidate est maintenant soit **acceptée** avec un type de preuve et un niveau de confiance, soit **rejetée** avec une raison écrite. Les compteurs de rejets par règle sont publiés dans `reports.json` (`meta.scan.heldout_candidates_rejected_by_rule`).

| Règle | Ce qu'elle bloque |
|---|---|
| Alias désactivés : nombres seuls, phrases descriptives, faute d'orthographe homonyme, homonyme beaucoup plus cité (ex. HEK, HAP1) | `[19]`, `human embryonic kidney`, `HAP1` |
| Noms de 5 caractères ou moins : casse exacte + preuve forte (source juste après, « cells » + contexte de culture, RRID) | `T1`, `MS`, `kb` |
| Codes lettre + chiffre (T1, R1, K1) : seulement avec une source ou un RRID | `T1` point de temps, `R1` lecture de séquençage |
| Le nom continue (`HEK 293T`) ou a un préfixe (`CHO K1`, `DH10B T1`) | confusions de noms composés |
| Contexte de réactif à droite (serum, medium, `'s`, kit, antibody, counter, nm...) | `horse serum`, `McCoy's 5A` |
| Abréviation définie dans le papier (`overexpression (OE)`) | `OE`, `SPR`, `ACN` |
| Contradiction d'espèce (souris, rat, E. coli... vs lignée humaine) | `Murine KPP tumor cells (KP1...)` |
| Liste de vocabulaire de labo (curée, 38 termes) | `YAP*`, `DAPT`, `CCL3` |
| **Preuve d'entité obligatoire** : RRID, source (ATCC, banque, « purchased from »), nom de cellule juste après, liste introduite par « cell lines », ligne de tableau de ressources | toute mention sans signe de matériel cellulaire |
| `RRID:CVCL_xxxx` lu directement, il tranche les homonymes ; un RRID qui pointe ailleurs annule le nom | — |
| Normalisation des tirets Unicode (`SMMC‐7721` avec U+2010) | gain de rappel |

**Résultat sur le jeu de réglage (403 papiers) :** 122 papiers signalés avec v1, **16 avec v2**. Les détections restantes sont des usages plausibles de lignées listées (SK-N-MC, MA-104, MDA-MB-435S, U-87MG, U-937, J82, NCI-H157, TE 671, BJAB, HPB-ALL).

**Tests :** 17 tests dont 25 phrases pièges à rejeter et 13 vrais usages à accepter, tirés des erreurs réelles (`tests/test_audit.py`).

## 5. Ce que ces chiffres ne prouvent pas

- **Le jeu de réglage n'est pas une mesure de précision.** Les règles ont été écrites en regardant ces 403 papiers, donc elles sont forcément bonnes dessus (sur-apprentissage). C'est pour cela que :
  1. les règles ont été figées par le commit `9ff0f42` **avant** de télécharger de nouveaux papiers ;
  2. l'échantillon de validation (`data/validation_sample_50.csv`) est tiré **uniquement** des nouveaux papiers ;
  3. la précision ne sera publiée qu'après étiquetage humain de cet échantillon.
- La liste de 38 termes de labo vient du jeu de réglage : elle peut manquer des termes du même type ailleurs.
- Les règles strictes font perdre de vrais cas, en particulier les noms courts cités sans « cells » ni source. Ce coût en rappel est voulu : un faux positif affiché publiquement accuse à tort un auteur.
- L'échantillon « général » prend les premiers résultats Europe PMC de chaque mois (classement par pertinence), pas un tirage uniforme.

## 6. Leçons

1. Ne jamais publier un compteur de détections sans avoir regardé les noms les plus détectés.
2. Les tests doivent venir de vrais textes, pas de phrases écrites pour passer.
3. Séparer réglage et validation dès le départ, et le dater par un commit.
4. Mesurer la couverture d'une source avant de bâtir le produit dessus.

## 7. Résultats sur le jeu de validation (moteur v2 figé)

Jeu de validation : 350 papiers téléchargés **après** le commit `9ff0f42`, aucun en commun avec le jeu de réglage. 340 articles de revues, 10 preprints ; 306 avec une section Methods lisible.

- Échantillon général (256 lisibles) : 24 papiers signalés (9,4 %), dont 9 avec une lignée Table 1 (3,5 %, IC 95 % 1,9-6,6 %). Détail dans `docs/PHASE1_OBJECTIFS.md`, Q1.
- Rejets par règle sur ce jeu : `no_cell_line_evidence` 181, liste de vocabulaire de labo 86, contexte de réactif 35, abréviation définie 22, préfixe de nom 21, code lettre+chiffre sans source 21, espèce 19, nom qui continue 3.
- Lignées les plus signalées (tous jeux) : U-87MG 11, BT-20 10, L-02 7, HEp-2 6, MDA-MB-435 6, SMMC-7721 6, Intestine 407 6.

**Détections douteuses vues à la lecture (non corrigées, pour ne pas biaiser la validation) :**

1. Un article qui *liste* des lignées contaminées avec leurs synonymes (« QGY-7703 (also known as QGY7703...), BGC-823, BEL-7402, L-02... ») est signalé comme s'il les utilisait. La phrase ne contient aucun mot de critique reconnu.
2. « Human keratinocytes were obtained from the NCCS » est lu comme la lignée Huker : alias descriptif non reconnu comme tel, car « keratinocytes » est absent du dictionnaire système.
3. « the U87 cell line is part of the DepMap dataset » : une mention de données, pas de cellules en culture.
4. **[Corrigé dans la base le 2026-12-12, sans toucher aux règles du moteur]** **Subtilité de données U-87MG :** ICLAC Table 2 renvoie à CVCL_GP63 (la lignée d'origine d'Uppsala). Or la lignée réellement distribuée par l'ATCC, CVCL_0022, n'est pas la tumeur d'origine. Un papier qui donne `RRID:CVCL_0022` reçoit donc le niveau « Cellosaurus seul » (sévérité basse), ce qui sous-estime le problème.

**Mesure de précision (étiquettes humaines, Loïc, 2026-12-12) :** 35 détections correctes sur 38, soit **7,9 faux positifs pour 100** (précision 92 %, IC 95 % 79-97 %). Échantillon général seul : 21 sur 24 (88 %). Détail : `data/validation_metrics.json` et `docs/PHASE1_OBJECTIFS.md`, Q2.

Ce que l'étiquetage a confirmé ou infirmé parmi les 4 doutes ci-dessus :
- 1 (article de méta-recherche) : faux positif confirmé.
- 2 (Huker) : étiqueté « utilise la lignée ». Le papier dit « Human keratinocytes ... from the NCCS » ; c'est le nom de la lignée ICLAC Huker (dérivée de HeLa), mais la phrase seule ne prouve pas que c'est ce stock.
- 3 (U87 DepMap) : faux positif confirmé.
- 4 (U-87MG) : la détection était juste ; seul le niveau était faux, il est corrigé.

Erreur nouvelle, trouvée par l'étiqueteur : un drapeau `IMPOSSIBLE_STR_CLAIM` sur HL-7702 alors que le papier dit justement qu'aucun profil STR validé n'existe. Ces erreurs ne seront corrigées que dans un moteur v3, mesuré sur de nouveaux papiers.
