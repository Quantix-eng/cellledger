# Demandes à un humain


Priorité : A = bloque la soumission, B = améliore le score, C = si tu as le temps.

---

## A1. Décision : le xlsx ICLAC est dans l'historique public

- [x] **Copie brute dans l'historique : réglé.** Licence trouvée par Loïc : CC BY-NC-ND 4.0. Une copie conforme est autorisée pour un usage non commercial avec attribution. Action agent : citer « ICLAC Register of Misidentified Cell Lines (iclac.org/databases/cross-contaminations/), CC BY-NC-ND 4.0 » dans le README et sur le site.
- [ ] **Reste ouvert (risque faible).** La clause ND interdit de partager une version *modifiée*. `data/cell_lines_db.json` contient pour chaque lignée le numéro de table (1/2), l'identifiant ICLAC et le stock authentique. Ce sont des faits extraits et non une copie du fichier, mais ICLAC demande aussi de « ne pas modifier les entrées ». Options : (a) garder tel quel avec attribution et un lien vers la page ICLAC (ta préférence) ; (b) écrire à info@iclac.org pour demander l'accord, 5 min, et le mentionner dans la soumission. Je recommande (a) + (b).
- Historique de la décision : Priorité A. Durée : 15 min + attente éventuelle d'une réponse.
- **Quoi.** `Cross-Contaminations_v14_distribution.xlsx` a été commité puis poussé par l'auto-sync à 18:22 GMT sur `Quantix-eng/cellledger` (dépôt public). Il n'est plus suivi depuis, mais il reste dans l'historique.
- **Pourquoi.** Tu as indiqué que la licence ICLAC est CC BY-NC-ND et que le fichier brut ne devait pas être redistribué. Je n'ai pas pu vérifier cette licence : le fichier n'en contient aucune.
- **À faire.**
  1. Ouvre https://iclac.org/databases/cross-contaminations/ et cherche la mention de licence ou de conditions de réutilisation. Copie ici la phrase exacte : "The ICLAC Register of Misidentified Cell Lines is licensed under a Creative Commons Attribution-NonCommercial-NoDerivatives 4.0 International License.

