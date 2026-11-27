# IGARSS 2027 Plan: SAR-Aware Band Selection for Crop-Field Mapping

Written 28 Nov 2026. Start date 9 Dec 2026. Hard deadline **11 Jan 2027, 11:59 PM AoE**.

## 0. Read this first: the link you gave is the wrong year

The link is IGARSS **2026** (Washington DC, 9-14 Aug 2026). That conference is over. Its deadline was 17 Jan 2026 and 2026 papers are already accepted.
Your target is **IGARSS 2027** (https://2027.ieeeigarss.org/). Everything below is from the official 2027 pages, fetched 28 Nov 2026.

| Item | Value |
|---|---|
| Conference | 47th IGARSS, 11-16 July 2027, Harpa, Reykjavik, Iceland (in person) |
| Submission portal | Open since 10 Nov 2026, https://2027.ieeeigarss.org/papers.php |
| **Deadline** | **11 Jan 2027, 11:59 PM AoE** (papers, abstracts, Student Paper Competition) |
| Acceptance notice | 12 Mar 2027 |
| Travel support deadline | 8 Mar 2027 (decision 9 Apr) |
| Accepted-paper upload + paid registration | 30 Apr 2027 |
| Limit per presenting author | 2 submissions |

Formats:
- **Full paper**: 4 pages excluding references, at least 800 words, IEEE two-column, ALL-CAPS bold title, no page numbers, PDF with embedded fonts, max 15 MB, filename = first author's surname (`smith.pdf`). This is the only format that goes to IEEE Xplore. Do this one.
- Abstract: 400-600 words, 2 pages, not in Xplore. Fallback only.
- Templates: LaTeX https://2027.ieeeigarss.org/PaperFormat/IGARSS2027LaTeXTemplate.zip, Word https://2027.ieeeigarss.org/PaperFormat/IG27_WordTemplate.zip

**If you are a student**: submit the full paper to the Student Paper Competition too. It needs the same deadline plus an advisor attestation from your primary advisor. Ask the advisor now. Top 10 are finalists. Prizes: Mikio Takagi (1st) and two Student Prize Paper Awards.

Reviewers score: topic relevance, originality, methodology, evaluation of results, reference to previous work, English. Plan the paper around those six.

Topic codes to select at submission: **L.5 Agriculture** (primary), **T.18 Multimodal Data Fusion**, **T.8 Feature Extraction and Reduction**, **T.15 Hyperspectral Data Processing and Analysis**. D.8 Remote Sensing for Food Security is a backup.

## 1. What I found, and what I could not find

Found:
- Band selection for crops exists without SAR. Example: Dave et al. 2022 (spectral-information-divergence band selection, AVIRIS-NG).
- Band selection guided by a second modality exists, but for LiDAR, not SAR and not crops. Example: LiDAR-guided cross-attention band selection, https://arxiv.org/abs/2404.03883 (Houston, Trento, MUUFL).
- Hyperspectral + SAR fusion exists for **urban land cover** (Berlin, Augsburg benchmarks; SS-MAE, MSFMamba, X-ModalNet).
- Crop work with hyperspectral uses EnMAP + Sentinel-2, not SAR. Example: H2Crop, https://arxiv.org/abs/2506.06155 (+4.2% F1 average from adding EnMAP).
- Crop work with SAR uses Sentinel-1 + Sentinel-2, with no hyperspectral. Example: PASTIS-R https://github.com/VSainteuf/pastis-benchmark; Applied Sciences Oct 2025 preferred-band study (multispectral, not hyperspectral).
- A 2026 Wallonia thesis found S1+S2 fusion did **not** beat optical-only for field boundaries, because SAR speckle over-segments fields. This is a useful warning for your design.

**The gap, as far as my searches show**: nobody selects hyperspectral bands *conditioned on SAR* for crop-field mapping. I searched IEEE-adjacent sources only through general web search. I did **not** confirm this is empty. Section 3 (Dec 9-12) is where you confirm it properly.

Could not do:
- I could not read IGARSS proceedings or the list of student-prize winners. IEEE Xplore is not scrapable, and my search for winner lists returned only Data Fusion Contest pages. So I cannot tell you what past winners did. Dec 10-11 below tells you how to pull that yourself in about 3 hours.
- No page for a 2027 Data Fusion Contest exists yet in my results (CCT.51 on the topics page mentions one). Check the GRSS IADF page once. If its data is agricultural, switch to it.

## 2. The paper in one paragraph

**Working title**: SAR-CONDITIONED BAND SELECTION FOR HYPERSPECTRAL-SAR CROP FIELD MAPPING.

**Claim**: Hyperspectral bands that are redundant given SAR (structure, moisture, texture) can be dropped. A selector that sees SAR picks fewer and different bands than a SAR-blind selector, for the same or better crop-field accuracy.

**Contributions (keep to three)**:
1. A SAR-conditioned band selector. Simplest version: a learnable per-band gate (sigmoid or hard-concrete) on the hyperspectral branch, trained jointly with a SAR branch, with a sparsity penalty. Simpler non-deep version: rank bands by conditional mutual information with the crop label given SAR features.
2. An evaluation on crop fields, with spatial-block splits, accuracy-vs-number-of-bands curves, and field-level metrics. "Pattern" is handled here: report parcel-majority accuracy and boundary F1, not only pixel OA.
3. An interpretation. Show which wavelength regions survive (red edge, SWIR water bands, etc.) with and without SAR, per crop. This is the part reviewers remember.

If you can only finish one: do 1 and 2. Cut 3 to a single figure.

## 3. Datasets: decide by 13 Dec (Gate 1)

You need co-registered hyperspectral + Sentinel-1 + crop labels. Three paths, in order of preference:

| Path | Data | Why | Risk |
|---|---|---|---|
| **A (best novelty)** | EnMAP (30 m, ~200 usable bands) + Sentinel-1 GRD (Google Earth Engine) + labels (USDA CDL at 30 m for the US, or an LPIS / EuroCrops-style parcel layer for Europe) | EnMAP and CDL are both 30 m, so no resampling of labels | EnMAP archive coverage over your cropland in a usable season. Account approval takes days. **Verify access terms and coverage before relying on it.** |
| **B** | H2Crop (EnMAP + S2 + parcel labels) + add Sentinel-1 for the same footprints and dates from GEE | Labels and EnMAP already matched | The repo was only "slated for release" in the preprint. Check https://github.com/flyakon/H2Crop is live. |
| **C (safe fallback)** | Sentinel-2 (12 bands + indices) as the "spectral" side, Sentinel-1 as SAR, on PASTIS-R or Sen4AgriNet | Public, ready, no approval | Weaker story: multispectral, not hyperspectral. Closer to the Oct 2025 preferred-band paper. Reframe as "band and index selection" |

Also useful as a generic sanity check, not as the main result: Berlin and Augsburg HS-SAR (urban, EnMAP-simulated, used in MSFMamba and SS-MAE). Reported sizes and class counts differ between papers, so cite the original dataset paper (https://arxiv.org/abs/2105.10196).

**Gate 1 rule**: If you do not hold EnMAP files, or H2Crop, in hand by 13 Dec, take Path C and move on. Do not lose a week on data access.

Data hygiene (do all of it):
- Drop water-absorption bands (about 1350-1450, 1800-1950, and above ~2400 nm), leaving roughly 200.
- Sentinel-1: use GRD, VV/VH, terrain-corrected, speckle filter once (Lee or multitemporal mean), a temporal composite within about ±12 days of the hyperspectral date.
- Co-register to the 30 m EnMAP grid. Check alignment visually on at least five field edges.
- **Split by spatial blocks (tiles or whole parcels), never by random pixel.** Random pixel splits leak neighbours across train and test and inflate OA. This is the most common reason reviewers distrust hyperspectral results. State it in the paper.
- Keep 3 random seeds per experiment.

## 4. Experiment matrix (what the results table contains)

Inputs: HS only, SAR only, HS+SAR (early concat), HS+SAR (two-stream, late fusion), HS+SAR (cross-attention).

Band selection, each at k = 5, 10, 20, 30, 50 bands plus the full set:
- Uniform spacing, random, variance, entropy
- Mutual information, mRMR
- E-FDPC / OPBS (unsupervised classics)
- BS-Net-style attention selector (deep, SAR-blind)
- **Yours** (SAR-conditioned)

Backbone classifier: keep it small and fixed (a 1-D CNN or small 3-D/2-D CNN, plus a random-forest sanity run). Do not tune architectures. The claim is about band selection.

Metrics: OA, AA, Kappa, per-class F1, parcel-majority OA, boundary F1. Report mean ± std over seeds. Report time and parameters for your selector only if it is small.

Must-have figures (4 pages cannot take more):
1. Pipeline diagram (one column).
2. Accuracy vs number of bands, SAR-blind vs SAR-conditioned.
3. Selected-band wavelength map, with and without SAR.
4. One qualitative field-map panel (RGB, truth, baseline, yours).

Must-have table: OA / AA / Kappa for the main settings at k = 20, with baselines.

## 5. Day-by-day plan

Optional prep, 28 Nov - 8 Dec, one hour a day, because these have lead time:
- Register for EnMAP data access (EOWEB GeoPortal) and for Google Earth Engine. Submit the data request now.
- Create the Overleaf project from the IGARSS 2027 LaTeX template. Put the title and authors in.
- Ask your advisor about the Student Paper Competition attestation, if you are a student.
- Set up Zotero, a Colab or local GPU environment, and a git repo.

| Date | Task | Output |
|---|---|---|
| Wed 9 Dec | Read the 2027 paper kit. Run the literature search (queries in section 6). | 40 candidate papers in Zotero |
| Thu 10 Dec | IGARSS proceedings harvest: 2023, 2024, 2025 (see section 6). Triage to 20. | Triage list |
| Fri 11 Dec | Read 15 papers. Fill the table: task, data, method, metrics, split type, limitation. | `lit_table.csv` |
| Sat 12 Dec | Write the gap statement and 3 hypotheses. | 1-page problem note |
| Sun 13 Dec | **Gate 1**: pick data path A, B or C. Write the Related Work outline. | Decision logged |
| Mon 14 Dec | Download hyperspectral and labels. Pull Sentinel-1 from GEE. | Raw data on disk |
| Tue 15 Dec | Preprocess: drop bands, speckle filter, composite. | Cleaned rasters |
| Wed 16 Dec | Co-register, build label raster, visual alignment check. | Aligned stack |
| Thu 17 Dec | Patch extraction and spatial-block splits, class counts table. | `splits/` + class table |
| Fri 18 Dec | Dataset sanity: class balance, spectra per crop plot, SAR backscatter per crop plot. | Figure for the paper (data section) |
| Sat 19 Dec | Baselines 1-2: HS-only and SAR-only classifier, full bands. | First numbers |
| Sun 20 Dec | Baselines 3-4: early concat and two-stream fusion. | Fusion baseline numbers |
| Mon 21 Dec | Classical band selection (uniform, variance, MI, mRMR) at all k. | Curves v0 |
| Tue 22 Dec | Add E-FDPC/OPBS and the BS-Net-style baseline. | Full baseline set |
| Wed 23 Dec | Start the proposed selector (CMI version first, it is the quickest). | Working selector |
| Thu 24 Dec | **Gate 2**: do you have a clean baseline table and a working selector? If no, drop the deep gate version and keep CMI. | Table v0 |
| Fri 25 Dec | Learnable-gate version, if Gate 2 passed. Light day acceptable. | Gate version running |
| Sat 26 Dec | Full runs of the proposed method, 3 seeds, all k. | Main results |
| Sun 27 Dec | Ablations: SAR off, SAR shuffled, SAR only for selection. Selected-band plots. | Ablation table, band figure |
| Mon 28 Dec | Write Methods and Experiments text. Make figures 2-3. | 1.5 pages drafted |
| Tue 29 Dec | Write Introduction, Related Work, Data. Make figures 1 and 4. | Full first draft |
| Wed 30 Dec | Write Conclusion. Trim to 4 pages plus references. Check 800-word minimum. | Compiling 4-page PDF |
| Thu 31 Dec | Read-aloud pass. Fix every claim to match a number in a table. | **Draft v1, complete** |

Buffer, 1-11 Jan:

| Date | Task |
|---|---|
| 1-3 Jan | Send v1 to your advisor and a peer. Re-run any result that looks off. |
| 4-6 Jan | Apply feedback. Fill citation gaps from reviewer-style questions: why not X baseline, why this split. |
| 7 Jan | Final format check (section 7). Export PDF. |
| **8 Jan** | **Submit.** Three days before the deadline, because portals fail near deadlines. |
| 9-11 Jan | Reserve only. Re-upload a fix if needed. |

## 6. Literature harvest (Dec 9-11)

IEEE Xplore, search within IGARSS 2023, 2024, 2025 proceedings:
- `"band selection" AND (SAR OR radar)`
- `"band selection" AND (crop OR agriculture)`
- `hyperspectral AND SAR AND (crop OR agricultural)`
- `"data fusion" AND "crop" AND (EnMAP OR PRISMA)`
- `"crop type" AND "Sentinel-1" AND "Sentinel-2" AND fusion`

Also check:
- GRSS awards pages for **Mikio Takagi Student Prize** and **Student Prize Paper Award** winners. Read the last three years' winners' 4-page papers. Note their structure, number of figures, and how they show the experiments.
- IEEE GRSS Data Fusion Contest winner reports (2025, 2026): https://www.grss-ieee.org/community/technical-committees/2025-ieee-grss-data-fusion-contest/ . These show what the committee rewards: clear baselines, public data, ablations.
- Google Scholar "cited by" on: LiDAR-guided band selection (2404.03883), H2Crop (2506.06155), PASTIS-R, SS-MAE.
- TGRS, JSTARS, GRSL for "hyperspectral band selection" 2024-2026, to cite one or two recent reviews.

For each paper record: task, data, split (random-pixel or spatial?), best number, limitation. If you find a paper that already does SAR-conditioned band selection for crops, say so on 12 Dec and shift the angle (for example to crop *patterns across seasons*, or to missing-modality robustness).

## 7. Final checklist before upload

- [ ] 4 pages excluding references, two-column IEEE, title in ALL CAPS bold, no page numbers
- [ ] At least 800 words
- [ ] PDF fonts embedded, file under 15 MB, filename is the first author's surname
- [ ] Topic codes chosen (L.5, T.18, T.8, T.15)
- [ ] Every number in the text appears in a table or figure
- [ ] Split described as spatial; no random-pixel leakage
- [ ] Data and code pointers, or a statement of how to get the data
- [ ] No more than 2 submissions under the presenting author
- [ ] Student Paper Competition box and advisor attestation done, if a student
- [ ] Someone who is not an author read it once
- [ ] Budget for in-person presentation in Reykjavik (travel support deadline 8 Mar; registration with payment due 30 Apr, within 7 days of acceptance notice per the homepage)

## 8. Risks

| Risk | Likelihood | Response |
|---|---|---|
| No usable EnMAP scene over labelled cropland | Medium | Gate 1 on 13 Dec, switch to path B or C |
| SAR adds little, selector shows no difference | Medium | Still a valid finding if the curves and ablations are clean. Frame as "when does SAR help". |
| Deep selector unstable | Medium | Ship the CMI version. Say so in the paper. |
| Spatial-block accuracy is much lower than pixel-split numbers in other papers | High | Report both, explain the gap. Reviewers prefer the honest one. |
| Time slips | High | Gate 2 on 24 Dec. Drop ablations before dropping baselines. |
| Deadline portal trouble | Low | Submit 8 Jan. |
