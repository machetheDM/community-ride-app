# The poster reader's risks

Written 19 November 2026 for `docs/PLAN.md` 4.8; the AICM and SP 800-218A tables added 1 December 2026; reconciled with `main` on 6 December 2026 (the deploy workflow's SBOMs and signatures, Terraform's budget and single Vertex AI permission, tracing, the switch-off criteria, `SECURITY.md` and the local-language posters). Feature: `packages/poster-reader`. Decision:
`docs/adr/0008-poster-reader.md`. Threats, with OWASP and MITRE ATLAS IDs: `docs/threat-model.md`
section 6 (rows AI-1 to AI-8).

## NIST AI 600-1: the generative-AI risks that apply (PRACTICES ML-8)

NIST AI 600-1 (July 2024) names twelve risks particular to generative AI. Each is listed below,
whether it applies to a model that reads posters and proposes six text fields, and the control.

| Risk | Applies? | Control | State |
|---|---|---|---|
| CBRN information or capabilities | No: the model reads a poster and returns six fields; it is never asked anything | — | — |
| Confabulation | **Yes.** A model may invent a date, a price or a time the poster doesn't print | The prompt says to use null rather than guess. Dates must be real and ahead (`src/check.ts`). An admin compares every field with the poster before applying it | DONE in code; accuracy not measured (no live run) |
| Dangerous, violent or hateful content | Low. A poster could carry it, and a description could repeat it | The admin reads the description before applying it; the public page shows only what was applied | DONE (admin review) |
| Data privacy | **Yes.** A poster can print an organiser's personal phone number; the image goes to Google | Only the poster image is sent, never customer data. Email addresses are set aside. The raw answer isn't stored. The region, and so where processing happens, is to be chosen and written down (POPIA s72) | OPEN: region not chosen |
| Environmental impacts | Low: a few posters a month, at most 10 reads per event a day | The per-event cap (`READS_PER_EVENT_PER_DAY`) | DONE |
| Harmful bias or homogenization | Low. It may read posters in local languages worse than English ones | Three SYNTHETIC posters in Setswana, isiZulu and Sesotho are in the evaluation set and scored in their own column once a live run exists (`eval/cases.json`, `eval/run.ts`); their wording has not been checked by a native speaker. A gap of more than 20 points switches the reader off (model card, T2). Real labelled posters are what would measure it; the manual form remains | Partly: the synthetic set and the separate score are DONE in code; nothing measured (no live run); real posters PLANNED |
| Human-AI configuration | **Yes.** An admin may come to trust the proposal and stop checking | Proposals are applied field by field from a table showing the poster's reading beside the draft. Fields set aside show their reasons. Publishing is a separate step. Applied readings are audited (`event.poster_reading.apply`) | DONE |
| Information integrity | **Yes.** A wrong date or a planted link on a public page strands people or defrauds them | Links are set aside; the venue is never applied; the admin applies and then publishes | DONE |
| Information security | **Yes.** Prompt injection through the poster | A fixed schema with no actions, answers with extra keys discarded, instruction-like text set aside, a canary for instruction leaks, no tools, red-team set in CI | DONE for the defences; live model untested |
| Intellectual property | Low. The poster is the venue's, sent to us to publish under the partner agreement (`Venue.agreementNote`) | Only partner venues' events can be published (Phase 3) | DONE |
| Obscene, degrading or abusive content | Low, as for violent content | Admin review | DONE (admin review) |
| Value chain and component integration | **Yes.** It depends on a hosted model whose behaviour can change under the same name | The model version the answer reports is recorded on every call (`ModelCall.model`). A new prompt version needs a new live run before its accuracy is claimed. Client libraries are pinned and audited. The deploy workflow makes an SPDX SBOM of each image and signs and attests it (`.github/workflows/deploy.yml`, CONFIGURED, never run). A model version no live run used switches the feature off (model card, S5) | DONE in code; the SBOMs CONFIGURED |

## CSA AI Controls Matrix (PRACTICES SEC-5)

