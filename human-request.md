> **English summary.** This is the human-in-the-loop log of the project, written in French. Each time a step needed a person (manual labelling of validation data, a licence decision, a fact to check on a website, an account or key only the team holds), an AI agent wrote a request here instead of guessing; a box is ticked only when the team member said it was done. Agents never filled in a human answer or a validation label themselves. It is kept public as evidence of how decisions and labels were made.

---

# Demandes à l'humain

Écrit pour : Loïc (vérifications que seul un humain peut faire). Les cases se cochent quand tu dis que c'est fait.
Priorité : A = bloque la soumission, B = améliore le score, C = si tu as le temps.


> **Mise à jour 2026-12-13 (Loïc, message du jour, enregistrée par l'agent à sa demande expresse).** Tâches humaines déclarées terminées par Loïc : A3, A4, B3, B4, C1, C2, E1, E2 (le fichier n'était pas à jour). Aucun label n'a été rempli par l'agent. Décisions :
> - **A3 : le moteur v2 reste en production** (pas de bascule vers v3). v3 reste documenté (`docs/ENGINE_V3.md`, `data/validation_metrics_v3.json`).
> - **C3 / C4 : les e-mails restent désactivés pour le concours** (`SENDING_DISABLED = true`, `MAIL_ENABLED` non défini). Aucun envoi réel.
> - **D2 : non**, les rapports « On request » ne sont pas ajoutés à l'admin (comme actuellement). `/dashboard` reste public et en lecture seule (comme actuellement).
> - **D1 : vérifié par l'agent le 2026-12-13** sur https://cellledger.vercel.app : `POST /api/audit` avec un DOI renvoie un rapport (1,2 s), la page du rapport s'affiche.


---

## A1. Décision : le xlsx ICLAC est dans l'historique public

- [x] **Copie brute dans l'historique : réglé.** Licence trouvée par Loïc : CC BY-NC-ND 4.0. Une copie conforme est autorisée pour un usage non commercial avec attribution. Action agent : citer « ICLAC Register of Misidentified Cell Lines (iclac.org/databases/cross-contaminations/), CC BY-NC-ND 4.0 » dans le README et sur le site.
- [x] **Décidé : option (a)** (Loïc, 2026-12-12). Attribution ajoutée dans `README.md` et le pied de page du site. Historique Git inchangé. Texte initial : La clause ND interdit de partager une version *modifiée*. `data/cell_lines_db.json` contient pour chaque lignée le numéro de table (1/2), l'identifiant ICLAC et le stock authentique. Ce sont des faits extraits et non une copie du fichier, mais ICLAC demande aussi de « ne pas modifier les entrées ». Options : (a) garder tel quel avec attribution et un lien vers la page ICLAC (ta préférence) ; (b) écrire à info@iclac.org pour demander l'accord, 5 min, et le mentionner dans la soumission. Je recommande (a) + (b).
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

- [x] **Fait** (Loïc, 2026-12-12). Résultats : `data/validation_metrics.json`. Priorité A. Durée : environ 1 h (1 min par ligne quand la phrase suffit, plus pour les strates B et C).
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

## A3. Étiqueter en aveugle l'échantillon du moteur v3 (décide la bascule v2 -> v3)

- [x] **À faire entre 15:00 et 16:30 GMT** (option A, Loïc, 2026-12-13). Priorité A. Durée : environ 1 h (~1 min par ligne).
- **Fichier.** `data/validation_v3_sample.csv`, ouvert dans un tableur. 68 lignes, une par couple (papier, lignée) : 47 de l'échantillon général, 21 de recherches par nom de lignée.
- **Aveugle.** La feuille ne dit jamais si v2 ou v3 a accepté la lignée, ni si c'est une détection ou un nom rejeté. Ne lance pas `scripts/eval_engine.py` sur ce jeu et n'ouvre pas `data/raw/heldout_v3_cache.jsonl` avant d'avoir fini.
- **Ce que tu remplis, ligne par ligne.**
  - `human_label_uses_line (yes/no/unsure)` : `yes` si le papier utilise la lignée de la colonne `cell_line` comme matériel de ses expériences (cultivée, traitée, injectée, achetée...), même s'il dit qu'elle est contaminée. `no` si le nom désigne autre chose : jeu de données, article cité, recherche bibliographique, autre lignée ou mot homonyme. `unsure` si tu ne peux pas trancher.
  - `human_label_str_contradiction (yes/no/na)` : seulement quand la colonne `authentication_sentences` est remplie (lignée ICLAC Table 1). `yes` si le papier affirme une authentification STR de cette lignée sans dire qu'elle est contaminée. `no` si le STR est nié, impossible, ou sert à montrer la contamination. `na` sinon.
  - `human_notes` : une phrase si le cas est ambigu.
  - `labeller` : tes initiales.
