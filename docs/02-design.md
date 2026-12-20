# ApplyPilot AI architecture and delivery plan

[SPEC](SPEC.md) supersedes the original roadmap. Keep one local FastAPI, SQLite, dashboard and extension application. Stage 1 retains the isolated parser and evidence revisions. Migration m4 adds optional original files and Gemini settings. Only the operating system stores the key. Model suggestions cannot authorize actions. New ML components and a background submission worker belong to later stages.

Design for review · 19 December 2026 · No implementation or benchmark results yet

[Product requirements](01-understand.md) define US1–US6 and the release criteria. Two refinements govern this design. US5 starts with a reusable detector for standard controls. Greenhouse is a candidate for testing alongside Lever and other portals. Local answer generation gets an early benchmark and a separate release decision. The model-free path is always available.

## 1. Decisions and trade-offs

Optimize for one engineer using a private installation on a four-core, 8 GB CPU machine. The frequent operations are reviewing evidence, searching a small bank and preparing a form. Parsing and inference are occasional, resource-intensive tasks. Measure end-to-end latency and peak memory on that machine before making performance claims.

| Criterion | Python + FastAPI | Java + Spring Boot |
| --- | --- | --- |
| Documents and retrieval | pypdf, python-docx and the Python sentence-transformers ecosystem can share fixtures and evaluation code. | [PDFBox](https://pdfbox.apache.org/) and [POI XWPF](https://poi.apache.org/components/document/) cover text extraction. ONNX Runtime Java can support embeddings with a matching tokenizer. |
| Local generation | Call a local llama.cpp process via a small typed client. Python is convenient for model conversion and evaluation. | The same HTTP interface works from Java. [Spring AI](https://docs.spring.io/spring-ai/reference/integrations/models/ollama/chat.html) also integrates local runtimes. |
| Performance | Async I/O keeps requests responsive. CPU-heavy Python needs isolated processes and bounded concurrency. | JVM parallelism suits concurrent CPU work. The same native inference engine and single SQLite writer limit both designs. |
| Maintainability | Pydantic contracts, strict static checks and generated TypeScript types reduce runtime drift. Native package compatibility needs testing. | Strong compile-time checks and mature migration and testing tools. Python-based model experiments would add a second backend toolchain. |
| Self-hosting | Ship a pinned Python environment and prebuilt UI in one image. Keep ML wheels outside the base image. | Executable JAR plus JVM or container gives predictable packaging. Native model binaries still need platform-specific builds. |

**Choose FastAPI** with Pydantic, SQLAlchemy and Alembic. The strongest advantage is sharing the ingestion, retrieval and evaluation pipeline. Spring Boot remains viable for a JVM-oriented team. No measured speed advantage is assumed. See [FastAPI concurrency guidance](https://fastapi.tiangolo.com/async/).

Use React, TypeScript and Vite for the workspace and extension side panel. Share accessible controls, formatting and generated OpenAPI types. Separate extension permissions and code bundles from the web app. A server-rendered UI would reduce browser state but duplicate interactive review logic in the extension. Serve built assets from FastAPI on the same origin. Node is a build dependency only.

## 2. Runtime boundaries

~~~mermaid
flowchart LR
  Web[Workspace] -->|session| API[FastAPI]
  Form[Employer form] <--> Script[Isolated content script]
  Script <--> SW[MV3 service worker]
  Panel[Extension side panel] <--> SW
  SW -->|paired scoped requests| API
  API --> Bank[Evidence and approval rules]
  API --> Jobs[Import and draft coordinator]
  Jobs --> Parser[Restricted parser process]
  Jobs --> Model[Optional local llama.cpp]
  Jobs --> Bank
  Bank --> DB[(SQLite + FTS5)]
  API --> DB
~~~

One modular application with separate modules for identity, imports, evidence, matching, answers, applications and extension access. Domain services own writes and approval checks. HTTP handlers validate requests and map outcomes. No external queue, vector database or hosted inference dependency.

Run one API process with a lifespan-managed coordinator. Persist long tasks in SQLite. Claim a queued task in a short transaction, lease it with an expiry and run outside the transaction. Allow one heavy task at a time by default. Poll status with backoff. On restart expire abandoned leases, discard incomplete output and retry safe tasks once against the same input revisions. Require explicit retry for missing uploads. Cancellation and stale input checks precede publishing. Inference failure leaves saved drafts intact.

## 3. Storage and consistency

Use SQLite on a local volume with foreign keys enabled per connection, short write transactions, bounded busy retries and [WAL](https://www.sqlite.org/wal.html). WAL allows concurrent readers and one writer. Avoid network filesystems. Use opaque IDs, UTC event timestamps and explicit date precision for career dates. Each mutable aggregate has a version for optimistic concurrency.

| Tables | Main columns and constraints |
| --- | --- |
| owner, sessions, pairings | Single owner, password hash, token digest, scope, extension origin, expiry, revoked time. Separate browser and extension credentials. |
| documents, source_spans | Document ID, content digest, kind, parser version, extracted text, optional retained file BLOB. Span references document, page or paragraph and offsets into immutable extracted text. Manual notes are sources too. |
| evidence, evidence_revisions | Stable evidence ID, kind, current revision, visibility. Unique (evidence ID, revision), typed payload, review state, confirmed time. Immutable content. Profile fields have independent IDs. |
| revision_sources, revision_links | Join revisions to spans and to specific supporting revisions. Reject cycles. Index reverse dependencies. Store roles, project contributions, skill uses and approved aliases separately. |
| postings, requirements, matches | Immutable posting versions, employer, role, canonical URL, requisition ID, original text. Requirement spans, priority, alternative group, candidate correction. Match reason, supporting revision IDs and algorithm version. |
| applications, events, snapshots | Posting version, stage, next action, attempt, event time, unique operation ID. Snapshot contains copied posting, confirmed final answers, unknowns and optional retained resume reference. Corrections append a new snapshot. |
| questions, answer_versions, answer_sources | Application, original prompt, limits, text, origin, reuse scope, approval, parent version and source revision links per claim. Store generator and model revision when applicable. |
| tasks, operations, search_entries | Task state, lease, input versions and error code. Unique operation key per principal with request digest and result ID. Rebuildable FTS5 entries keyed by revision. |

Use relational columns for identity, state and joins. Validate kind-specific JSON for changing story fields and freeze a schema version with snapshots. Keeping small retained files in SQLite simplifies atomic backup and deletion at the cost of larger databases. Discard original uploads after review unless retention is selected.

**Correction example.** Changing a latency improvement from 40% to 20% creates a pending revision. In one transaction retire the old value from retrieval, invalidate dependent answers and matches transitively, bump the bank version and expire fill previews. After confirmation index the new revision. Recheck eligibility on every read that can lead to insertion. Earlier submissions keep their recorded wording. A privacy deletion offers separate removal of those copies.

Index current state and kind, dependencies, employer plus requisition, application status and event time. Duplicate job detection warns without preventing another attempt. Use consistent database snapshots for export. Restore into a staging database, validate schema, digests and foreign keys, rebuild indexes, then swap under exclusive maintenance access with rollback. Exclude credentials from portable exports.

## 4. API contract

Base path `/api/v1`. JSON except multipart uploads and downloads. Generate OpenAPI and a typed client. Cursor-page collections. Return stable error codes, field issues and a request ID without document content. The extension receives only the extension routes.

| Area | Routes relative to base | Result |
| --- | --- | --- |
| Access | POST /setup, /sessions, /pairing-codes, /pairings/{id}/approve · GET /pairings · DELETE /sessions/current, /pairings/{id} | First-run owner setup with local bootstrap secret, login, inspect pending requests, grant and revoke |
| Import | POST /imports · GET /tasks/{id}, /imports/{id} · DELETE /tasks/{id} · POST /imports/{id}/commit | File or text to reviewable spans, then atomic selected changes |
| Bank | GET, POST /evidence · GET, PATCH, DELETE /evidence/{id} · POST /evidence/{id}/confirm · GET /evidence/{id}/dependents | Search, revise, confirm, inspect impact and remove |
| Fit | POST /postings · GET /postings/{id} · PATCH /requirements/{id} · POST /postings/{id}/matches | Versioned posting, editable requirements and evidence explanations |
| Answers | POST /applications/{id}/questions · POST /questions/{id}/drafts · GET, PATCH /answers/{id} · POST /answers/{id}/approve | Explicit mode, source links, limits and question-specific approval |
| History | GET, POST /applications · GET, PATCH /applications/{id} · POST /applications/{id}/events, /applications/{id}/snapshots | Draft, stage correction, confirmed submission and historical versions |
| Extension | POST /extension/pair, /extension/token, /extension/previews, /extension/questions, /extension/approvals, /extension/fills | Exchange code for a pending handle, redeem it once after owner approval, prepare suggestions, review selected question, approve text and redeem one-use fill authorization |
| Privacy | POST /exports, /restores, /wipe · GET /exports/{id} | Reauthenticate, inspect impact, explicitly commit destructive changes and expire downloads |

For example a preview request carries the selected application ID, document nonce, origin and descriptors with opaque field IDs, label, native type, autocomplete, empty flag and limits. Response includes preview ID, expiry, eligible values with source labels and per-field skip reasons. A fill request carries preview ID and checked field IDs. The server revalidates scope, versions and expiry before releasing the selected writes.

Return 202 plus task ID for long work. Use Idempotency-Key for retryable writes and If-Match for edits. Return 409 on key reuse with a different body or stale preview, 412 on version mismatch, 413 on size limit and 422 for invalid inputs. A consumed fill cannot be replayed. After uncertain delivery, rescan before retry. Only an explicit submission confirmation can transition to applied and create its snapshot atomically.

## 5. Evidence processing

### Resume to reviewed bank · US1 and US2

1. Stream into a private temporary file. Check signature, allowed type, size and DOCX expanded size before parsing. Initial limits are 10 MiB, 20 pages, 50 MiB expanded DOCX, 20 seconds and 512 MiB parser memory. Tune against fixtures. Enforce OS-level resource and network isolation on the supported deployment. A subprocess alone provides insufficient containment.
2. Extract [PDF](https://pypdf.readthedocs.io/en/latest/user/extract-text.html) pages or [DOCX](https://python-docx.readthedocs.io/en/latest/api/document.html) paragraphs and simple tables in reading order. Disable external relationships. Keep raw spans and a normalized search copy. Detect empty text, garbled order and partial extraction. Offer paste or manual selection.
3. Use section headings, contact patterns, skill aliases and dated role blocks to propose candidates. Preserve ambiguity, original punctuation and partial dates. Deduplicate identical imports by digest. Compare changed fields against the current bank. Show conflicts side by side.
4. Commit only reviewed selections with provenance. Never infer skill years from job tenure. Clean temporary files on success, failure, cancellation and restart.

### Retrieval and matching · US3

Split posting sections into editable clauses with source offsets. Preserve negation, alternatives, seniority, work context, required versus preferred language and uncategorized text. Display explicit constraints separately. Let users correct each extraction.

Filter out private, withdrawn, unconfirmed and out-of-scope entries first. Retrieve exact approved concepts and aliases, then question tags and [FTS5 BM25](https://www.sqlite.org/fts5.html) candidates. Preserve C++, C# and JavaScript as distinct canonical identifiers. Rank direct contextual evidence ahead of lexical similarity. Return up to three explanations with excerpts. Missing evidence means unknown. A confirmed mismatch requires an explicit conflicting fact. Only mark direct when all necessary qualifications are supported. Surface unclear duration, ownership or production usage for review.

Experiment with MiniLM on short story sections, using local cosine search over eligible vectors. Reranking may suggest related evidence only. Keep it if top-three recall improves by at least five percentage points on held-out paraphrases within the search latency budget. Rebuild or delete embeddings with their source revisions.

### Screening answers · US4

Show the origin on each answer and preserve it through edits.

| UI label | Behavior |
| --- | --- |
| Saved answer | Show previously approved wording and its original question and employer. Require fresh approval for this application. |
| Assembled from evidence | Select approved excerpts and combine structured story fields deterministically. Highlight gaps. |
| Local AI draft | Generate fresh prose from a bounded evidence selection using an installed, qualified model. Display model name and supporting excerpts. |
| Written by you | Save manual text. Offer separate confirmation before adding new facts to the bank. |

Check intent, employer names, stale dates, personal versus team attribution and field limits. Request missing information when the evidence cannot answer the question. For optional inference, send only approved public-to-employer excerpts and the selected question. Disable tools and network access. Treat instructions inside postings as data. Require structured claims with allowed source IDs. Reject unknown citations and unsupported numbers, dates or names. These checks cannot establish semantic truth. Require review of each generated claim before use. An edit revokes approval. On timeout or rejected output explain why and offer the explicitly labeled assembled option.

## 6. Local model benchmark before adoption

Compare the saved and assembled baselines with [Qwen3 0.6B](https://huggingface.co/Qwen/Qwen3-0.6B), [1.7B](https://huggingface.co/Qwen/Qwen3-1.7B) and [4B](https://huggingface.co/Qwen/Qwen3-4B-GGUF). This size sweep controls for model family. Start with Q4_K_M GGUF, non-thinking mode, pinned chat template and [llama.cpp tooling](https://github.com/ggml-org/llama.cpp/blob/master/tools/quantize/README.md). Verify licenses, hashes and conversion provenance. The 4B artifact is about 2.5 GB. Measure actual memory separately. Keep inference behind a local generate interface with no dependency on a specific model API in domain code.

- Freeze 20 development and 60 held-out cases split by candidate and story. Include 40 answerable and 20 insufficient or adversarial cases covering leadership, outages, motivation, changed employer, missing metrics, prompt injection and strict lengths. Annotate permitted claims and required abstentions.
- Give each method identical retrieved evidence, then run the full pipeline separately to expose retrieval errors. Pin runtime, threads, seed, decoding, 2,048-token context and 192-token output cap. Abstain if essential context cannot fit. Repeat three times on 8 GB and 16 GB CPU hosts. Record CPU, OS, cold load, warm p50/p95 latency, peak system and process memory, failures and output length.
- Two blinded reviewers check factual support, relevance, naturalness and time to acceptable edits. Resolve disagreements and publish counts including rejected drafts. Score raw generation separately from drafts reaching users.
- Proposed gate per hardware tier: zero unsupported factual claims reaching review in the suite, all insufficient cases flagged, at least 90% answerable coverage, no over-limit insertions, warm p95 under 15 seconds, no swapping or crashes and at least 20% less median editing time versus assembly. Pick the smallest passing model. If none pass, keep generation experimental and unavailable in the release. Publish the results even on failure.

## 7. Browser extension · US5

### Reusable field engine

The detector knows HTML semantics. A portal adapter can supply missing context. The central policy makes every write decision.

1. On explicit invocation inspect visible, enabled, editable main-frame native inputs and textareas. Collect associated labels, accessible names, autocomplete tokens, type, name, fieldset, limits and empty state. Keep existing values in the tab. Skip hidden, offscreen decoys, disabled, read-only, file, password, cross-origin frame and unsupported custom controls.
2. Resolve canonical fields from consistent autocomplete and label signals. Treat placeholder, name and nearby text as supporting clues only. Reject conflicting signals, repeated ambiguous sections and sensitive questions before mapping. A reference's email and the candidate's email must stay distinct. V1 bulk fields are given and family name, email, phone, LinkedIn, portfolio, current employer and title. A screening textarea requires individual selection and approval.
3. Adapters match an allowlisted origin and layout signature. They can normalize labels, identify sections and supply control-specific event handling. They cannot access bank credentials, bypass exclusions, click buttons or submit. Unknown layouts fall back to standard detection with unsupported controls skipped. Bundle adapters with the extension and version them independently in the compatibility matrix.
4. Preview in the side panel. On confirmation recheck document, URL, field fingerprint, visibility, empty state and length. Apply selected values using native setters and input/change events. Read back after rerenders, flag changes separately and never retry blindly. Stop on navigation or replaced controls. Undo only unchanged extension writes in the current document. Report partial success per field. A site can change data after verification. The candidate performs final review.

### Communication and trust

- Use [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab), scripting, sidePanel and session storage with optional host access for loopback. Restrict requests in code to the configured origin, fixed port and endpoint list. No blanket site permission. [Cross-origin requests](https://developer.chrome.com/docs/extensions/develop/concepts/network-requests) run in the service worker.
- In the authenticated workspace choose the application and create a random single-use pairing code valid for two minutes. Confirm the extension ID in the workspace before issuing a scoped session token. Bind it to the exact extension origin and selected application. Limit attempts, expire after inactivity and allow immediate revocation. Changing application requires a fresh workspace grant.
- Keep the token in trusted extension session storage. Check sender ID, tab, top frame and document identifiers. Ignore page messages and arbitrary URLs. Only selected writes enter the content script. Never expose the preview or bank to the page. Employer scripts can observe inserted text immediately.
- Expire previews after two minutes, on navigation, or after a relevant edit. Handle [worker suspension](https://developer.chrome.com/docs/extensions/develop/concepts/service-workers/lifecycle/) by rechecking the session and rescanning. Never replay a pending write. If disconnected, keep copy available in the workspace.

### Compatibility policy

Test generic controls first. Evaluate standalone Greenhouse and Lever independently, then prioritize additional portals by actual use. Record portal, host, layout, browser and adapter versions, test date, fields, eligible count, successes, skips, failures and known limits. Generic detection on an untested portal is explicitly experimental. Allow manual copy there. Enable automatic writes only on validated layouts, including validated standard layouts that need no adapter.

For each claimed portal require at least ten controlled representative fixtures, three current public dry scans and a permitted sandbox or equivalent controlled portal environment for write verification. Require at least 95% successful readback of independently labeled eligible controls and zero incorrect, sensitive or unsolicited writes. A dry scan alone qualifies detection only. Downgrade on regression or layout drift and retest before restoring support. Never send test applications to employers.

## 8. User experience · US1–US6

Open on **Continue applying** with the last active role, unfinished questions and one next action. First use starts with importing a resume or pasting experience. A sample workspace is unnecessary. Offer a keyboard-accessible route to start with a posting and add evidence as needed.

| Surface | Primary interaction |
| --- | --- |
| Application workspace | Persistent employer and role header with stage and save state. Switch between Fit, Questions and Record. Read the original requirement on the left and inspect precise evidence on the right. Prioritize unresolved constraints. |
| Evidence Bank | Searchable experience timeline with filters for skills, stories and answers. A detail pane shows source, approval and affected drafts before an edit. |
| Answer editor | Question and character counter above editable text, origin label beside the draft, linked excerpts alongside. Show changes from the prior answer and a distinct approval action. |
| Extension panel | Employer and destination at the top, selectable routine fields, skipped reasons and one question at a time. Finish with readback results and undo. |
| Application history | Searchable list ordered by next action. Reopen a dated submission with the exact posting, known answers, resume availability and changes since submission. |

Use a restrained ink and teal palette, generous spacing, readable line lengths and a consistent type scale. Keep evidence and action adjacent. Collapse split panes into a single column on narrow screens. Provide text and icons for status, keyboard navigation, visible focus, screen-reader announcements, accessible errors and WCAG AA contrast. Preserve edits on errors, show pending versus saved state, and offer conflict comparison instead of overwriting newer changes.

## 9. Privacy and deployment

- Default to one local Linux container, also targeted for Windows via WSL2, with a named local data volume and host port published only on 127.0.0.1. Bind the service to the container interface internally. Provide a Docker-compatible Compose configuration and verify an open-source engine installation. Keep optional inference on an internal network with no published port. Mount user-provided weights read-only. No runtime model downloads.
- Run as an unprivileged user with read-only application files, restricted temporary storage and no container socket. Verify parser isolation independently using a network-denied sandbox with only its input and output accessible. Block file imports on platforms failing the isolation self-test. Pasted text remains usable.
- Validate Host and Origin, including loopback DNS rebinding attempts. Use Argon2id password hashing, expiring HttpOnly SameSite=Strict sessions and CSRF tokens. Deny cross-origin web clients. Require bearer scope for extension routes and explicit pairing approval. Bundle assets locally, enforce restrictive CSP and render untrusted text without HTML.
- Exclude document contents, URLs with queries, answers, credentials and prompts from logs and caches. Disable telemetry and default external requests. SQLite and exported files rely on OS access controls and device encryption. Explain clipboard exposure, independent backups and residual storage limits. Wipe disconnects clients, stops workers and removes live database, WAL, temporary files, attachments, indexes and secrets.
- Before upgrades take a consistent backup, validate migration on a copy and retain the previous image digest. On failure restore the matching database and image together. Test clean install, offline restart and recovery. Document extension loading from a reproducible release ZIP and pairing separately.

## 10. Implementation and verification milestones

Each milestone ends with a working user action or a recorded feasibility decision. The numerical gates in [the requirements](01-understand.md) apply throughout.

| Milestone | Deliverable and dependencies | Exit criteria |
| --- | --- | --- |
| M0 · Feasibility | After design approval, prepare redacted fixtures, isolation probe, generic detector prototype and generation benchmark. | Record hardware results, threat tests and model decision. Identify viable portal test environments. No production claims from prototypes. |
| M1 · Private bank | US2, owner setup, migrations, manual facts, revision history and portable backup. | Confirm and withdraw facts, reject stale edits, restore a clean installation and verify deletion after restart. |
| M2 · Resume review | US1 on M1. Restricted parsing, source display and merge review. | Meet extraction thresholds on 20 supported resumes, reject hostile inputs, meet ten-second target and preserve data on interrupted import. |
| M3 · First role | US3 and US6 on M1. Posting review, matching, saved applications and snapshots. | Review 20 postings, zero unsupported direct matches, search 1,000 entries under two seconds, reopen a superseded resume and handle duplicate attempts. |
| M4 · Second application | US4 on M3. Saved answers, assembly, optional qualified generation and approval. | Meet top-three retrieval target on 40 questions, demonstrate correction invalidation and employer isolation. Re-run model gates with integrated retrieval. |
| M5 · Browser workflow | US5 on M4. Pairing, generic detector, adapters where justified, preview, fill and undo. | Pass per-portal gates, revocation, rerender, worker restart, replay and navigation tests. Publish only verified scope. If no portal passes, US5 remains open. |
| M6 · Release | Full journey, packaging, accessibility, recovery and pilot. | Five engineers complete paired tasks with varied order. Report setup, repeated typing, errors, recall and median time against the 30% improvement target. Verify offline base workflow on 8 GB. Document any unmet goal before release review. |

### Automation plan

- On pull requests run Python lint, strict types and pytest, TypeScript lint, type checks and component tests, migration and OpenAPI drift checks, then a clean build. Use shared synthetic fixtures for field policy and evidence invalidation. Keep commands runnable locally without a hosted CI account.
- Run Playwright in a persistent Chromium context with the built extension and controlled forms. Exercise the whole second application, interrupted requests, unauthorized origins, restrictive permissions and keyboard navigation. Verify release candidates manually in Chrome. Keep live portal checks manual and dated.
- On scheduled or manually triggered runs execute the larger parsing and retrieval suites. Run optional model benchmarks on declared hardware with pinned weights and publish redacted results. Keep personal data out of CI artifacts, traces and screenshots.
- On a reviewed release tag build pinned OCI image, extension ZIP, source archive, checksums, dependency inventory and license notices. Scan dependencies and images, verify backup restore and offline startup, then require release approval before publication. No automatic deployment to user machines.
