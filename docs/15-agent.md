# Applying from the Chrome side panel

Source checkout only. Use the local server and extension from the same checkout. The public preview predates this workflow.

## Try one application

1. Start ApplyPilot as described in the README. Unlock the workspace and import a text PDF or DOCX with Docker Desktop running. Review each record against the source, combine adjacent fragments when appropriate and approve only accurate evidence. Check dates, promotions and current employers. Conflicting current values stay blank in autofill.
2. Load or reload the extension folder in Chrome using [the unpacked installation steps](08-extension.md). Under Browser extension choose **Application queue**, create a code, enter it in the side panel and approve the extension ID in the workspace. Leave the panel open. It checks for approval for one minute. Use **Check approval now** if needed. Choose a single job instead if you want narrower access.
3. In **Discover jobs** paste a hosted posting link and choose **Read posting**. Alternatively paste a board or posting link, enter keywords such as “Engineer Delhi” and choose **Watch board hourly**. All words must occur in the title and location together. Click a result, check the company (sometimes a board identifier), description and role, then choose **Queue and analyze**. Inspect Job fit and evidence. Select a saved job to switch or resume.
4. Choose **Open application form** and click the extension icon on the destination tab to grant access. Finish login or verification yourself. Scan, inspect the suggestions and share only selected values. Resolve missing details on the website. Use the screening editor for supported questions. Advance steps yourself and rescan. If the URL changes to an unsupported route, finish manually.
5. Under **Attach resume** choose a PDF or DOCX up to 10 MiB and explicitly share it. The website may upload it immediately. Check the website for upload errors. File input readback only confirms local selection. Use the site's picker if the input is ambiguous, already populated or unsupported.
6. Review field states and check the actual answers and attachment on the site. Resolve errors and review again after changes. Approve review and **submit personally on the website**. ApplyPilot never clicks Submit. Do not resubmit an uncertain attempt.
7. Check the receipt for this job. Record it manually or opt into a two-minute check before approval. Automatic tracking requires the same page, a witnessed submit event on the reviewed form, disappearance of the form and a recognized confirmation heading. Keep the panel and tab open. This is a browser observation, not employer-side verification. Redirects, custom submit buttons, closed tabs and ambiguous outcomes may need manual reconciliation. Only reopen after verifying nothing was sent.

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

- Discovery uses the Greenhouse boards API and Lever postings API without browser credentials. One watch per Chrome profile. Chrome alarms can be delayed by sleep. The badge shows matching results, including previously seen jobs. Up to 50 are listed. The filter, board and public results persist locally across disconnects. **Forget board** clears them. Browser requests disclose the requested board or posting and network address to that provider.
- The extension can read public jobs without pairing. The local workspace is required for matching, autofill, screening and tracking. Queue access covers saved jobs and progress. Locking or restarting requires pairing again. Queue state reuses application history in SQLite. No new database or background server is required.
- Supported routes are hosted Greenhouse job IDs and standard jobs.lever.co posting IDs. Custom domains, embedded frames, account creation, login, verification and custom widgets can require manual work. LinkedIn, Naukri and Workday applications are manual. Query parameters are removed, so retain the original link yourself for query-based sites.
- Keep the server on loopback. Public board adapters run in Chrome, and the worker handles workspace requests through the same backend used by the dashboard. A future hosted deployment would need authenticated HTTPS, account isolation, consent for remote storage and a reviewed extension distribution. No cloud endpoint or store release is enabled.

## Validation scope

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
