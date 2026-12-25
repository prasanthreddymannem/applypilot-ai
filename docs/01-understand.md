# ApplyPilot AI · Product requirements

**Part E user story** Review unfamiliar fields, answer missing questions from chat and draft from confirmed sources. Keep undisclosed pay eligible, validate mappings before sharing and never submit automatically.

**Part D user story** Start without configuring employer feeds, import a hosted job link and close the panel during approved preparation. Stop at uncertain fields, verification or final review. Never replay an uncertain write or submit. See [browser scope](15-agent.md).

**Part C user story** As an applicant I want to refine a search in chat, approve a shortlist once, and return to individual forms for missing details and final approval. Only approved Greenhouse postings may receive routine details or a selected file. Changed listings and blocked forms must leave later jobs runnable. An interrupted write requires manual inspection. Gemini planning is optional and cannot authorize sharing or submission.

**Part B user story** As a returning applicant I want to confirm a detail once and search my chosen employer boards from chat. I should see the current step and job counts, pause and recover a search after reopening Chrome, save a match and open its form. Local profile questions must work with no key or extension. A disconnected panel or another login must never execute a stale command. Filling and submission keep their existing approval steps. Prepare remains hidden until implemented.

**Current scope** follows [SPEC](SPEC.md). This document records the original product. The new staged plan adds a local interview, optional Gemini, saved resumes and eventually opt-in Autopilot under strict limits. Submission remains manual today. LinkedIn and Naukri support link import only.

Proposed v1 for agreement · 19 December 2026 · GeeksforGeeks Build with Codex

## Product decision

### Approved extension-first increment after v0.1.0

**Goal-driven preparation (US3–US5).** A queue-authorized applicant can describe a role and location, answer a missing-location prompt, compare new public listings against verified evidence and continue through the existing form and screening tools. Preserve a bounded task history across panel closure. Recheck the queue and site on continuation. A paused task must stop scheduling steps. A read failure may retry once. Never interpret employer content as commands, retry a write automatically or infer that submission succeeded. User decisions still govern queue insertion, field sharing, attachments and submission.

**Reusable profile (US1, US2, US4, US5).** Grant profile access separately. The applicant can import a resume, add missing details and approve changes using the same evidence history. Only verified, shared values are available for reuse. Preserve existing values and require individual selection for street addresses and personal terms. Never deduce eligibility, currency, seniority, degree ranking or willingness to relocate from other answers. Reuse a prior screening answer across jobs as a reviewed draft. Measure repeated input by reading back actual fields on separate controlled applications.

**Continuity (US5).** Watch up to five public boards, retain successful results when another board fails, return to unresolved receipts after pairing and offer the next eligible job without submitting anything. Never persist application form contents in the discovery cache.

For daily search (US5), an applicant can review a pasted alert without granting access to a logged-in portal. Preserve a specific job destination, strip tracking parameters and leave ambiguous fields for correction. Use one queue grant across jobs and panel reloads until it expires or is revoked. Keep owner approval, selected file sharing and final submission under candidate control.

These scoped changes supersede earlier exclusions for navigation, files and monitoring in the source checkout. See [the workflow and limits](15-agent.md).

- As an applicant I can review grouped roles and education, correct a grouping and retain the source. Protect employment dates from dates inside achievements. Keep promotions distinct.
- I can monitor one chosen public board while Chrome runs, filter locally, review a job before saving and resume several saved applications after restarting. Watching must be optional and removable. Discovery alone never adds an application.
- I can grant queue access separately from single-job pairing. Open the selected hosted form on request. Check the posting identity before sharing, require a deliberate file choice and sharing action, pause for verification and withhold conflicting current roles.
- I can review missing fields, correct changed answers and submit personally. Approval alone cannot record success. Keep uncertain attempts pending and distinguish user reports from observed confirmation. No real submissions in tests.

### Original scope

Help a working software engineer finish a second application faster, with fewer repeated keystrokes and answers they can defend in an interview. The **Career Evidence Bank** supplies both the browser extension and the application workspace. A correction should improve future applications while preserving the record of earlier submissions.

Start with one person per private installation, English resumes and postings, desktop Chrome, and a local web app. These are proposed launch boundaries. The complete core workflow must run after installation without a cloud account, paid API, model download, GPU or internet connection beyond visiting the employer's site.

## Why this product

