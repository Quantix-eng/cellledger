# Demandes à l'humain

Écrit pour : Loïc (vérifications que seul un humain peut faire). Les cases se cochent quand tu dis que c'est fait.
Priorité : A = bloque la soumission, B = améliore le score, C = si tu as le temps.

---

## A1. Décision : le xlsx ICLAC est dans l'historique public

- [ ] **À décider.** Priorité A. Durée : 15 min + attente éventuelle d'une réponse.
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

## A2. Étiqueter l'échantillon de 50 détections

- [ ] **À faire après le `scan`** (le fichier sera généré). Priorité A. Durée : environ 1 h 15 (1 à 2 min par ligne).
- **Fichier.** `data/validation_sample_50.csv`, ouvert dans un tableur.
- **Ce que tu remplis, ligne par ligne.**
  - `human_label_uses_problematic_line (yes/no/unsure)` : ouvre le DOI (colonne `url`), cherche la section Methods. `yes` si le papier utilise bien la lignée nommée comme matériel de ses expériences. `no` si le nom est une autre chose (mot courant, autre lignée homonyme, ou le papier critique la lignée). `unsure` si tu ne peux pas trancher.
  - `human_label_str_claim_contradiction (yes/no/na)` : seulement quand `auto_flags` contient `IMPOSSIBLE_STR_CLAIM`. `yes` si le papier affirme une authentification STR de cette lignée Table 1 sans dire qu'elle est contaminée. `no` si le STR sert justement à montrer la contamination. `na` sinon.
  - `human_notes` : une phrase si le cas est ambigu.
  - `labeller` : tes initiales.
- **Strates (colonne `stratum`).** `A_flagged` : détections du système, sert à la précision. `B_name_in_text_not_flagged` : le nom apparaît hors Methods mais n'est pas détecté, sert à chercher des erreurs de rappel : ici `yes` veut dire "le système aurait dû détecter". `C_random_no_hit` : contrôle, `yes` serait un faux négatif.
- **Pourquoi.** Sans tes étiquettes, je ne peux donner ni précision, ni rappel, ni "faux positifs pour 100 détections". Je ne m'étiquette pas moi-même : ce serait me noter moi-même.
- **Débloque.** Q2 de `docs/PHASE1_OBJECTIFS.md` et la section honnêteté du site.

## B1. Retrouver les sources des chiffres non vérifiés

- [ ] Priorité B (critère "honnêteté"). Durée : 30 à 45 min.
- **Quoi.** La section 10 de `CLAUDE.md` liste des chiffres sans source. Tant qu'ils n'en ont pas, ils ne doivent pas apparaître dans l'interface ni dans la vidéo.
- **À faire.** Pour chacun, colle ici l'URL ou la référence exacte, ou écris "introuvable" :
  - [ ] 1 lignée sur 5 mal identifiée (Weiskirchen, 2026) : `...`
  - [ ] L-02 : 263 articles (2022), 666 (mars 2025) : `...`
  - [ ] 32 755 études fondées sur des cellules contaminées : `...`
  - [ ] 67 % des notices OpenAlex incomplètes : `...`
  - [ ] Rétractation SMMC-7721 du 6 déc. 2026 (avis de rétractation) : `...`
  - [ ] Outils concurrents (SciScore payant après soumission, Seek & Blastn, celltag, Cell Line Verifier) : vérifier sur le site de chaque outil.
- **Note.** La date de rétractation est dans le futur proche et je ne l'ai pas retrouvée dans les données. Sans avis de rétractation, ne pas l'écrire.

## B2. Choisir le texte affiché pour les deux cas ambigus

- [ ] Priorité B. Durée : 5 min.
- **Niveau `CELLOSAURUS_CONTAMINATED`.** Le brief dit "nouvelles contaminations hors ICLAC". Les données montrent que 351 des 576 entrées sont des dérivées d'un parent contaminé et que 532 n'ont aucune référence PubMed dans le commentaire. Libellé proposé : **"Signalée par Cellosaurus, absente du registre ICLAC v14"**. Ok pour ce libellé ? `oui / autre : ...`
- **`IMPOSSIBLE_STR_CLAIM`.** Un papier peut utiliser le STR pour découvrir la contamination. Libellé proposé dans l'interface : **"Contradiction à vérifier : lignée Table 1 + authentification STR déclarée"**. Le nom technique reste `IMPOSSIBLE_STR_CLAIM`. Ok ? `oui / autre : ...`

## C1. Compte et clés (plus tard, phase déploiement)

- [ ] Priorité C. Rien à faire maintenant.
- `ADMIN_PASSWORD` et `RESEND_API_KEY` : à créer par toi dans `.env` (jamais dans le dépôt) quand on arrive à l'admin et à l'envoi d'e-mails. Je n'enverrai aucun e-mail sans ton clic sur un cas relu.
