# ApplyPilot release evaluation

**Verdict — suitable for a supervised preview.** The packaged workflow passed in stages on Windows ARM64. The fresh holdout missed the 90% experience precision target. The second application required less typing, but this experiment cannot establish a human time saving.

## Scope and evidence

Windows ARM64 laptop with 8 GB RAM, Python 3.12.9, Node 24.21.0, Chrome 159 for browser checks, Playwright Chromium 158.0.8127.18 for extension and combined checks, Docker Desktop Linux engine and local quantized MiniLM. Synthetic data only. No application was sent. The portable test used a fresh extraction on a provisioned laptop with Docker and the parser image available. It does not establish installation on a clean OS.

The baseline is the recorded pre-repair workspace run. Commit fe77566 already includes several fixes, so checking it out does not reproduce that baseline. Set A was created separately from the development fixtures and frozen before those repairs. The LF-normalized SHA-256 of [dataset.py](../tests/release/dataset.py) was `2623ff839ad76218ddf9d8bc70a674b5eef1ba6814220dfde31a884fbdbddd7a`. Its second result measures regression performance. [Set B](../tests/release/holdout.py) was created after the parser and retrieval repairs and kept out of tuning. Neither sample represents the distribution of real applicants.

## Resume extraction

Set A renders 12 profiles twice, once as PDF and once as DOCX, including columns, page breaks, headers and tables. Set B uses eight different profiles, four per format. The scripts run file extraction and the actual frontend parser before user correction. [Scoring](../tests/score.mjs) consumes each expected value once. Contacts are separate fields. Experience requires title, employer and both dates together. Education requires degree and institution. Project and achievement checks cover titles only.

Cells show **exact hits / proposed / expected**. Precision divides hits by proposed and recall divides hits by expected. Totals weight fields equally.

| Field | A baseline | A repaired | B independent |
|---|---:|---:|---:|
| Contact | 66/66/70 | 70/70/70 | 16/16/16 |
| Skill | 54/54/72 | 72/72/72 | 16/16/18 |
| Experience | 10/30/24 | 24/24/24 | 7/8/8 |
| Education | 24/24/24 | 24/24/24 | Unmeasured |
| Project | 24/24/24 | 24/24/24 | 8/8/8 |
| Achievement | 24/24/24 | 24/24/24 | Unmeasured |
| Total | 202/222/238 | 238/238/238 | 47/48/50 |
| Precision | 91.0% | 100% | 97.9% |
| Recall | 84.9% | 100% | 94.0% |

- Baseline PDF contacts scored 35/35/35 and DOCX 31/31/35. Four names in headers disappeared because body traversal skipped headers. The worker now includes header text. Use **Set up file import** to build the updated `applypilot-parser:m2.1` image if only the old image is installed.
- Each format scored 27/27/36 skills and 5/15/12 experience before fixes. Reproduce with a Tools & Technologies heading, spaced slash lists, employer-first entries, preceding date lines or parenthesized dates. The extractor now handles these structures while keeping CI/CD intact.
- Set B missed both skills under `Platforms: OpenShift, Linux` and failed exact comparison for `Platform Engineer at Sky Noon | 01/2023 - Present`. Experience precision and recall were both 87.5%. Inspect dates and missing skills during approval. Only eight roles were scored.
- The original development corpus separately scored 196/196/198 after fixes. Skills rose from 54 to 60 of 60. Contacts were 56/56/58 and the other four categories each scored 20/20/20.

## Screening evidence retrieval

Each positive question has one designated story. Scores count whether it appeared first or among the first three suggestions in the screening pipeline. They measure ranking with application filtering and keyword logic. They do not measure generated answer accuracy.

| Run | First | Top three | Unrelated suggestions on negative questions |
|---|---:|---:|---:|
| A MiniLM baseline | 35/40 | 38/40 | 5/10 |
| A MiniLM repaired | 35/40 | 38/40 | 4/10 |
| A keyword baseline | 18/40 | 18/40 | 1/10 |
| A keyword repaired | 18/40 | 18/40 | 0/10 |
| B MiniLM | 19/20 | 20/20 | Unmeasured |

A uses ten stories with four paraphrases each. B uses ten new stories with two each. A missed “How did you support right-to-left scripts?” and “How have you reused intermediate outputs?” in the top three. Removing generic keyword overlap such as “used” eliminated the COBOL false suggestion. French, payroll systems, electrician licensing and patents still surfaced weak semantic suggestions. All four A runs requested clarification on all ten negatives and produced zero automatic starters for them. Similarity alone remains insufficient evidence.

The earlier M4 development benchmark remained at 35/40 first and 39/40 top three. “How do you prevent bugs from coming back?” missed the intended testing story.

## Defects and regression coverage

The first independent API pass had four failures in eight checks. The malformed URL and mixed skill list were discovered separately. [Release regressions](../tests/test_release.py) cover all six cases.