Applicants describe [repeating screening answers](https://www.reddit.com/r/jobsearchhacks/comments/1szsnbz/the_most_exhausting_part_of_job_searching_isnt/) and [correcting parsed forms while maintaining spreadsheets](https://www.reddit.com/r/recruitinghell/comments/1o9ls9r/is_it_just_me_or_is_manually_filling_out/). These accounts suggest problems to test. They do not measure prevalence.

| Existing capability | Decision for ApplyPilot |
| --- | --- |
| [Simplify](https://help.simplify.jobs/help/articles/2415391-use-copilot-to-autofill-applications) fills forms and reuses exact answers. Its guide warns about stale dates and company names. | Show what changed since approval and distinguish reusable facts from employer-specific wording. |
| [Jobless](https://www.jobless.dev/extension) retrieves similar stories. [ProofOfFit](https://www.proofoffit.com/) links requirements to evidence. | Carry the same approved evidence through fit review, answers, form entry and interview recall. Invalidate dependent suggestions after corrections. |
| [Teal](https://help.tealhq.com/en/articles/9525013-leveraging-your-job-tracker-tools) links resumes to jobs. [Simplify Autopilot](https://simplify.jobs/faq) records submissions. | Give people who submit manually a dated, portable record with explicit gaps when the final contents are unknown. |

The hypothesis to validate is that reviewing changes takes less effort than checking every field from scratch. Competitor capabilities above come from published descriptions. Comparative usability remains untested.

## A complete journey

1. Install locally, create a private workspace and import a resume or paste text. Review the extracted details that matter for the first application. Allow the rest to wait.
2. Paste a posting, save the original text and identify constraints. Compare required and preferred qualifications with approved experience. Decide to proceed, save for later or archive.
3. Open the employer form and invoke the paired extension. Preview routine fields together. Select a screening question, inspect suggested stories, add a missing detail once and approve the response for this role.
4. Fill selected fields, inspect the result, attach the resume and submit personally. Confirm the outcome in ApplyPilot and reconcile any last-minute edits.
5. On another posting, reuse the approved details and project story. Review changed context. When a recruiter calls, reopen either application's posting, resume and answers.

## Evidence and trust rules

Verified means the candidate explicitly confirmed the information. A resume, a model response and a previous application each provide context. None independently verifies a claim.

| Record | Minimum information |
| --- | --- |
| Profile and work history | Contact details, links, employer, role, date range with precision, current-role flag, source and approval per reusable field |
| Skill | Name, approved aliases, context such as professional or personal use, optional dated usage and supporting experience |
| Project story | Situation, personal contribution, tools, outcome if known, linked role, source excerpt or candidate note, sharing restrictions |
| Answer | Original question, approved wording, source revisions, role and company scope, approval date and reuse preference |
| Application | Employer, role, optional URL and requisition ID, posting snapshot, stage, dated events, resume version, final answers, next action and unknowns |

Every reusable fact has a stable identity, revision, origin, confirmation time and state. New imports start pending. Keep conflicting values separate until resolved. Editing a fact creates a revision requiring confirmation. Withdrawn, conflicting or superseded facts are ineligible. Flag dependent matches and answers for review before reuse, including in open extension previews. Never silently promote text from an edited answer into a fact. Private notes stay out of suggestions, form filling and model inputs.

## V1 user stories and acceptance criteria

All six stories are release requirements. A failed criterion blocks the affected capability from being advertised. Optional experiments have separate gates below.

### US1 · Import my resume once

As an applicant I want to correct extracted data in context so mistakes do not spread.

- Accept text PDFs, DOCX with ordinary paragraphs and simple tables, or pasted text. Extract candidate contact fields, links, explicit skills and recognizable employer, title and date blocks. Show the source beside each suggestion. Leave uncertain boundaries unassigned and allow manual selection from the text.
- Allow individual edits, rejection, confirmation and manual entry. Reimporting identical content creates no duplicate facts. A revised resume shows changes before merging. Preserve distinct roles at the same company.
- For scanned, encrypted, damaged, oversized or unreadable files, explain the problem and offer paste. Preview reading order for columns and warn about partial extraction. Never report an empty import as successful. A failed import leaves existing records intact.

### US2 · Maintain my Career Evidence Bank

As an engineer I want to record what I personally did and control what can be reused.

- Create, search, edit, confirm, restrict and remove skills, work entries, stories and answers. Follow a suggestion back to its exact excerpt or dated manual confirmation.
- Distinguish team results from individual contributions. Preserve approximate dates and unknown outcomes. Never derive skill duration from job tenure alone or double-count overlapping periods. Ask the user to confirm duration when a form requests it.
- Changing a project metric invalidates every dependent reusable answer. The original application remains readable as submitted until explicitly deleted. A stale open tab must refresh before filling.

### US3 · Decide whether a role is worth my time

As a candidate I want to see the reasons for a match and the questions still open.

- Preserve the pasted posting. Suggest editable requirements linked to original lines, including required, preferred and unclear wording. Allow splitting, merging and correcting items. Preserve alternatives such as Java or Kotlin. Show unclassified text for review.
- For each item show direct evidence, related experience, no confirmed evidence or needs clarification, with the reason and linked sources. A user-confirmed mismatch is distinct from missing evidence. Show explicit location, onsite, availability and eligibility constraints separately from skills.
- Test Java versus JavaScript, C++ versus C, Docker versus production Kubernetes, negation and personal versus professional experience. Related tools alone cannot satisfy a requirement. Recompute on evidence changes. Omit interview probabilities and opaque ATS scores.

### US4 · Answer screening questions accurately

As an applicant I want to reuse relevant parts of prior answers while keeping claims accurate.

- Accept a pasted or explicitly selected question and any length limit. Retrieve approved answers and stories using question type, approved aliases, tags and ranked text search. Explain the match and let the user choose another source.
- Assemble an editable draft from approved excerpts and structured story fields. Show the supporting facts beside each claim. For missing evidence, ask one focused question or leave the answer blank. A motivation question needs the candidate's own reason. Never invent enthusiasm, ownership, tools, numbers or dates.
- Default answers to the current application. Explicitly reusable answers may be suggested elsewhere. Recheck employer names, dates, question intent, limits and evidence revisions. Require approval for this question before insertion. A new edit clears approval. Warn on excess length and never silently truncate.
- Example test: an approved service-restoration story should surface for a differently worded incident question. If the new prompt asks who led the response and the story only confirms participation, request clarification. A second employer must never inherit the first employer's name automatically.

### US5 · Fill repetitive fields in my browser

As an applicant I want to fill safe fields together and see exactly what still needs attention.

- First target is standalone Greenhouse forms on job-boards.greenhouse.io in Chrome Manifest V3. A [public form example](https://job-boards.greenhouse.io/truecaller/jobs/8497725) shows common fields. Support depends on verified controls and layouts. Start with visible, enabled, unambiguous native inputs for first and last name, email, phone, LinkedIn, portfolio, current employer and title where present, plus approved screening text in a selected textarea.
- On user invocation show site, application, labels, values, sources and skipped reasons. Apply only checked fields after confirmation. Recheck origin, field identity, empty state, limits and evidence revision at fill time. Cancel on navigation or changed context. Avoid saved personal values in page-injected UI before confirmation.
- Skip hidden, disabled, ambiguous, prefilled and unsupported controls. Leave passwords, identity numbers, salary, authorization, demographics, consent, attestations, files and submission to the user. Never automate CAPTCHA or navigation.
- Read values back after page updates. Report rejected, reformatted or reverted fields individually. Retry skips successful fields. Undo only values still matching the extension's last write during this session. Never erase subsequent manual edits.
- For embedded forms, custom widgets, unsupported sites or a disconnected extension, keep manual copy available in the workspace. Show the limitation clearly. Do not count copied fields as autofilled.

### US6 · Remember what I sent

As an applicant I want to resume unfinished applications and prepare for follow-ups.

- Save drafts across restarts. Search and filter by employer, role and stage. Support saved, preparing, applied, interviewing, offer, rejected, withdrawn and archived, with corrections, dated notes and optional next-action dates.
- Warn on the same requisition ID at the same employer or equivalent posting URL. Permit intentional reapplications as separate attempts. A retry must not duplicate a saved event.
- Only explicit user confirmation marks an application applied. Prompt for the actual resume version and final answers, allow corrections and label unconfirmed items unknown. Preserve the selected file locally when the candidate opts in. Otherwise record its name and version identifier and explain that the file cannot be reopened.
- Reopen an application after the posting disappears or the bank changes. Show the original posting, available documents, confirmed answers, date and next step. Keep historical corrections distinguishable from later profile edits.

## Privacy and self-hosting

- Default to a loopback-only single-user service with authenticated access, origin checks and revocable extension pairing. Restrict extension access to the invoked tab and configured local service. Never expose the entire bank to page scripts. Reject unpaired, expired and wrong-origin requests.
- Treat resumes, postings and page content as untrusted data. Bound file size, decompression, memory and processing time. Isolate parsers, disable external fetches, render text safely and ignore instructions embedded in documents. Never execute document macros.
- No default telemetry, hosted inference, remote fonts or third-party analytics. Omit personal data, prompts, answers and tokens from logs. Explain that employer pages can observe inserted values before submission and clipboard contents can persist.
- Store data under the user's OS account. Document reliance on device encryption and the exposure of local files and backups. Offer versioned JSON export and restore with optional attachments. Warn that exports contain personal data. Validate before import and roll back failed restores.
- Before deletion show dependent records and retained snapshots. Offer removal from history too. Full wipe clears live records, stored files, indexes, caches and pairing credentials. Explain limits for independent backups, employer copies and exports. Verify deletion after restart.
- Publish source, reproducible setup, extension installation, upgrade, backup and recovery instructions. Proposed project license is Apache-2.0 subject to owner agreement. Track dependency licenses, notices and model terms separately. Public multi-user hosting is outside v1.

## Open-source feasibility and decisions

Desk review of upstream documentation. Hardware figures below are evaluation targets or published artifact sizes. Runtime measurements remain pending.

| Component | Capability and limits | Decision |
| --- | --- | --- |
| [pypdf](https://pypdf.readthedocs.io/en/latest/user/extract-text.html) and [python-docx](https://python-docx.readthedocs.io/en/latest/api/document.html) | CPU text extraction. PDF reading order is uncertain and decompressed streams can consume gigabytes. DOCX revisions, floating objects and nested structures can be missed. Neither understands career facts. | Use bounded workers, deterministic field parsing and source review. Defer OCR and legacy DOC. |
| [SQLite FTS5](https://www.sqlite.org/fts5.html) | Embedded CPU search with BM25 ranking. Tokenization loses punctuation and lexical search misses paraphrases. | Use transactions, explicit skill identifiers, aliases and question categories. Verify FTS5 availability during setup. Keep the index rebuildable. |
| [Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) and [scripting](https://developer.chrome.com/docs/extensions/reference/api/scripting) | User-initiated temporary access to the main origin. Dynamic widgets and cross-origin frames need separate handling. | Use browser APIs and narrow portal-specific rules. Test with [Playwright](https://playwright.dev/docs/chrome-extensions) in Chromium and manually in Chrome. |
| [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) | Apache-2.0 English sentence encoder, 384 dimensions, truncates after 256 word pieces. About 90 MB of float32 weights, plus runtime. CPU feasible for short entries. Similarity cannot establish truth. | Optional experiment for paraphrase retrieval. Compare top-three results against lexical retrieval on held-out questions before adding the dependency. |
| [Qwen3-4B GGUF](https://huggingface.co/Qwen/Qwen3-4B-GGUF) via [llama.cpp](https://github.com/ggml-org/llama.cpp) | Apache-2.0 weights, MIT runtime. Q4_K_M is about 2.5 GB on disk. CPU inference supported. Context cache, runtime and OS require extra RAM. Structured output cannot ensure factuality. | Defer free-form generation. Test locally on 8 and 16 GB machines with short contexts only if extractive drafts prove inadequate. No required model service. |

## Release evidence required

These are proposed pass conditions, not achieved results. Use synthetic or consented redacted fixtures and publish failures alongside results.

1. Run a fresh install, restart, export, restore and wipe on a four-core CPU with 8 GB RAM and no GPU. Block external traffic for the workspace. Record peak memory and timings. Target under 10 seconds for a five-page text resume and under two seconds for search across 1,000 bank entries.
2. Test at least 20 labeled supported resumes across PDF and DOCX plus malformed, scanned, encrypted and complex-layout cases. Require at least 95% precision and 90% recall for contact suggestions and report work-history and skill results separately with a 90% precision and 80% recall floor for each. Zero automatic approvals.
3. Review 20 postings and 40 screening questions including paraphrases, contradictory facts and missing evidence. Require zero unsupported direct matches or invented claims in the suite. Retrieve a relevant source in the top three for at least 90% of answerable questions. Report unanswered cases separately.
4. Exercise at least ten representative form fixtures including rerenders, validation failures, duplicate labels and hostile hidden inputs. Require zero wrong writes, overwrites, sensitive fills or submissions and at least 95% successful readback across eligible fields. Verify detection on three current public forms without submitting. Use controlled forms for writes. Publish the tested scope and date.
5. Test unauthorized pairing, hostile page requests, stale approvals, failed imports, concurrent edits and interrupted saves. Confirm no private data in logs or unexpected network traffic.
6. Observe five working engineers completing two comparable applications each with a manual baseline and varied task order. Measure setup separately, time to review-ready, repeated typing, corrections and later recall. Target a median 30% reduction in second-application time versus manual completion without increased factual errors. Treat this as a pilot, and publish only measured claims.

## Deferred scope

Bulk applications, automatic submission, job scraping, inbox synchronization, resume generation, coaching chat, hosted accounts and universal autofill are outside v1. Expand portal coverage one verified adapter at a time. Revisit the first portal after confirming where early users actually apply.

## Section grouping and approval

During import a candidate can review technology names separately while retaining the full job or project description. Inline product labels and wrapped bullets stay with the parent. Store a job's city independently of role, employer, dates and contact location. Uncertain suggestions start unchecked and a single approval action saves only included items.

## One-page resume review

A returning applicant can import text-based files without Docker, inspect section counts and text outside suggestions, correct missed items, choose contact reuse once and approve all new details together. Empty work or education sections require a visible warning. Automated testing must never populate a real profile. The user’s A–D sequence supersedes the original stage order for this iteration. Stop after Part A for testing.

## Prepare a selected application

As a returning candidate I want to authorize routine details once per job. I can approve reviewed resume records together, explicitly enable contact reuse, and pick a resume for that employer. Preparation must check the destination, preserve existing answers, detect conditional controls, and stop on unexpected changes. Saving a missing routine detail from the form should fill it when the original authorization is still valid and offer it on subsequent approved applications. Profile data must survive restart while revoked access stays revoked. Sensitive decisions, uncertain answers and submission remain mine.

As a job seeker I can narrow a search using supported preferences. Unsupported requests should lead to clarification. A model may suggest a tool only on explicit request and cannot authorize actions.

### Interview practice from a saved job

A candidate can open Prepare from chat or a saved application, compare requirements with verified profile details and rehearse a project or behavioral question. Show missing support as uncertain. Keep drafts in page memory only. Save self-assessment ratings against a fingerprint of the questions. Resume when questions still match and clear ratings on restart of practice or job deletion.

A candidate can run one public search or schedule recurring local checks without Chrome, inspect current matches and pause or clear the schedule. Discovery never submits forms. Hosted accounts support on-demand searches. The local server must stay running for recurrence. The data directory backup includes searches and practice ratings, which are excluded from JSON exports.

### Agent controls

Ask to search, adjust a city or salary, exclude senior positions or schedule a reminder. Review the changes in the search card. A follow-up, assessment or interview reminder updates the selected application only after confirmation and appears in Needs you when due. A role may have one active reminder. No outbound reminder is sent. Local searches work without Gemini. The assistant defaults to a maximum of 50 model attempts per day per profile. Set the server environment variable `APPLYPILOT_GEMINI_DAILY_LIMIT` between 0 and 1000 to change this application limit. Provider limits may be lower. A value of 0 disables assistant requests. Manual Gemini connection tests are separate.

### Communication and materials

A candidate can review a message against a selected job and record a decision, follow-up date or draft version. Never infer a successful submission from message wording. Pasted messages are classified in the browser. Saved notes, draft versions and communications are part of application history and exports. Deleting the job deletes them.

For optional Gmail subject matching from a local checkout, enable Gmail API in Google Cloud, configure the consent screen and test users, and create a Desktop OAuth client. Store its downloaded JSON outside the checkout and data directory. Install with `python -m pip install "google-auth-oauthlib>=1.2.2,<2"` in the local environment and set `APPLYPILOT_GMAIL_DESKTOP_CLIENT` to the absolute JSON path before launching. Open Jobs, choose a job, then Materials & email and Check Gmail subjects. Accept the Google prompt only for the intended account. The [metadata permission](https://developers.google.com/workspace/gmail/api/auth/scopes) can access email headers and labels. ApplyPilot requests subjects from up to 15 inbox messages on demand. No token is saved to disk. Remove the environment setting and revoke consent in Google Account to disconnect. Public OAuth distribution requires separate Google review. The hosted login sender is independent.

## Supervised search and follow-up

Ask for jobs and include “prepare my applications” to enable supervised preparation in the search preview. With the search approved, save up to three matching supported jobs with verified skill support and no flagged gaps, conflicts or unresolved checks. Keep uncertain results for review. An idle paired panel can offer a batch preview. A user approves preparation and every submission separately. Local and hosted recurring searches need a running service with persistent storage. Hosted scheduling checks due accounts sequentially and leaves browser work to the paired Chrome extension.

For optional desktop Gmail access, Jobs checks up to 15 Inbox subjects on request and matches them locally against saved applications. Opt in to poll every five minutes in the desktop server while signed in, even with the Jobs page closed. OAuth credentials stay in process memory until sign-out, expiry, disconnect or restart. Only newer, unambiguous subject matches for submitted applications can advance interview or assessment stages. Verify the sender yourself. The subject is not proof of authenticity. Ambiguous matches need review. No message bodies or hosted mailbox access. Interview practice is available from the saved job.