- **Astuce.** `methods_excerpt` montre la phrase où le nom apparaît (entre « »), avec la phrase d'avant et celle d'après. Ouvre `paper_url` seulement si l'extrait ne suffit pas.
- **Pourquoi.** Les papiers ont été récupérés après le gel de v3 (commit `1cafbc5`) : c'est la seule mesure honnête de v3. Je ne m'étiquette pas moi-même.
- **Ensuite.** Dis-le-moi : je lance `python3 scripts/evaluate_v3.py`. Règle de bascule : v3 remplace v2 seulement si sa précision est au moins égale à celle de v2 et s'il trouve au moins autant d'usages confirmés.
- **Débloque.** La bascule vers v3 (site, audit à la demande) et les nouveaux chiffres de précision.

## A4. Étiqueter en aveugle les 100 cas du recensement v3 (resserre les intervalles de v3)

- [x] **À faire après A3** (Loïc, 2026-12-13). Priorité A. Durée : environ 1 h 30 (~1 min par ligne).
- **Fichier.** `data/validation_v3_census_sample.csv`, mêmes colonnes et mêmes règles que A3. 100 lignes (identifiants `C001`...`C100`), une par couple (papier, lignée), tirées au hasard dans un recensement NCBI PMC (articles en accès libre 2025-2026 qui nomment une lignée de la base). **Aucun papier en commun** avec A3, avec l'échantillon de 50 (A2), avec le jeu de réglage ni avec le held-out v2 qui a servi à écrire v3.
- **Aveugle.** Comme A3 : la feuille ne dit pas quel moteur a accepté la lignée, ni si la ligne est une détection (85 lignes) ou un nom rejeté par les deux moteurs (15 lignes). Ne lance pas `scripts/census_v3.py score` et n'ouvre pas `data/raw/census_v3_cache.jsonl.gz` avant d'avoir fini.
- **Ce que tu remplis.** Exactement comme A3 : `human_label_uses_line (yes/no/unsure)`, `human_label_str_contradiction (yes/no/na)` (seulement si `authentication_sentences` est rempli), `human_notes`, `labeller`.
- **Pourquoi.** 68 lignes (A3) donnent des intervalles larges. Avec ces 100 lignes, la règle de bascule v2 -> v3 et la précision publiée reposent sur environ 170 étiquettes aveugles, sur des papiers que personne n'a vus en écrivant les règles.
- **Ensuite.** Dis-le-moi : je lance `.venv/bin/python scripts/census_v3.py score` (précision v2 / v3 sur ce recensement, puis regroupée avec A3) -> `data/validation_metrics_v3_census.json`.
- **Débloque.** Des chiffres de précision v3 avec un intervalle resserré, et une décision de bascule plus solide.

## B1. Retrouver les sources des chiffres non vérifiés

- [x] Fait (Loïc, 2026-12-12). Reporté dans `CLAUDE.md` section 10. Priorité B (critère "honnêteté").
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

