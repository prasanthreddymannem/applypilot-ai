# Applying from the Chrome side panel

[SPEC](SPEC.md) governs future stages. The dashboard can now retain original files, but the extension still needs you to choose a file. The Gemini setup test is independent of the earlier experimental planning benchmark. Use only local planning endpoints.

Source checkout only. Use the local server and extension from the same checkout. The public preview predates this workflow.

## My Agent

1. Start the source checkout. In My Agent, try `My notice period is 30 days`, confirm, then ask `What is my notice period?`. Chat can also save city, country, expected salary and work mode. Use Profile for corrections. Confirmed details and saved jobs persist locally. Up to 40 recent dashboard messages persist locally in the unencrypted database. Clear chat removes this history independently of confirmed details and jobs. Keep secrets out of messages.
2. Reload the unpacked extension after updating. Pair with queue access in the same login and open the side panel to start. Use the profile option for autofill. Wait for **Chrome connected**.
3. With no watched boards, search uses the public [Greenhouse](https://developers.greenhouse.io/job-board.html) and [Lever](https://github.com/lever/postings-api) feeds for Stripe, Databricks, Grafana Labs and Veeva. After a search, choose **Monitor this role and location hourly** for title and location alerts. To use another permitted careers page, click the extension icon on it and choose **Search sources linked on this careers page**. This reads up to five linked employer feeds. You can also paste an individual hosted posting into chat. **Read current job page where permitted** tries a single structured posting or visible job description. Restricted sites still require manual entry.
4. Try `Java jobs in Hyderabad, minimum 6 LPA` and press Start. Recognized LPA ranges entirely below the minimum are excluded. Overlapping ranges and unknown pay stay eligible.
5. Try `pause`, `resume`, `next match`, `save job` and `open form` as the search progresses. Use the panel to grant page access and review fields. Check Jobs before repeating interrupted actions. Stop clears the current search and keeps saved jobs.

The dashboard polls the local server for progress. A queue-authorized panel polls for fixed commands scoped to its login, panel and task revision. Pending commands expire in six seconds and disappear on server restart. Chrome keeps the task checkpoint. A panel reload can take a few seconds to appear. No chat command submits or fills a form. Local phrase matching runs without a provider. Gemini setup tests connectivity. A separate checkbox enables dashboard planning.

The Part B browser checks used isolated profiles and controlled pages. They exercised dashboard search, pause, panel recovery, saving and opening a Greenhouse fixture. Lever was exercised through the panel. These checks establish no live employer compatibility.

Under **Scan current form**, open **Review unfamiliar fields** to map fields locally or request Gemini suggestions. The optional image shows only field rectangles and light or dark fills. Confirm mappings and select values individually. For supported required questions, answer in My Agent and rescan before filling. Unapproved prompts expire with pairing. In Jobs → Questions, draft from verified examples or prepare a cover letter. Gemini can order examples using predefined tags. Candidate statements stay local.

## Prepare a Greenhouse batch

1. Use the current source server and reload the extension. Pair with queue and profile access. Use the same flow for supported Lever forms.
2. Optionally set your Gemini key in Settings and enable planning under My Agent. Try a goal and a follow-up like “same search but in Pune”. Check the interpreted filters. The dashboard uses the configured Flash-Lite model for one function call on eligible instructions. It sends a fixed vocabulary, explicit LPA amounts, opaque symbols for unknown words, filtered previous goal, stage, counts and a verification flag. It does not send the transcript, profile, job posting or form. Masking limits interpretation. Unavailable models fall back to the local parser. A rate limit delays further calls for five minutes.
3. Ask to prepare the shortlist. Check each listed employer in the Chrome panel. Choose a PDF or DOCX once if desired. **Approve and prepare listed jobs** authorizes sharing with every employer listed there. A site can retain information immediately. After work starts you may close the panel. Keep Chrome and the local server running. The worker processes up to three jobs serially. It advances only on recognized numbered steps with a unique non-submit navigation button, at most four steps. Use the panel for new instructions and final review.
4. Check **Needs you** or the cards in chat. **Review open form** selects the matching job and returns to a unique matching tab in the current window. Resolve sign-in, missing answers or verification directly on the site. Check the upload and every answer. Approve review in the panel and submit personally only when ready. Confirm the receipt before tracking success.
5. If interrupted, reopen the panel, reconnect if necessary and approve only remaining jobs. Select the file again. Jobs already attempted are left for inspection. Check Jobs and the actual tabs if communication failed. Stop removes the active shortlist, preserving saved jobs.

The browser saves progress without resume bytes. Reopen the panel to recover interrupted tasks. Scheduled searches do not submit applications. A controlled Chromium test with PILOT_BACKGROUND=1 verified a direct link, two numbered steps, PDF attachment, readback and chat status after closing the panel. Only public feeds were checked live. No live employer form or Gemini call was tested.

## Give the assistant a goal

Pair with either queue option below. Under **Discover jobs**, watch at least one public employer board. The assistant uses those same sources, with your goal replacing the scheduled keyword filters for this search. It does not change scheduled filters.

1. In **Application assistant**, send “Find relevant backend engineering jobs in Bengaluru and prepare my applications.” Try “Could you shortlist hybrid backend roles around Pune with Java, exclude senior roles?” This is limited English. Check the interpreted filters. Only simple minimum LPA filters are supported for pay. Alternative locations are unsupported.
2. Check **Activity**. The assistant reads up to five watched boards, excludes queued URLs and assesses up to six postings to find up to three candidates. It filters by role, place and supported preferences. It can exclude a minimum experience gap based on dated verified employment, merging overlapping periods. This may exclude a suitable role if your profile is incomplete. Total employment cannot establish years with a particular technology. It prioritizes fewer unresolved checks, then more matches and fewer missing requirements. Review the posting yourself.
3. Review the suggested posting. Type **next** for another, or choose **Queue and analyze** to save it. **Continue** opens the corresponding hosted application. Click the extension icon on that tab for temporary access, then continue. Sign in or finish verification yourself when prompted.
4. Inspect suggestions and choose what to share. **scan** reads the current step again. **Help me answer** opens the first supported unanswered screening question with evidence and any related drafts. Edit and approve through the existing editor. Use the website's Next button. **review** checks the final form and identifies detected missing fields. Check your answers, file and destination yourself. Submit personally. Confirm the outcome as described below.
5. Use **Pause** to stop scheduling further steps. An in-flight read may finish. **Resume** or **Continue** rechecks state. **open** explicitly opens the form again. **retry** rechecks the current step after a failure. **forget** clears the assistant's task while leaving saved jobs and watches intact. A new goal replaces the current task. Keep just one panel open for this workflow.

The panel runs the loop while open. After closure or restart, re-pair if needed and continue. The assistant persists the structured role, place, up to three public URLs, shortlist position, phase, pause flag and last 16 timestamped progress messages (including counts) in Chrome local storage. They survive disconnect. Clear them before sharing a browser profile. It does not save page contents, answers, files, credentials or raw chat in that task. The queue remains authoritative for application status. The assistant never resends an interrupted write. Reconcile uncertain outcomes on the site before proceeding.

### Engineering choices

The planner in `extension/agent.js` turns user input into a limited set of actions. It reads public posting metadata, calls an authenticated read-only assessment endpoint and uses the existing queue, form detector, profile, screening and confirmation tools. Posting text is data only. The matching service can use the existing local semantic retriever. Deterministic title and location filtering works without a model. Only transient network failures, timeouts and server errors on shortlist reads can trigger one automatic retry. Rate limits, permission checks, assessment failures, writes and submissions receive none.

- [LangGraph JS](https://docs.langchain.com/oss/javascript/langgraph/overview) offers durable graphs and human intervention. [XState](https://stately.ai/docs/persistence) supports persisted actor snapshots. Both are plausible if parallel tasks or long-running services become necessary. This sequential extension loop uses plain JavaScript and Chrome storage, adding no framework runtime, new browser permission or model service. This comparison is architectural. Neither framework was benchmarked on the laptop.
- The [existing CPU evaluation](07-m4.md) on 8 GB Windows ARM64 measured Qwen3 0.6B, 1.7B and 4B at 971, 1,376 and 2,698 MiB peak. They correctly withheld answers on 0, 4 and 4 of six insufficient-evidence prompts. Those are answer tests, not planner accuracy. No model controls browser actions. [MiniLM](03-m0.md) remains a retrieval aid. A later local or remote planner could propose structured actions behind the same consent and verification checks. No hosted planner or background cloud execution is enabled.
- The detector combines native form semantics, visible labels, ARIA name references and narrowly scoped groups. It can borrow a recognized ARIA group name for one otherwise unlabelled control. Descriptions can veto sensitive suggestions. It uses [temporary active-tab access](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab). A full accessibility tree via [Chrome debugger](https://developer.chrome.com/docs/extensions/reference/api/debugger) would broaden access. Screenshot-based interpretation adds private pixels and uncertain coordinate mapping. Neither is implemented. Unsupported widgets stay manual.

## Try one application

1. Start ApplyPilot as described in the README. Unlock the workspace and import a text PDF or DOCX with Docker Desktop running. Review each record against the source, combine adjacent fragments when appropriate and approve only accurate evidence. Check dates, promotions and current employers. Conflicting current values stay blank in autofill.
2. Load or reload the extension folder in Chrome using [the unpacked installation steps](08-extension.md). Under Browser extension choose **Application queue**, create a code, enter it in the side panel and approve the extension ID in the workspace. Leave the panel open. It checks for approval for one minute. Use **Check approval now** if needed. Choose a single job instead if you want narrower access.
3. In **Discover jobs** paste a hosted posting link and choose **Read posting**. Alternatively paste a board or posting link, enter keywords such as “Engineer Delhi” and choose **Watch board hourly**. All words must occur in the title and location together. Click a result, check the company (sometimes a board identifier), description and role, then choose **Queue and analyze**. Inspect Job fit and evidence. Select a saved job to switch or resume.
4. Choose **Open application form** and click the extension icon on the destination tab to grant access. Finish login or verification yourself. Scan, inspect the suggestions and share only selected values. Resolve missing details on the website. Use the screening editor for supported questions. Advance steps yourself and rescan. If the URL changes to an unsupported route, finish manually.
5. Under **Attach resume** choose a PDF or DOCX up to 10 MiB and explicitly share it. The website may upload it immediately. Check the website for upload errors. File input readback only confirms local selection. Use the site's picker if the input is ambiguous, already populated or unsupported.
6. Review field states and check the actual answers and attachment on the site. Resolve errors and review again after changes. Approve review and **submit personally on the website**. ApplyPilot never clicks Submit. Do not resubmit an uncertain attempt.
7. Check the receipt for this job. Record it manually or opt into a two-minute check before approval. Automatic tracking requires the same page, a witnessed submit event on the reviewed form, disappearance of the form and a recognized confirmation heading. Keep the panel and tab open. This is a browser observation, not employer-side verification. Redirects, custom submit buttons, closed tabs and ambiguous outcomes may need manual reconciliation. Only reopen after verifying nothing was sent.

## Complete a reusable profile

Choose **Queue + candidate profile** in the workspace's Browser extension dialog. This is a separate grant. Existing application queue and single-job connections do not acquire profile privileges. Disconnect and pair once with this option to enable the profile.

1. In the side panel expand **Candidate profile**. **Import resume** opens the same local review interface in a separate window. Approve the extracted evidence. Contacts default to private, so turn off Private only on contacts you want available for reuse. Close the window and refresh the profile.
2. Review the roles, education, skills and reusable question titles. Add a missing skill, degree or role directly here. Use the bank for corrections to existing career entries, conflicting records and changes to privacy. Select a contact or preference to enter or change its value. A check mark indicates an existing shared value. Each save records candidate approval in the same evidence history.
3. Scan the form. Use **Add to profile** beside a recognized missing contact or preference, then verify and save. The extension rescans the current page. Review selected fields again after a rescan. Native dropdowns require a unique matching option. Select street address, notice period, relocation, expected salary and work authorization individually. Bulk selection skips these. Check the units, pay period, currency and jurisdiction yourself. Specific sponsorship and legal eligibility declarations stay manual.
4. For screening questions choose **Prepare answer**. Link evidence and opt into reuse to make an approved answer available as a future draft. A differently worded question can retrieve a related draft for review. It does not authorize a new claim.
5. Use the site's Next button and scan the new step. Check the site after interruption. Progress is saved in application history, but a site's unsaved answers and selected files may disappear. Reopen the panel or re-pair after expiry. If there is no active job, the queue prioritizes an outstanding receipt for reconciliation. **Next ready job** selects another saved or preparing hosted job. It never submits or starts an upload.

The extension keeps no second profile database. Verified shared contacts use the existing Contact record type and are excluded from screening evidence search. Profile updates are version checked and invalidate old previews. Profile grants allow the paired extension to add verified evidence, so approve only an extension you trust. Exports include these records and their history. There is no automatic cloud sync.

## Daily search from LinkedIn and Naukri

Use the portal's own search or alerts in your usual browser profile. In **Discover jobs**, paste alert text you have permission to use and choose **Review pasted job**. Put a single HTTPS posting link on its own line, or add it during review. Example input follows.

~~~text
Backend Engineer at Example Labs
https://example.org/jobs/backend
Required: Python and SQL
Location: Delhi
~~~

The panel also recognizes labelled Company and Role lines and some two-line employer/title pairs. Confirm the suggestions. Ambiguous inputs need correction. Standalone links are removed from the description. A LinkedIn search URL with a numeric currentJobId becomes a direct job link. Use a specific job link when the search page has no ID. Avoid pasting account data or personal tracking links.

Choose **Queue and analyze**. Use **Open job** to return in your normal Chrome profile. Complete native applications directly and update Track in the dashboard. If Apply opens a supported external posting, invoke the extension there and choose **Use open Greenhouse or Lever tab** to read that posting from its public API. Capture the external posting first when possible. A separate portal listing and employer posting can produce two queue records for one opportunity.

## Boundaries

- Discovery uses the Greenhouse boards API and Lever postings API without browser credentials. Watch up to five boards per Chrome profile. Watch the same board again to change its filter. Chrome alarms can be delayed by sleep. The badge shows matching results, including previously seen jobs, or a warning if a board fails. Up to 50 per board are listed. Filters, boards and public results persist locally across disconnects. **Forget all boards** clears them. Browser requests disclose the requested board or posting and network address to that provider.
- The extension can read public jobs without pairing. The local workspace is required for matching, autofill, screening and tracking. Queue access covers saved jobs and progress. Locking or restarting requires pairing again. Queue state reuses application history in SQLite. No new database or background server is required.
- Supported routes are hosted Greenhouse job IDs and standard jobs.lever.co posting IDs. Custom domains, embedded frames, account creation, login, verification and custom widgets can require manual work. LinkedIn, Naukri and Workday applications are manual. Query parameters are removed, so retain the original link yourself for query-based sites.
- Keep the server on loopback. Public board adapters run in Chrome, and the worker handles workspace requests through the same backend used by the dashboard. A future hosted deployment would need authenticated HTTPS, account isolation, consent for remote storage and a reviewed extension distribution. No cloud endpoint or store release is enabled.

## Validation scope

### Goal loop

- Read-only public check in Chrome 159. The example Bengaluru goal matched one of 38 listings on Truecaller's Greenhouse board and none of 35 on Entrata's Lever feed. [Senior Software Engineer, Backend](https://job-boards.greenhouse.io/truecaller/jobs/8497725#app) opened with HTTP 200. The detector recognized first name, last name, email, phone, LinkedIn and website. Inspection identified the resume input. No user evidence, uploads, form writes or submissions were used on live sites. Availability changes.
- In Chromium 158, the controlled Greenhouse test used the full example goal with Bangalore as the listing location, paused the task, reloaded the panel and resumed. The Lever test omitted the location, then supplied Delhi. Both used the real local backend, simulated public APIs and test-only hosted pages. Both opened the selected application, stopped on a password field, scanned again, verified selected values, retrieved a previously approved answer through **Help me answer**, checked an attachment and requested review. Each tracker update followed a simulated submission and receipt. The test checked the task record for synthetic private strings. The fixture uses test-only site access, so this does not test production toolbar approval.
- Run `node tests/agent.mjs` for command parsing, aliases, duplicate exclusion, shortlist ranking, transient failures, rate limits and pause. The extension suite also checks one labelled ARIA group, a conflicting multi-input group and a sensitive description. These checks cannot establish general comprehension of unfamiliar layouts.

### Repeat-entry measurement

Two controlled applications used a generated PDF (Python, past employment and a degree), a seeded current employer, verified contacts and five candidate-entered preferences or address details. The candidate added SQL in the panel and supplied a missing city on the first form. Each form used different labels for several fields. The automation read values back from each control and compared them with the expected candidate data.

| Measured controls per application | First | Second |
| --- | --- | --- |
| Address, notice, salary, work authorization, employer, school, degree and skills | 96 text characters filled | 96 text characters filled |
| Relocation dropdown | Yes | Yes |
| Later step with city and country | Entered Delhi in the profile once, filled both controls | Reused Delhi and India |

The second application required no retyping for these 11 controls. The equivalent manual values total 101 text characters and two dropdown choices. This is a count of populated values, not a measured reduction in clicks or time. The test still selected five details individually, reviewed the values, chose a file, handled a separate role-specific question, advanced steps and confirmed submission. Setup, resume review, name, email and screening drafts are excluded from the count. No live employer data was used.

The browser test also opened the import window from the panel. The PDF itself was uploaded through the existing workspace importer. Separate backend checks cover profile permission, edits on the same record ID, invalid dates, conflicting entries, private data, stale updates and logout. A simulated failure of one of two watched boards left results from the successful board available. Five simultaneous live feeds and full browser restart recovery were not tested.

For screening reuse, the test approved an evidence-linked incident response on a separate job. Both controlled applications retrieved that response for the same question, used it as a draft, approved it again and verified the text in the form. This test does not establish accuracy for arbitrary paraphrases.

### Daily workflow checks · 20 December 2026

| Surface | Observed | Remaining limits |
| --- | --- | --- |
| [Greenhouse · Truecaller](https://job-boards.greenhouse.io/truecaller/jobs/8280698#app) | 38 public listings. Read the description and opened the application URL in Chrome 159. HTTP 200. Detected first and last name, email, phone, LinkedIn and website. Review recognized a resume control after fixing text-type email and the visually hidden file input beside an Attach button. | Read-only. No live file selection, field writes or submission. |
| [Lever · Entrata](https://jobs.lever.co/entrata/becf7d8b-b26c-4532-8ff1-47d386270d4c/apply) | 35 public listings. Description and application URL loaded. HTTP 200. Recognized full name, email, phone, current employer, LinkedIn, GitHub, portfolio and a resume control. | Same read-only boundary. |
| LinkedIn | [LinkedIn's extension policy](https://www.linkedin.com/help/linkedin/answer/a1341387/prohibited-software-and-extensions) prohibits scraping and automation. Tested a synthetic pasted alert through queue capture, including conversion of the search link. | No signed-in testing, monitoring, Easy Apply interaction or autofill. |
| Naukri | Automated research access was blocked by robots policy. Tested parsing a synthetic labelled posting and removing the query from a direct listing URL. | Permission for automation unverified. No logged-in inspection, monitoring or autofill. |

The live checks used the public feed functions and form detectors in clean Chrome, separate from the paired extension tests. The controlled Chromium 158 test verified a 60-minute alarm configuration, accelerated its next trigger, simulated HTTP 429 and retried successfully. Reloading the side panel restored paused queue entries without pairing again. Backend tests cover restart recovery with fresh authorization. No full hour, laptop sleep or browser restart was timed.

Four synthetic employer-first layouts (two-page PDF and Word table, inline and separate dates) each produced one TCS role and one degree, retaining both responsibilities. Before correction, a line-level reproduction returned three employment and two academic suggestions. In the separate 20-file regression set, 20/20 employment and 20/20 education entries matched. Two of 58 contact fields were missed. The personal resume was not used.

The grouping fixtures exercise duplicate headers, promotions, education and dates within responsibilities. They cannot establish accuracy on an unseen personal resume. The browser regression imports a generated PDF when TEST_IMPORT=1. A temporary extension copy uses reserved test domains with test-only access to simulate both portals. It checks job discovery, matching, pause and resume, verification interruption, selected fields, required answers, file selection, changed answers, review and both tracking paths. Real portal checks were read-only. No employer received a test application. Scheduled wake-up after an hour, real upload processing, live receipts and human time savings remain unverified.

## Prepare a selected application

Use matching server and extension versions. Unlock your workspace and connect with queue and profile access. Import your resume, check the source, correct mistakes and enable autofill only for contacts you intend to share. Approve the reviewed entries together or individually. Look up a supported posting or paste its alert, optionally choose a resume, then select **Save and prepare this application**. For a saved job use the preparation button in the queue. Chrome can retain site permission for that host until revoked. The action applies to one job. Use manual preview for finer control.

The panel opens the hosted form, checks the selected job and active tab, scans and fills supported routine values in up to three passes, then reviews missing fields. Keep the panel open and the form active. Check the attachment on site. A site can receive your data immediately. Stop prevents later stages and cannot undo a transfer. Use **Add to profile** on a missing routine field to save and fill a single match within two minutes. Other edits require another scan. Handle login, challenges, custom controls, sensitive answers, Next and submission yourself. No background browsing of LinkedIn or Naukri.

SQLite keeps approved records in the workspace across restarts. Keep the data directory safe and back it up. Signing out ends access. Reconnect to reuse the same profile. Choose the actual resume file for each employer.

## Planning experiment

Synthetic next-tool selection on Windows ARM64 with 8 GB RAM. llama.cpp CPU, three threads, 2048 context, seed 42, temperature zero, thinking off, JSON output capped at 32 tokens. Median excludes startup. Peak is the server process working set. Each case asks for one of eight tools. This does not measure browser success.

| Model | Valid /20 | Correct /20 | Median ms | Peak MiB | Load s |
|---|---:|---:|---:|---:|---:|
| Qwen3 0.6B Q4_0 |12|3|172|948|21.05|
| Qwen3 1.7B Q4_K_M |20|15|297|2269|20.89|
| SmolLM2 1.7B Instruct Q4_K_M |4|1|328|2433|20.88|
| Qwen3 4B Q4_K_M |20|13|688|2710|31.61|

Run benchmarks/planning.py with --rules or the configured local model aliases and repeat with --extra. The rules saw the original examples during development (20/20). On 12 additional phrases they got 10 right, asking for help on two review and history requests. Qwen3 1.7B got 9/12 (12 valid, 297 ms median, 1861 MiB peak). The larger Qwen chose review even during login. Keep models advisory.

The registry validates tool arguments. The normal workflow uses rules and DOM labels, roles and accessibility attributes. No screenshots are sent. MiniLM can retrieve evidence by meaning. To try a separate suggestion provider set PILOT_PLANNER_URL to a compatible loopback HTTP or HTTPS endpoint ending in /v1/chat/completions and optionally PILOT_PLANNER_MODEL. No API key handling. Only request a suggestion if comfortable sending the typed instruction and stage to that provider. Keep personal details out. A suggestion cannot execute an action. A controlled local HTTP test covered response validation. External services remain unverified.

### Controlled application results

Two synthetic forms in Chromium 158 used pre-granted test hosts. A generated PDF supplied an explicitly enabled phone number. Other personal details were synthetic profile entries. The Greenhouse-style form retained five routine values including a city that appeared after email entry. The candidate provided the missing postal code once. The Lever-style form retained six including that code. Both showed the selected PDF in the file input, preserved the existing surname, left pay and authorization empty and blocked review approval on an unanswered required question. Neither submitted. These counts measure field entry only, not time or employer acceptance.

A test exposed a transient frame error after Chrome indicated tab completion. Preparation now retries observations up to twice and explains how to reopen a saved job on failure. A separate test replaced a control after preview. The changed control was skipped and the extension refreshed suggestions without replaying the write. Tests do not establish live employer behavior, real permission dialogs, server upload acceptance or general portal coverage.
