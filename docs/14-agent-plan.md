# ApplyPilot application agent | Design proposal

**Proposed for review.** Baseline 5626a35. No implementation, migration, new permission or change in supported portals. The existing [requirements](01-understand.md) and [contributor guidance](../AGENTS.md) still govern the released workflow. Navigation, attachments and submission would change those boundaries. Amend them explicitly before implementing those capabilities. Keep live submissions out of development and QA.

## What the applicant should do

1. Review one card per employment role, education program or project. Correct the source grouping once. Add details the resume omits. Choose what may be shared for applications.
2. Paste a posting URL and choose **Open and analyze**, or use **Analyze this job** on the current page. Check the employer, role, requisition, location and any conflicting requirements. Show the existing application immediately if this is a repeat.
3. Choose a resume and review the destination and proposed sharing scope. Show a single summary of supported fields, changes, missing answers and unsupported steps. An optional per-application approval can cover repeated unambiguous fields across verified steps. Retain individual exclusions and the existing manual preview mode.
4. Follow the progress panel. Resolve only questions that need a decision. If the portal requests sign-in, account creation, OTP or CAPTCHA, finish it personally in the browser. Resume explicitly. Check the job and destination again after transitions.
5. Review actual form values, attachment, employer, job and final answers. Submit personally by default. A separate, explicitly authorized final click is a later option only for permitted, verified flows. Inspect the resulting receipt. If the outcome is unclear, check the portal before any further action.

## Baseline and diagnosis

The isolated [file worker](../parser/parse.py) emits text and locations. PDF text is page-oriented. DOCX extraction includes the first header, paragraphs and table cells. The [web extractor](../web/extract.ts) consumes a flat sequence. It keeps a section, the last candidate and a possible preceding date. It can attach bullets but often treats ordinary continuation lines as records. A recognized section heading clears context. A duplicate header also clears the last record. A date range in a bullet can replace the enclosing dates.

The [import review](../web/Import.tsx) and [bank](../bank.py) compare detail text as part of non-skill identity. A punctuation change can create a second record, while two legitimate roles at one employer must remain distinct. The bank requires an employer for saved experience, so invalid suggestions can create work even when they cannot be committed. Source excerpts and details have 5,000-character limits. Avoid concatenating long jobs into a field that truncates or rejects them.

### Observed probes

Ran the current TypeScript extract function in memory under Node using synthetic lines. No real resume or portal was used. These are suggestion counts before approval. The user's exact TCS layout remains unverified.

| Input under the relevant heading | Observed | Required regression |
|---|---|---|
| Assistant System Engineer / TCS / Jan 2021 - Present / Maintained APIs / Improved dashboards, one line each | Three experience candidates including two without employers | One role with both responsibilities |
| B.Tech / Example University / 2016 - 2020 on separate lines | Two education candidates | One program with degree, institution and dates |
| Same Developer and TCS header twice, with Built APIs and Maintained billing as separate bullets | Second bullet becomes a separate experience candidate | One role with both bullets and both source locations |
| Same degree and institution twice, changing the date separator from hyphen to en dash | Two records | One logical record with both references |
| Developer at TCS from Jan 2020 to Present, bullet mentioning 2021 - 2022 | Employment interval changed to 2021 - 2022 | Keep role dates and retain the dated bullet |
| Invoice project / Built APIs / Reduced manual review on separate lines | Three project candidates | One project with two detail lines |

## Increment 1 | Record grouping and correction (US1, US2)

