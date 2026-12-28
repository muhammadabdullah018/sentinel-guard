![Air University](figures/air-university.png)

**Air University, Islamabad**

# Software Requirement Specification & Software Design Specification Document

(SRS & SDS DOCUMENT)

for

# Sentinel-Guard

Version 1.4 (proposed)

***By***

**Muhammad Abdullah Mushtaq, 231154**

**Hammas Javed, 231150**

***Supervisor***

**Ms. Umme Sadima**

*Bachelor of Science in Artificial Intelligence (2023-2027)*

## Revision History

| Name | Date | Reason for Changes | Version |
|---|---|---|---|
| M. A. Mushtaq, H. Javed | 22 Oct 2026 | Initial SRS & SDS prepared from the approved scope document (version 1.0) for FYP-I review. | 1.0 |
| M. A. Mushtaq, H. Javed | 22 Oct 2026 (draft) | Revised after FYP-I committee comments C-1 to C-3: pretrained DistilBERT removed; both models trained from scratch by the team; offline model pipeline (M10); threat analysis and hostile-input controls; FR-47 to FR-77, NFR-28 to NFR-39, BR-17 to BR-23. | 1.1 |
| M. A. Mushtaq, H. Javed | 22 Oct 2026 | Condensed for FYP-II review: table and figure layout tightened; over-split requirements merged (no behaviour removed); duplicate committee-trace table and source discrepancy log removed; two algorithms and one duplicate deployment figure removed. No scope, threshold or AI-approach change. | 1.2 |
| M. A. Mushtaq, H. Javed | 23 Oct 2026 | Numerical targets revised for the FYP prototype: NFR-05 accuracy at least 80% (Scope objective 98%; needs supervisor approval); NFR-01, -03, -04, -07, -17, -28, -31, -33, -34 and -38 relaxed. Security, privacy and data-integrity rules unchanged; targets only, no results. | 1.3 |
| M. A. Mushtaq, H. Javed | 29 Dec 2026 | Brought in line with the system as built, with measured results. Added: Urdu, Roman Urdu and Arabic; a language detector; Model Lab and Evasion Lab; the live sender; the Chrome extension; the public website with sign-up; Mail Guard (M11). Changed: Next.js 15; Vercel, Render and Supabase as hosting plan. All changes are listed in Appendix H and retired IDs in Appendix I. Not yet approved by the supervisor. | 1.4 (proposed) |

## Application Evaluation and Review History

| Comments by Committee | Action Taken |
|---|---|
| C-1: Do not rely on pretrained models; the AI component should be developed and trained by the team. | DistilBERT was removed in version 1.1. The text classifier, the URL model and the language detector start from random or default values and were trained by the team on its own laptop (M10, FR-63 to FR-77; CON-12, BR-20, NFR-37). The training log, the seed and the dataset manifest are kept with the project. See Sections 4.8 and 6.8. |
| C-2: Show explicitly how AI is used in the system, not only in the title. | Every scan shows two scores, the detected language and the reasons for the verdict (FR-04, FR-32, FR-56). Model Lab shows the datasets, baselines, test results, calibration and limits of the released models, and Evasion Lab shows how a trick changes a score. Sections 4.8 and 6.8 describe the models and their measured results, including the weak ones. |
| C-3: What happens if a user submits a virus, a malicious link or a malicious data packet? | Section 4.6 treats files, links and packets separately. Files are refused (415). Links are never opened and are shown defanged (FR-48, FR-57). Size, time and rate limits apply (FR-26, FR-46, FR-50, FR-52). A failed analysis returns an error and never "Safe" (FR-53, BR-18). Model files are checked by hash before use (FR-58). Mail Guard also checks whether a mail was changed on its way. |

## Approval

| Role | Name | Signature | Date |
|---|---|---|---|
| Supervisor | Ms. Umme Sadima |  |  |
| FYP Head | Dr. Samana |  |  |