- [x] Fait (Loïc, 2026-12-12). Appliqué dans `lib/copy.ts`. Priorité B. Durée : 5 min.
- **Niveau `CELLOSAURUS_CONTAMINATED`.** Le brief dit "nouvelles contaminations hors ICLAC". Les données montrent que 351 des 576 entrées sont des dérivées d'un parent contaminé et que 532 n'ont aucune référence PubMed dans le commentaire. Libellé proposé : **"Signalée par Cellosaurus, absente du registre ICLAC v14"**. Ok pour ce libellé ? `oui / autre : ...`
- **`IMPOSSIBLE_STR_CLAIM`.** Un papier peut utiliser le STR pour découvrir la contamination. Libellé proposé dans l'interface : **"Contradiction à vérifier : lignée Table 1 + authentification STR déclarée"**. Le nom technique reste `IMPOSSIBLE_STR_CLAIM`. Ok ? `oui / autre : ...`
**Réponse** : Oui sur les deux libellés — applique-les en anglais dans l'interface publique :
1. Pour `CELLOSAURUS_CONTAMINATED` : "Flagged by Cellosaurus v57.0 (not in ICLAC v14 Register)"
2. Pour `IMPOSSIBLE_STR_CLAIM` : "Contradiction to verify: ICLAC Table 1 line (no authentic stock) + STR authentication claimed" (le nom technique interne reste `IMPOSSIBLE_STR_CLAIM`).

## B3. Relire les 9 articles citants qui nomment la même lignée

- [x] **À faire avant de tourner la vidéo** (Loïc, demain matin). Priorité B. Durée : environ 15 min.
- **Quoi.** `scripts/citation_descendants.py` a lu les Methods des articles qui citent nos rapports (OpenAlex, puis texte intégral Europe PMC, moteur v2 inchangé). 9 articles citants nomment la même lignée signalée que l'article qu'ils citent. Ce sont des détections du moteur, pas encore vérifiées.
- **Où.** `data/descendants_review.csv`, une ligne par cas. Remplis trois colonnes :
  - `human_label_uses_same_line (yes/no/unsure)` : `yes` si les Methods de l'article citant utilisent cette lignée comme matériel expérimental ; `no` si le nom n'est pas une utilisation (autre lignée, simple mention, faux positif) ; `unsure` sinon ;
  - `human_notes` : une phrase si utile ;
  - `labeller` : tes initiales. Sans ce champ, le cas reste « pending ».
- **Attention.** `yes` ne veut pas dire que les cellules viennent de l'article cité : le site l'écrit toujours (« a citation is not a transfer of cells »).
- **Pourquoi.** Seuls les cas confirmés sont mis en avant (losange plein) sur les pages de rapport et dans la vidéo. En attendant, le site montre les 9 cas avec le badge « Human review pending » et les chiffres globaux sur /methodology.
- **Ensuite.** Dis-le-moi : je relance `python3 scripts/citation_descendants.py` (environ 2 min), qui garde tes colonnes et republie `public/descendants.json`. Un `no` retire le cas du groupe « same line ».
- **Débloque.** La phrase de la vidéo « N articles citants utilisent la même lignée, vérifiés à la main ».