- Reproduce first with synthetic text, PDF and DOCX versions, preserving line breaks, indentation, page transitions and table layout. Compare locally with redacted examples if available. Identify text-order problems separately from grouping errors.
- Retain ordered source spans with raw text and location. Build provisional sections and blocks before emitting candidates. Interpret company, role, degree, institution, project title and dates together. Distinguish a header date from a bullet date. Use a separate unassigned group for genuine uncertainty. Never drop a unique line, guess a month or promote an inferred fact.
- Model a single employer with dated roles, a role with responsibilities, achievements and related projects, and a school with distinct programs. Allow independent projects and awards. Link child evidence to parents without creating duplicate standalone facts. Preserve overlaps, promotions, rehires and concurrent study. Do not assume a client is the employer.
- Compare normalized keys after grouping. Use role, employer and interval for employment, institution, program and interval for education, and title plus context for projects. Normalize punctuation and equivalent dates only for comparison. Treat TCS and a longer company name as a possible alias until confirmed. Only consolidate unambiguous repetitions. Show changed details as a diff and conflicting dates side by side. Use the same server-side comparison for preview and commit, with request retry protection and a revision check.
- Show source beside each card. Allow split, merge, move line, edit, undo, skip, and explicit approval of reviewed cards in a batch. Preserve original spans independently from edits. Offer a separate opt-in cleanup for existing duplicates. Keep the chosen identity, retain historical versions, invalidate stale downstream references and preserve submitted snapshots. No automatic cleanup on upgrade.
- Keep existing paste and upload entry points. Prefer one authoritative grouping implementation shared by paste and upload. Evaluate moving the current TypeScript rules to the local backend behind parity tests before rewriting them. Process pending text transiently. For persisted changes use Alembic, a checked pre-migration backup, versioned export, old-backup import and rollback tests. Avoid retaining complete source files by default.

**Exit criteria.** Pass every probe above, plus different genuine roles at TCS, same school with two degrees, multi-page headers, broken columns, long histories, repeated import and edited re-import. Every meaningful input line remains inspectable. No silent cross-role merges or new records on unchanged repeat import. Re-run [the previous evaluation](10-testing.md) and a fresh holdout. Report record precision and recall, false merges, duplicate suggestions, date accuracy, detail-to-parent accuracy and edits per resume. Keep the original 90% precision and 80% recall floors for work and skills. The old independent work precision of 87.5% missed that target.

## Increment 2 | One reusable profile (US2, US4, US5)

Build a profile view over the bank. Avoid another editable copy of work history or answers. Introduce typed facts only where the current title/context/details structure loses meaning.

| Information | Reuse policy |
|---|---|
| Preferred and legal names, phone, email, address components and links | Individually verified values. Distinguish residential address, preferred location and willingness to relocate. Imported contacts stay private until explicitly enabled. |
| Education, employment, projects and skills | Use approved record IDs and revisions. Repeated controls must bind to one role or program. Ask when two entries fit. |
| Notice period, earliest start, compensation expectations | Optional private defaults. Preserve units, currency, pay period, country, applicability and last confirmation. Ask for each application. Never equate current compensation with expectations. |
| Work authorization and sponsorship | Separate country-specific questions with explicit confirmation. Never infer from name, address, nationality or employment. |
| Screening answers | Keep approved text, original question, source revisions, employer scope and reuse choice. Suggest an editable draft on a similar question. Require approval before use in another job. |
| Consent, declarations, sensitive self-identification and verification challenges | Candidate handles these directly. No blanket consent. |

Use the existing [screening assistant](../screening.py) for job-relevant excerpts and approved drafts. Keep MiniLM for ranking and the keyword fallback. Preserve the personal-terms reuse restriction. Do not present assembled evidence as generated prose. If facts are missing, show one targeted question and offer **This application only** or **Save a verified fact**. Treat updated source versions as stale even when an earlier preview is still open.

**Exit criteria.** A second application can reuse common facts without retyping. No repeated prompt for an unchanged scoped answer within one run. Changes in employer, jurisdiction, units, negation or meaning trigger review. Test privacy defaults, expiry, deletion, stale approvals, conflict resolution and restore.

## Increment 3 | URL to reviewed job (US3, US6)

[Jobs](../web/Jobs.tsx) currently sends pasted text to the posting parser. URL and requisition support identity checks in [applications.py](../applications.py). They do not fetch a posting.