| Reproduction | Observed before | Verified after |
|---|---|---|
| Create owner with twelve spaces | Setup succeeded | 422 on setup, existing login rules retained |
| Save identical manual evidence with changed case, spacing and new request key | Two records | 409 and one record. Normalized comparison runs under the write lock |
| Save identical roles with different job query IDs | Second rejected as duplicate | Distinct IDs survive. Explicit requisition takes precedence and tracking-only variants remain duplicates |
| Change first saved answer version to 88 in a backup | Restore accepted invalid history | Sequence validated before restore. Export reads a consistent transaction |
| Save URL `https://[` | Accepted | Invalid URL rejected |
| Verify WCAG and JavaScript separately, then compare `Required: WCAG, JavaScript` | One combined requirement, neither matched | Two matched requirements. A bare acronym alongside a known term is split. OR and compound experience fixtures remain intact |

The backend suite also exercises invalid and blank inputs, malformed files, stale and private evidence, conflicting evidence, migrations, answer history and pairing expiry and revocation. Anonymous and logged-out requests returned 401 across nine read/write endpoints. These are functional checks of documented access rules.

## Fresh package and second application

The [journey](../tests/release/journey.mjs) starts a separate desktop server, uses the launch handoff and imports a DOCX with a header name, email, repeated WCAG, JavaScript and a project. Five suggestions remained after deduplication. Four were approved, with explicit permission to share the email. Each fictional employer used the same UI Engineer requirements. Both verified skills matched. The second question added “keyboard” to the first accessibility question. The third repeated the second with manual entry as a warm control.

| Employer | Answer path | Actions to approval | Actions through fill | Answer characters entered | Automated elapsed through fill |
|---|---|---:|---:|---:|---:|
| Meridian | Manual | 12 | 22 | 90 | 28.073 s |
| Seabrook | Reuse as draft | 11 | 21 | 0 | 6.898 s |
| Fairbank | Manual control | 12 | 22 | 90 | 6.613 s |

Each instrumented click, selection or field fill counts once. A single fill enters the entire manual answer. Counts include pairing and preview through fill, exclude initial setup, import, tracking and real submission, and omit human reading and writing time. Reuse replaced evidence selection and answer entry with one draft action. Approval remained mandatory and Copy was unavailable before approval. The warm manual run was 285 ms faster than reuse. Startup and run order confound the first comparison. The five-person, 30% time-saving goal remains unverified.

The test loaded a copy of the extension pointed at port 18769. All three pairings and previews filled only the selected email and answer, preserved the existing city and left Submit untouched. The test recorded simulated submission updates with the approved text and follow-up date 2027-04-05. Lock returned 401, process restart retained three jobs and the export contained the expected final answers and follow-ups.

Recovery initially timed out waiting for Create workspace. Reusing the same tab across servers allowed fragment-only navigation to leave the locked screen mounted. The harness now navigates through a blank page. Recovery resumed from the same saved synthetic bank with a new export and empty destination. Four evidence records restored, all three job objects equaled the export and Seabrook history displayed the answer. This was a staged pass. A single uninterrupted rerun was not performed.

## Reproduction and final checks

Run from the repository root with the configured development environment, local model, Docker parser and free ports 18766–18769. See [desktop setup](09-desktop.md) and [extension setup](08-extension.md). Set PILOT_CHROMIUM to the Playwright Chromium executable for extension checks. Use two distinct unused extractions of the ARM64 ZIP for the last two commands. Never point these tests at a personal workspace.

~~~powershell
npm.cmd run build
.venv\Scripts\python -m pytest -q --tb=short
.venv\Scripts\python tests/resumes.py
.venv\Scripts\python benchmarks/m4/retrieval.py
.venv\Scripts\python tests/release/evaluate.py
.venv\Scripts\python tests/release/holdout.py
$env:TEST_IMPORT='1'
node tests/browser.mjs
node tests/extension.mjs
.venv\Scripts\python tools/package_desktop.py --windows-arm64
node tests/portable.mjs "<fresh portable folder>"
node tests/release/journey.mjs "<another fresh portable folder>"
~~~

- Production build and packaging passed. Pytest passed 81 tests with one Starlette TestClient deprecation warning.
- Chrome workflow passed with Docker import enabled. Chromium pairing, preview, selection, readback, undo, screening, revocation, ten controlled layouts, element replacement, sensitive relabeling and delayed reset passed.
- Portable smoke passed on a fresh extraction with setup handoff, paste, verification, local semantic matching, excerpt draft, lock and no external browser requests observed. The guard refused a previously used folder before that run.
- No new live portal tests, other operating systems, real applicant documents, long-running use or human timing study were included. The [portal matrix](08-extension.md) retains its previous scope. Controlled writes do not certify Greenhouse, Lever, Workday or Naukri. Local generation remains experimental.