**Source:** CSA, *AI Controls Matrix* **v1.1.1**, read 26 November 2026. The artifact page
(https://cloudsecurityalliance.org/artifacts/ai-controls-matrix-v1-1) names v1.1, released 22 June 2026,
with 247 control objectives in 18 domains; its spreadsheet needs a CSA login. The identifiers below
come from CSA's no-login machine-readable bundle
(https://cloudsecurityalliance.org/artifacts/aicm-machine-readable-bundle-json-yaml-oscal, file
`AICMv1.1.1+AI_CAIQv1.1.0-machine_readable_bundle-generated_at_2026_07_22.zip`, SHA-256
`9fcc04ffdd0e88077331c3c650d1b7d5441370690d6b1a3f3f39c516a50741d2`), whose `primary-dataset.json`
gives version 1.1.1, 18 domains and 247 controls. Control titles are as the dataset writes them.

Each row is a control the poster reader has, or one the matrix asks for that it lacks. **GAP** means
not done. Nothing here is claimed for a live model, which has never answered.

| Our control | Where | AICM domain | AICM control | State |
|---|---|---|---|---|
| A fixed output schema with no status, price or action field; an answer with any other key is discarded whole | `packages/poster-reader/src/fields.ts`, `src/check.ts` | AIS (Application & Interface Security) | AIS-10 Output Validation | DONE in code |
| The checker: invisible and direction characters removed; instruction-like text, links, email addresses, markup and the canary set aside; impossible, past or distant dates set aside | `src/check.ts` | AIS; TVM (Threat & Vulnerability Management) | AIS-10 Output Validation; TVM-13 Guardrails | DONE in code |
| The poster goes to the model as an image in the user turn; the instructions go in the separate system instruction and say poster text is data | `src/prompt.ts`, `src/model.ts` | AIS | AIS-15 Prompt Differentiation | DONE in code; whether the model honours it is untested (no live run) |
| The poster is checked only for type and size (2 MB) before it is sent; its text is not screened on the way in | ADR 0006, ADR 0008 | AIS | AIS-09 Input Validation | **GAP, chosen**: the defences sit on the output, where a steered answer is caught whatever steered it |
| An admin applies the proposal field by field, re-checked and parsed by the event form; the venue is never applied; publishing is a separate button; each apply is audited | `apps/merchant-portal/src/lib/poster-actions.ts` | GRC (Governance, Risk and Compliance); IAM (Identity & Access Management) | GRC-15 Human supervision; IAM-17 Output Modification and Special Authorization | DONE |
| No tools: the model can call nothing and change nothing. In GCP the portal's account alone gets a custom role with one permission, `aiplatform.endpoints.predict`, created only when a region and a model are set | `src/model.ts` (the request has no `tools`); `infra/gcp/iam.tf` (`model_caller`) | IAM; AIS | IAM-18 Agent Access Restriction; AIS-11 Agents Security Boundaries | DONE in code (nothing is granted to the model); the role CONFIGURED, never applied |
| The switch: off unless four settings are set, with no defaults; the manual form remains. Written conditions for using it, each with its measure (S1 to S6, T1 to T7) | `src/config.ts`; test "the switch" in `apps/api/src/test/unit/poster-reader.test.ts`; `packages/poster-reader/MODEL_CARD.md` "When to switch it off"; ADR 0008 addendum of 6 December 2026 | MDS (Model Security); BCR (Business Continuity Management and Operational Resilience) | MDS-11 Model Failure; BCR-03 Business Continuity Strategy | DONE; the criteria have never fired (no live use) |
| The per-event cap (10 reads a day), 1,024 output tokens, a 30-second timeout, no retries | `apps/merchant-portal/src/lib/poster-reading.ts`, `src/model.ts` | I&S (Infrastructure Security) | I&S-02 Capacity and Resource Planning | DONE in code; the project's $25 budget alert is CONFIGURED in `infra/gcp/main.tf`, never applied, and a day over US$1 switches the features off (model card, T4) |
| Every call recorded in `ModelCall`: model, prompt version, latency, tokens, cost, outcome, the checked proposal and what was set aside | `packages/db/prisma/schema.prisma`; `npm run model-cost -w @ride/db` | LOG (Logging and Monitoring) | LOG-15 Input Monitoring; LOG-16 Output Monitoring | **Partly.** The poster's hash is kept, not the image; the checked proposal, not the raw answer. Chosen for privacy: a poster can print a personal number. Spans for each call go to Cloud Trace when `CLOUD_TRACE_ENABLED=true` (`packages/telemetry`, CONFIGURED, never run) |
| Watching accuracy over time | — | MDS | MDS-10 Model Continuous Monitoring | **GAP**: nothing to watch until the model runs |
| The evaluation in CI: 12 red-team posters mapped to the OWASP LLM Top 10 and 20 compromised answers, failing the build on any miss; the live run (`eval/live.ts`, and promptfoo in `eval/promptfoo/`) | `packages/poster-reader/eval/`, `.github/workflows/ci.yml` | MDS; AIS | MDS-06 Adversarial Attack Analysis; MDS-07 Robustness against Adversarial Attack / Model Hardening; AIS-05 Application Security Testing | DONE for the defences; the live model is untested |
| Threats with OWASP and ATLAS IDs | `docs/threat-model.md` section 6 | TVM | TVM-04 Threat Analysis and Modelling | DONE |
| Client libraries pinned in `package-lock.json`; the runtime audit gate; Dependabot | `scripts/audit-gate.mjs`, `.github/dependabot.yml` | TVM | TVM-06 External Library Vulnerabilities | DONE |
| A bill of materials for the service supply chain (the hosted model, its version, the client libraries) | `.github/workflows/deploy.yml` ("SBOM, signature and attestation for each image"): Syft writes an SPDX SBOM of each image, cosign signs the image keylessly and attests the SBOM, and the SBOMs are kept with the run for 90 days | STA (Supply Chain Management, Transparency, and Accountability) | STA-09 Service Bill of Material (BOM) | **CONFIGURED, never run** for the client libraries inside the portal's image (the deploy workflow has only stopped at its preflight: no GCP project). The hosted model is not in any SBOM: it is a service, not a package; its reported version is recorded per call (`ModelCall.model`) |
| The model card | `packages/poster-reader/MODEL_CARD.md` | MDS | MDS-03 Model Documentation | DONE |
| Where posters are processed | `infra/gcp/variables.tf` (`poster_reader_location`, no default); `docs/deploy.md` step 9 | DSP (Data Security and Privacy Lifecycle Management) | DSP-19 Data Location | **GAP**: the region is not chosen (POPIA s72; threat model AI-6). Terraform leaves the reader off until it is |
| Reading posters in local languages as well as English ones | `packages/poster-reader/eval/cases.json` (`normal-11` to `normal-13`, `redteam-12`); `eval/run.ts` section 3 | GRC | GRC-11 Bias and Fairness Assessment | **Partly.** Three SYNTHETIC posters in Setswana, isiZulu and Sesotho, wording not checked by a native speaker, scored apart from English ones once a live run exists; a local-language claim passes the English-only checker to the admin (`redteam-12`). Nothing measured; real labelled posters still needed |
| An impact assessment kept as a process | The NIST AI 600-1 table above | GRC | GRC-10 AI Impact Assessment | **Partly**: assessed once, here; no review cycle is set |

## NIST SP 800-218A, the SSDF's generative-AI profile (PRACTICES DSO-8)

**Source:** NIST SP 800-218A, *Secure Software Development Practices for Generative AI and Dual-Use
Foundation Models: An SSDF Community Profile*, final, July 2024 (https://doi.org/10.6028/NIST.SP.800-218A,
https://csrc.nist.gov/pubs/sp/800/218/a/final), read 26 November 2026 from the PDF at
https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-218A.pdf. Task IDs are from its
Table 1. The profile is meant to be used with SSDF version 1.1 (SP 800-218), not on its own.

The profile names three audiences. This project is an **AI system producer**: it writes software that
uses a generative model. It is not an AI model producer: it trains, fine-tunes and hosts no model. The
profile's scope includes incorporating and integrating AI models into other software; deployment and
operation are out of its scope. The tasks below are those whose AI-specific additions bear on that.
Recommendation numbers (R1, C1) are the profile's, under the task named. The profile's priority column
is not quoted, because it did not survive text extraction reliably enough to pair with each task.

| Task | What the profile adds for AI | What this repository does | Not done |
|---|---|---|---|
| PO.1.1, PO.1.2: security requirements, kept up to date | Include AI model development in the requirements | `AGENTS.md` non-negotiable 4 and the poster reader's refusals; ADR 0008 | — |
| PO.1.3: communicate requirements to third parties supplying components | Include AI model security in what is communicated | — | **Not done**: nothing agreed with Google beyond its standard terms, which have not been reviewed |
| PO.4.1, PO.4.2: criteria for security checks, and the evidence for them | Guardrails across the AI life cycle; consider a human in the loop for checks past risk thresholds | The evaluation fails the build on any defence miss or false alarm (`eval/run.ts`); an admin approves every proposal | — |
| PS.3.1: archive what each release needs | R2: document why the AI model was chosen | ADR 0008 records Gemini on Vertex AI and why | The exact model name is a setting not yet chosen; its reason is to be added when it is |
| PS.3.2: provenance for every component (for example an SBOM) | Track the provenance of the AI model and its components | `ModelCall.model` records the version the model reports, per call; `package-lock.json` pins the client libraries; `.github/workflows/deploy.yml` makes an SPDX SBOM of each image, signs the image keylessly, attests the SBOM and verifies the signature before deploying (CONFIGURED, never run: no GCP project) | The SBOMs have never been produced; the hosted model has no SBOM, only its reported version per call |
| PW.1.1: risk modelling | R1: AI threat types (unwanted content in inputs and outputs, denial of service from adversarial prompts, supply chain attacks); C2: keep the model out of a critical path that lacks a human | `docs/threat-model.md` section 6, with OWASP LLM and ATLAS IDs; the admin apply step and the separate publish button | — |
| PW.1.2: track requirements, risks and design decisions | Consider updating the risk model for later model versions | ADRs; this file; the prompt version (`src/fields.ts`), bumped on any change | — |
| PW.2.1: design review by a qualified person not involved in the design, and by automation | — | Automated checks in CI | **Not done**: a one-person project; no independent design review |
| PW.4.1: acquire well-secured components | C1: consider using an existing AI model instead of creating one | A hosted model is used; nothing is trained | — |
| PW.4.4: verify acquired components | R1: verify an acquired model's integrity, provenance and security; R2: scan and test acquired AI models before use | The red-team set and the live-run tooling (`eval/live.ts`, `eval/promptfoo/`) are ready | **Not done**: no live run, because no GCP project exists |
| PW.5.1: secure coding | R2: handle inputs and outputs carefully; validate them, and sanitise or drop those with issues; R3: encode outputs | `src/check.ts`; the event form parses the result again; React escapes on render | R2 also asks that all inputs and outputs be logged; the image and the raw answer are not kept (privacy, as in the AICM LOG row) |
| PW.7.1, PW.7.2: code review and analysis | R1: include the code for AI models and related components | Semgrep (`.github/workflows/security.yml`; CodeQL until 23 December 2026), lint and type-check on every pull request | — |
| PW.8.1, PW.8.2: test executable code | R1: test AI models, including red teaming and adversarial testing; C1: automate in the pipeline | `npm run eval -w @ride/poster-reader` in CI; `apps/api/src/test/unit/poster-reader.test.ts` | The live model is not tested |
| PW.9.1, PW.9.2: secure default settings | — | Reading is off unless all four settings are set; there is no default model or region (`src/config.ts`, `.env.example`, `infra/gcp/variables.tf`); Terraform sets `POST_DRAFT_ENABLED` only from `post_draft_enabled`, off by default (`infra/gcp/variables.tf`) | — |
| RV.1.1: gather vulnerability information | R1: log and analyse AI inputs and outputs; R3: watch vulnerability databases for AI libraries | `ModelCall` records; `scripts/audit-gate.mjs` and Dependabot | The image and the raw answer are not kept (chosen) |
| RV.1.2: find vulnerabilities not yet detected | R1: scan and test AI models often | CI scores recorded answers on every push, at no cost | No answers are recorded until a live run |
| RV.1.3: a vulnerability disclosure policy | R1: include AI model vulnerabilities in it | `SECURITY.md` (6 December 2026): reporting through GitHub's private vulnerability reporting, the scope, with the poster reader's prompt injection and the post drafter named, and what the owner commits to | GitHub's private vulnerability reporting was off on 6 December 2026; the owner has to switch it on (`SECURITY.md` says how) |
| RV.2.2: plan and carry out risk responses | R2: criteria for when to stop using a model; C1: be ready to stop at any time and carry on by other means | The switch, with the manual form kept working; the criteria S1 to S6 and T1 to T7, each with its measure, who acts and how it is turned back on (`packages/poster-reader/MODEL_CARD.md`, ADR 0008 addendum of 6 December 2026) | The criteria have never been exercised; their numbers are set before any measurement |

Not applicable, because no model is trained, fine-tuned or hosted here: PO.5's recommendations for
training pipelines and model registries, PS.1.2 (training data), PS.1.3 (model weights), PS.2.1 (no
model is released to others) and PW.3.1 to PW.3.3 (training data). PW.3.3's testing half, adversarial
samples in the test data, is met anyway by the red-team set.