- Support a user-initiated HTTPS URL and the extension's current tab. For recognized public links, use documented read-only sources where permitted, such as the [Greenhouse Job Board API](https://developers.greenhouse.io/job-board.html) and [Lever postings API](https://github.com/lever/postings-api). Prefer explicit posting and apply URLs. Do not use employer-side submission APIs.
- For other pages, have the user grant access to the visible posting. Read [JobPosting structured data](https://developers.google.com/search/docs/appearance/structured-data/job-posting) and visible job content. Avoid an unrestricted backend URL fetcher. Ignore instructions embedded in the posting. Do not collect entire pages, unrelated account information or sensitive query parameters.
- Capture employer, title, requisition, location, work mode, job type, compensation where stated, dates, description, responsibilities, required and preferred skills, experience, qualifications and eligibility with field-level source references. Show differences between page and structured data. Preserve meaningful requisition identifiers and separate display URLs from temporary navigation links. Handle long descriptions explicitly instead of silently cutting at the current 30,000-character limit.
- Reuse current matching explanations. Show missing fields and uncertainty. If a board lists several jobs, ask which one. An expired listing, login gate or blocked source gets a specific explanation and direct paste fallback. Do not mark the job applied merely because the portal says it was previously visited.

**Exit criteria.** One URL leads to a populated review and evidence analysis without retyping on each supported fixture. Exercise redirects, differing query IDs, trackers, multiple roles, expired pages, absent extension, ambiguous locations, stale structured data, blocked access and duplicated jobs. Count required corrections by field.

## Browser architecture decision

| Approach | Strength | Cost or limitation | Recommended role |
|---|---|---|---|
| Existing Chrome Manifest V3 extension | Works in a tab the applicant opens, retaining the existing preview, permissions and pairing model | Cross-origin transitions need permission. A worker can stop. A chosen local file is not available from its filename. | Primary user experience |
| [Playwright](https://github.com/microsoft/playwright), Apache-2.0 | Browser tests, navigation assertions, frames and [file input tests](https://playwright.dev/docs/input) | A separate managed browser adds setup, process and sign-in overhead. Existing profile access is not assumed. | Controlled integration tests and permitted fixture evaluation |
| [Selenium WebDriver](https://github.com/SeleniumHQ/selenium), Apache-2.0 | Cross-browser automation and [standard file control support](https://www.selenium.dev/documentation/webdriver/elements/file_upload/) | Adds another driver and test stack without solving portal semantics | Reconsider only for a demonstrated browser gap |

Keep the current [worker](../extension/worker.js), detector and panel. Add narrowly tested adapters for portal-specific posting, step, field and receipt behavior. Separate recognition from permission to act. [Chrome activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab) is temporary. A pasted URL in the web app alone does not authorize reading an arbitrary page. Prefer explicit activation, and evaluate [optional site permissions](https://developer.chrome.com/docs/extensions/reference/api/permissions) on a user gesture for supported destinations. Avoid permanent access to all websites. A job can cross from a company site to an ATS. Show the destination and require renewed access where necessary.

## Increment 4 | Supervised multi-step agent (US4, US5, US6)

- Use a short-lived capture permission before a job exists. Bind the existing application-scoped pairing only after the applicant selects the job. Reduce repeated pairing by offering a user-approved switch to a new job from a connected device. Invalidate old previews and permissions. Do not silently expand an existing grant.
- Keep a durable local run record with job, expected site, adapter version, step, selected evidence revisions, pending decisions and last verified action. [MV3 workers can stop](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle). Keep tokens and transient previews out of durable logs. On restart require a fresh authorized connection and re-read the visible step. Never replay clicks from a saved queue.
- Find an unambiguous Apply destination, then map supported controls on the current step. Preview proposed values once per approved scope. Skip existing answers and changed fields. Read back writes, surface validation errors and navigate only when a tested adapter identifies a non-submitting transition. Never classify a generic Continue button as safe by label alone. Stop on loops, unexpected redirects or unfamiliar steps.
- Pause for login, registration, OTP, CAPTCHA or other verification. Use only the page the user has legitimately opened, with the site managing sign-in. Do not collect credentials, cookies or codes. After explicit resume, check job, origin, step and pending changes afresh.
- Provide **Pause**, **Resume**, **Stop**, **Retry scan** and **Complete manually**. Show current stage, confirmed fields, remaining decisions and last meaningful error. Show a step denominator only if known. Log action type, time, outcome and reason without raw answers, files, tokens or page dumps.
- The current tracker retains a filename only. Let the user choose a file for this run. Before uploading, show the destination, file and whether the portal may receive it immediately. Never infer a disk path or assume resume import grants upload permission. Test an ordinary user-selected attachment path on controlled fixtures. Match the displayed attachment and upload result. If unavailable, request manual attachment and verify the visible result if possible. Avoid persisting file bytes by default.

**Exit criteria.** Demonstrate a controlled application including two work entries, education, a personalized answer, dynamic validation, a selected file and a review page. Exercise Back, rerender, interruption, wrong tab, session expiry, repeated fields, changed defaults and failed upload. No incorrect writes, overwrite without approval, hidden transitions, challenge automation or unintended submission. Keep manual fill and tracking usable if the agent is off.

## Increment 5 | Final approval and reliable tracking (US5, US6)

Ship review and receipt detection before any agent-initiated submission. Reconcile actual readable fields, applicant edits, unknown values and attachment state. Keep the user's final submit action as the default. An optional agent click would require an explicitly revised scope, a specifically permitted adapter and a fresh single-use approval bound to job, destination, answers, attachment and form state. Invalidate it on change. All tests use controlled forms.

Use a separate attempt state from the existing application stage. Check employer plus requisition or stable portal ID, then canonical URL and possible duplicate matches. Lock the active attempt transactionally across tabs before any submission. A known submitted or unresolved attempt blocks another automated send. Preserve intentional reapplications as separately reviewed attempts.

| Observation | Tracker decision |
|---|---|
| Explicit, job-bound portal receipt or verified submitted status for this attempt | Append Applied once with timestamp, minimal confirmation reference, source and reviewed snapshot |
| Failed validation with no submission | Return to the relevant field for correction |
| Timeout, closed tab, ambiguous redirect, generic thank-you, or connection lost after click | Outcome unknown. Stop and reconcile manually. Never retry a submission automatically. |
| User confirms outside submission | Record separately as user-reported with its own provenance. Do not label it portal-verified. |

**Exit criteria.** Simulate duplicate clicks, multiple tabs, repeated receipts, old receipts for another job, changed values at approval and a crash before and after the send. Require zero false success records and zero duplicate sends in controlled tests. No promise of exactly-once delivery to third-party sites.

## Portal validation and effort

Use the [existing compatibility matrix](08-extension.md) as the historical baseline. Greenhouse and Lever each have three sampled detection-only pages. Workday returned HTTP 429. Naukri blocked the earlier probe. Begin with one permitted Greenhouse flow, then Lever. Treat Workday and Naukri as separate investigations only where permitted. Stop on restrictions. Support for one employer's configuration does not establish support for the whole platform.

Track URL capture, navigation, readback, repeated sections, file attachment, pause/resume, final review and receipt detection separately by portal, date and environment. Use realistic synthetic resumes and controlled multi-step forms for writes. Use permitted read-only portal inspection and employer-provided sandboxes if available. Never send test applications to real employers. Mark unsupported steps and provide a specific manual next action. Keep no paid service mandatory.

Compare the current and proposed flows on equivalent applications with the same evidence. The earlier reuse test saved 90 characters and one interaction, with no evidence of a human time saving. Measure initial setup separately from repeat use. Capture corrections, keystrokes, clicks, interruptions, failed writes and active time through final review. Include upload and pairing work. Counterbalance order and use the existing five-person, 30% time-saving goal as a target only. Keep results local and opt-in. Report manual fallbacks and errors alongside any improvement.