Attribution should be to the ICLAC Register of Misidentified Cell Lines (iclac.org/databases/cross-contaminations/).
Researchers are advised to always use the ICLAC website to download the dataset, ensuring that they view the current and correct version.
ICLAC takes no responsibility for any errors or omissions in the Register due to modifications by the end user.
Researchers are advised not to modify the entries listed, but to contact ICLAC to request changes using the Contact Us page.
Journals, funding bodies and other organisations are welcome to link to the dataset. Organisations are advised to link to this page (iclac.org/databases/cross-contaminations/), allowing users to access the latest version." --> Je pense qu'il ne faut rien faire, simplement citer la source.
  2. Si elle autorise la redistribution (ou si la mention n'existe pas) : ne rien faire de plus, je cite la source. 
  3. Si elle l'interdit : le choix est à toi. Purger l'historique est contraire à la règle du projet et le concours demande l'historique complet. Alternative : écrire à ICLAC (info@iclac.org, adresse donnée dans le fichier) pour demander l'autorisation, et le dire dans la soumission.
- **Débloque.** La question de savoir si `data/cell_lines_db.json` peut garder les champs issus d'ICLAC (niveau Table 1/2, identifiant ICLAC, stock authentique).
**Réponse** : On valide l'option (a) : ne touche surtout pas à l'historique Git (le règlement exige l'historique complet). Ajoute simplement l'attribution officielle complète dans le README.md et le footer du site :
"Cell line data derived from Cellosaurus (CC BY 4.0) and cross-referenced with the ICLAC Register of Misidentified Cell Lines v14 (https://iclac.org/databases/cross-contaminations/), licensed under CC BY-NC-ND 4.0."
Passe maintenant directement à la suite !


## A2. Étiqueter l'échantillon de 50 détections

- [x] **À faire après le `scan`** (le fichier sera généré). Priorité A. Durée : environ 1 h (1 min par ligne quand la phrase suffit, plus pour les strates B et C).
- **Fichier.** `data/validation_sample_50.csv`, ouvert dans un tableur.
- **Ce que tu remplis, ligne par ligne.**
  - `human_label_uses_problematic_line (yes/no/unsure)` : ouvre le DOI (colonne `url`), cherche la section Methods. `yes` si le papier utilise bien la lignée nommée comme matériel de ses expériences. `no` si le nom est une autre chose (mot courant, autre lignée homonyme, ou le papier critique la lignée). `unsure` si tu ne peux pas trancher.
  - `human_label_str_claim_contradiction (yes/no/na)` : seulement quand `auto_flags` contient `IMPOSSIBLE_STR_CLAIM`. `yes` si le papier affirme une authentification STR de cette lignée Table 1 sans dire qu'elle est contaminée. `no` si le STR sert justement à montrer la contamination. `na` sinon.
  - `human_notes` : une phrase si le cas est ambigu.
  - `labeller` : tes initiales.
- **Strates (colonne `stratum`).** Toutes les lignes viennent de papiers **jamais vus** pendant le réglage du moteur.
  - `A1_general_detection` : détection dans l'échantillon général (tirage par mois). Sert à la précision « réelle ».
  - `A2_targeted_detection` : détection dans un papier trouvé en cherchant un nom de lignée (L-02, SMMC-7721...). Sert aussi à la précision, mais à présenter à part : ces papiers sont biaisés vers ces noms.
  - `B_name_outside_methods_not_flagged` : un nom de la base apparaît ailleurs dans le texte mais rien n'est signalé. Ici `yes` veut dire « le système a raté un vrai usage » (faux négatif).
  - `C_no_hit_control` : contrôle, `yes` serait un faux négatif.
- **Astuce.** La colonne `auto_first_sentence` contient la phrase détectée : souvent elle suffit pour trancher sans ouvrir le papier. Ouvre le papier seulement si la phrase est ambiguë.
- **Pourquoi.** Sans tes étiquettes, je ne peux donner ni précision, ni rappel, ni "faux positifs pour 100 détections". Je ne m'étiquette pas moi-même : ce serait me noter moi-même.
- **Débloque.** Q2 de `docs/PHASE1_OBJECTIFS.md` et la section honnêteté du site.

## B1. Retrouver les sources des chiffres non vérifiés

- [ ] Priorité B (critère "honnêteté"). Durée : 30 à 45 min.
- **Quoi.** La section 10 de `CLAUDE.md` liste des chiffres sans source. Tant qu'ils n'en ont pas, ils ne doivent pas apparaître dans l'interface ni dans la vidéo.
- **À faire.** Pour chacun, colle ici l'URL ou la référence exacte, ou écris "introuvable" :
  - [x] 1 lignée sur 5 mal identifiée (Weiskirchen, 2026) : `https://mdpi.com (DOI: 10.3390/medsci14010025)`
  - [x] L-02 : 263 articles (2022), 666 (mars 2025) : `https://springer.com (DOI: 10.1186/s41073-025-00170-2)`
  - [x] 32 755 études fondées sur des cellules contaminées : `https://plos.org (Horbach & Halffman, 2017, DOI: 10.1371/journal.pone.0186281)`
  - [x] 67 % des notices OpenAlex incomplètes : `introuvable (chiffre mal attribué : dans https://openalex.org, 67 % désigne uniquement l'ancien taux de références bibliographiques liées avant passage à 84 % — à retirer)`
  - [x] Rétractation SMMC-7721 du 6 déc. 2026 (avis de rétractation) : `introuvable au 6 déc. 2026 (le 6 déc. 2026 est la date d'un article de presse de The Scientist : https://the-scientist.com ; l'avis officiel Nature Communications date du 19 août 2026 : https://nature.com)`
  - [x] Outils concurrents (SciScore payant après soumission, Seek & Blastn, celltag, Cell Line Verifier) :
    - SciScore (modèle freemium / achat de crédits avant ou lors de la soumission, pas uniquement après soumission) : `https://sciscore.com` et `https://asedasciences.com`
    - Seek & Blastn (cible les séquences nucléotidiques tout en listant les lignées contaminées dans le texte) : `https://plos.org` et `https://irit.fr`
    - celltag (outil bio-informatique sur fichiers bruts FASTQ/BAM au dépôt, pas d'analyse de manuscrits) : `https://biorxiv.org (DOI: 10.64898/2026.11.27.769708v1)`
    - Cell Line Verifier (outil de recherche non commercial vérifiant les lignées d'un PDF via Cellosaurus) : `https://cell-line-verifier.com`

- **Note.** La date de rétractation est dans le futur proche et je ne l'ai pas retrouvée dans les données. Sans avis de rétractation, ne pas l'écrire.

## B2. Choisir le texte affiché pour les deux cas ambigus

- [x] Priorité B. Durée : 5 min.
- **Niveau `CELLOSAURUS_CONTAMINATED`.** Le brief dit "nouvelles contaminations hors ICLAC". Les données montrent que 351 des 576 entrées sont des dérivées d'un parent contaminé et que 532 n'ont aucune référence PubMed dans le commentaire. Libellé proposé : **"Signalée par Cellosaurus, absente du registre ICLAC v14"**. Ok pour ce libellé ? `oui / autre : ...`
- **`IMPOSSIBLE_STR_CLAIM`.** Un papier peut utiliser le STR pour découvrir la contamination. Libellé proposé dans l'interface : **"Contradiction à vérifier : lignée Table 1 + authentification STR déclarée"**. Le nom technique reste `IMPOSSIBLE_STR_CLAIM`. Ok ? `oui / autre : ...`
**Réponse** : Oui sur les deux libellés — applique-les en anglais dans l'interface publique :
1. Pour `CELLOSAURUS_CONTAMINATED` : "Flagged by Cellosaurus v57.0 (not in ICLAC v14 Register)"
2. Pour `IMPOSSIBLE_STR_CLAIM` : "Contradiction to verify: ICLAC Table 1 line (no authentic stock) + STR authentication claimed" (le nom technique interne reste `IMPOSSIBLE_STR_CLAIM`).


## C1. Compte et clés (plus tard, phase déploiement)

- [ ] Priorité C. Rien à faire maintenant.
- `ADMIN_PASSWORD` et `RESEND_API_KEY` : à créer par toi dans `.env` (jamais dans le dépôt) quand on arrive à l'admin et à l'envoi d'e-mails. Je n'enverrai aucun e-mail sans ton clic sur un cas relu.