| # | Lignée | Article citant (Europe PMC) | Rapport cité | Phrase détectée (extrait) |
|---|---|---|---|---|
| 1 | SK-N-MC | [PMC13852246](https://europepmc.org/article/PMC/PMC13852246) | [39922188](/report/39922188) | The human cell lines A-673, SK-N-MC, and BJ-5-ta were obtained from the American Type Culture Collection (ATCC). |
| 2 | SK-N-MC | [PMC13251664](https://europepmc.org/article/PMC/PMC13251664) | [39922188](/report/39922188) | ES cell lines (TC-71, A673, STA-ET-1, and SK-N-MC) and OS cell lines (STA-OS-1, STA-OS-2, STA-OS-3, STA-OS-5, U2OS, and OS143B) were cult... |
| 3 | Intestine 407 | [PMC12903218](https://europepmc.org/article/PMC/PMC12903218) | [40671100](/report/40671100) | Adherence of B. safensis to INT-407 cells was performed as described previously [23] with minor modifications. |
| 4 | Intestine 407 | [PMC13284076](https://europepmc.org/article/PMC/PMC13284076) | [40671100](/report/40671100) | The INT 407 (ATCC CCL-6) cell line was obtained from the American Type Culture Collection (ATCC). |
| 5 | U-87MG ATCC | [PMC13705087](https://europepmc.org/article/PMC/PMC13705087) | [41439468](/report/41439468) | The study used an in vitro model based on the human glioblastoma cell line U87, also known as U-87 MG (European Collection of Authenticat... |
| 6 | U-87MG ATCC | [PMC13430001](https://europepmc.org/article/PMC/PMC13430001) | [40925600](/report/40925600) | The U87 cell line was purchased from ATCC (cat. #HTB-14) and maintained in high-glucose DMEM (Gibco, cat. #11965) supplemented with 10% (... |
| 7 | U-87MG ATCC | [PMC13162599](https://europepmc.org/article/PMC/PMC13162599) | [40564997](/report/40564997) | The human glioblastoma multiforme cell lines U87, LN229, U373, and U118 were obtained from ATCC. |
| 8 | U-87MG ATCC | [PMC13265223](https://europepmc.org/article/PMC/PMC13265223) | [40564997](/report/40564997) | GBM cell lines U87 and SHG140 were obtained from Cell Bank of the Chinese Academy of Sciences and Typical Culture Collection Center. |
| 9 | U-87MG ATCC | [PMC13486710](https://europepmc.org/article/PMC/PMC13486710) | [40564997](/report/40564997) | Human GBM cell lines U87 MG U87-MG (ATCC® HTB-14TM) and LN229 (ATCC® CRL-2611TM), obtained from the American Type Culture Collection (ATC... |

## B4. Étiqueter l'échantillon du recensement (30 détections)

- [x] **À faire avant de tourner la vidéo.** Priorité B (c'est lui qui transforme le chiffre phare en chiffre vérifié). Durée : environ 30 min (1 min par ligne quand la phrase suffit).
- **Quoi.** `scripts/census.py` a cherché chaque lignée de la base dans les articles en accès ouvert de PMC (2025-2026) et a fait tourner le moteur v2, sans modification. Le résultat (`public/census.json`) est un **compte du moteur**. 30 détections ont été tirées au hasard (graine 2026), en excluant les articles de l'échantillon de 50.
- **Où.** `data/census_sample_30.csv`, une ligne par article. Remplis :
  - `human_label_uses_problematic_line (yes/no/unsure)` : même question que pour A2. `yes` si l'article utilise la lignée nommée comme matériel de ses expériences ; `no` si le nom désigne autre chose (homonyme, mot courant, jeu de données, critique) ; `unsure` si tu ne peux pas trancher ;
  - `human_notes` : une phrase si le cas est ambigu ;
  - `labeller` : tes initiales. Sans ce champ, la ligne n'est pas comptée.
- **Astuce.** La colonne `auto_first_sentence` suffit le plus souvent. Sinon, ouvre `url`.
- **Ensuite.** Dis-le-moi : je relance `python3 scripts/census.py scan` (hors ligne, environ 1 min), qui lit tes étiquettes et écrit la précision et l'intervalle dans `public/census.json`. L'accueil affiche alors « k sur 30 confirmées » et une fourchette d'articles au lieu de « en cours de vérification ».
- **Ne pas faire.** Ne pas corriger une ligne du moteur ici : les étiquettes mesurent le moteur, elles ne le changent pas.

## C1. Secrets de l'admin (local et Vercel)

- [x] Priorité B (débloque la démo de l'admin). Durée : 5 min.
- **Quoi.** Créer ces variables, en local dans `.env` (gitignoré) et dans Vercel > Project > Settings > Environment Variables. La liste complète et commentée est dans `.env.example`.
  - `ADMIN_PASSWORD` : un mot de passe long, que tu es seul à connaître.
  - `SESSION_SECRET` : 32 caractères aléatoires ou plus, par exemple `openssl rand -base64 32`.
  - `PUBLIC_BASE_URL` : l'adresse publique du site, utilisée pour le lien vers le rapport dans l'e-mail.
- **Pourquoi.** Sans ces deux secrets, `/admin/login` affiche « Admin disabled » et refuse toute connexion.
- **Débloque.** La connexion à `/admin`.

## C2. Base Upstash Redis sur Vercel (mémoire des envois)

- [x] Priorité B. Durée : 5 min.
- **Quoi.** Vercel > Project > Storage (ou Marketplace) > Upstash Redis, offre gratuite, puis relier la base au projet. Vercel ajoute lui-même `KV_REST_API_URL` et `KV_REST_API_TOKEN`.
- **Pourquoi.** Vercel ne peut pas écrire dans `reports.json`. Sans cette base, l'envoi est désactivé sur Vercel. En local, un fichier `data/raw/admin_contacts.local.json` (gitignoré) en tient lieu.
- **Débloque.** L'onglet « Contacted », le statut public « Contacted » sur l'accueil, et le cache des contacts (30 jours).

## C3. Resend : clé et domaine d'envoi vérifié

- [x] **Bloqué : aucun domaine pour l'instant.** Tant que `MAIL_ENABLED` n'est pas à `1`, le serveur n'envoie rien, pas même en mode test. Priorité A avant tout envoi. Durée : 10 min, plus la propagation DNS.
- **Quoi.**
  1. Créer un compte sur resend.com, puis une clé API, à mettre dans `RESEND_API_KEY` (local et Vercel).
  2. Pour la démo, le mode test suffit (`MAIL_LIVE` absent ou égal à `0`) : tout part vers `delivered@resend.dev`, aucun auteur n'est contacté. `MAIL_FROM` peut alors valoir `CellLedger <onboarding@resend.dev>`. **À vérifier : Resend accepte-t-il cette adresse d'expédition vers delivered@resend.dev ?**
  3. Pour des envois réels : ajouter un domaine que tu possèdes dans Resend > Domains, créer les enregistrements DNS SPF et DKIM qu'il indique, puis attendre l'état « Verified ». Ensuite, `MAIL_FROM=CellLedger <notify@ton-domaine>` et `MAIL_REPLY_TO=` une adresse que tu lis vraiment (les réponses et les désinscriptions y arrivent).
- **Pourquoi.** Sans domaine vérifié, Resend n'envoie qu'à l'adresse du compte.
- **Débloque.** Le bouton « Send e-mail » de `/admin`.

## C4. Décision : quand passer en envoi réel (`MAIL_LIVE=1`)

- [x] Décision humaine. Priorité A avant le premier vrai e-mail.
- **Quoi.** Choisir le moment où `MAIL_LIVE=1` est mis sur Vercel.
- **Pourquoi.** La précision du détecteur n'est pas encore mesurée (A2). Un e-mail à un auteur pour un faux positif engage la réputation du projet. Cas réel vu pendant les tests : SK-N-MC est classée Table 1 parce qu'elle était décrite comme un neuroblastome alors qu'il s'agit d'un sarcome d'Ewing, et le preprint PPR1064649 l'utilise justement comme lignée d'Ewing. L'e-mail cite désormais la note Cellosaurus et prévoit ce cas, mais le relecteur doit pouvoir trancher avant d'envoyer.
- **Recommandation.** Rester en mode test jusqu'à la fin de A2, puis passer en réel, relire chaque cas avant d'envoyer et écarter les faux positifs avec « Dismiss ».
- **RGPD (à valider par toi).** Chaque e-mail dit qui écrit et pourquoi, précise que c'est un message unique et propose de répondre pour ne plus être contacté. L'adresse n'est conservée que dans la base privée, pour l'historique des envois. Il faut un processus pour honorer les demandes de désinscription (aujourd'hui : « Dismiss » avec la raison « other »).

## D1. Vérification de l'audit à la demande sur Vercel (premier déploiement)

- [x] Priorité A (critère « ça marche » : les juges testent l'URL publique). Durée : 20 min.
- **Quoi.**
  1. Créer le projet Vercel (aucun n'existe sur le compte au 2026-12-12), relié au dépôt, `Root Directory` = `.`.
  2. Ajouter Upstash Redis (voir C2) : **obligatoire** pour l'audit. Sans lui, `/api/audit` répond 503 (les quotas et les rapports ne peuvent pas être gardés).
  3. Variables Vercel : `ENGINE_SECRET` (`openssl rand -base64 32`), et idéalement `OPENALEX_API_KEY` (facultatif).
  4. Après le déploiement, sur l'URL publique : coller `10.3389/fimmu.2026.1838349`, vérifier qu'un rapport s'affiche (SMMC-7721), puis envoyer un PDF.
  5. Preprints (ajouté 2026-12-13) : coller `https://www.biorxiv.org/content/10.1101/2020.08.27.269654v1.full.pdf`. Attendu : un rapport en quelques secondes (SMMC-7721, BEL-7402, L-02) avec le badge « Source: bioRxiv PDF (auto-extracted) ». Si la réponse est « bioRxiv did not let CellLedger download this preprint's PDF », Cloudflare bloque les adresses de Vercel : le repli (télécharger le PDF puis le déposer) marche, mais dis-le moi.
- **Pourquoi.** Non vérifié par un agent : la fonction Python `api/engine.py` à côté de Next.js (la doc Vercel décrit le format du handler, pas ce mélange précis), la limite de durée réelle du projet (`maxDuration` 60 s demandé dans `vercel.json`, selon le plan), et les URL de déploiement protégées par l'authentification Vercel (l'appel interne vers `/api/engine` y échoue ; en production publique il passe).
- **Si `/api/engine` répond 404 ou 401.** Dis-le moi : plan B = définir `ENGINE_URL` vers un déploiement Python séparé (le même fichier `api/engine.py`).
- **Débloque.** Le bouton de la page d'accueil sur le site public.

## D2. Décision : les rapports « On request » dans l'admin

- [x] Décision humaine, priorité B.
- **Quoi.** Aujourd'hui `/admin` ne liste que les études du scan (`public/reports.json`). Les rapports ajoutés par les visiteurs (badge « On request », non relus) apparaissent sur l'accueil et `/dashboard` mais pas dans `/admin` : on ne peut donc ni les relire ni écrire à leurs auteurs.
- **Question.** Faut-il les ajouter à `/admin` (onglet « To contact ») pour la relecture humaine avant tout e-mail ?

## E1. Confirmer la demande d'autorisation envoyée à ICLAC

- [x] Priorité A (critère « honnêteté »). Durée : 2 min.
- **Quoi.** Le `README.md` (section « Sources and attribution », ligne ICLAC) dit maintenant : « on 13 December 2026 we wrote to ICLAC (`info@iclac.org`) to ask for permission to redistribute the derived, factual extract ». Vérifie que l'e-mail est bien parti aujourd'hui depuis ta boîte. S'il n'est pas parti, envoie-le avant la soumission, ou dis-le-moi et je retire la phrase.
- **Pourquoi.** Aucun agent ne peut le vérifier : c'est ta boîte mail. Une phrase fausse dans le README serait relevée par le jury.
- **Débloque.** La ligne ICLAC du README telle qu'elle est.

## E2. (Facultatif) Redéploiement automatique après le scan hebdomadaire

- [x] Priorité C, après la soumission. Durée : 10 min.
- **Quoi.** Sur GitHub, `Settings > Secrets and variables > Actions` : secrets `VERCEL_TOKEN` (vercel.com/account/tokens), `VERCEL_ORG_ID` et `VERCEL_PROJECT_ID` (fichier `.vercel/project.json` après `vercel link`), puis la variable `WEEKLY_DEPLOY` = `true`.
- **Pourquoi.** Le job du lundi commite `public/reports.json`, mais la prod est déployée par CLI : sans ces réglages, le site ne montre les nouveaux papiers qu'au prochain déploiement manuel. Laisse-le désactivé pendant le jugement si tu ne veux pas que le site change.
- **Débloque.** Un registre qui se met à jour seul chaque semaine.
