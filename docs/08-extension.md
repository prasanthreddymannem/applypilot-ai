# ApplyPilot browser extension · 0.1.0

This matrix describes the published preview. For the source checkout see [queue pairing, permissions and current validation](15-agent.md).

Chrome Manifest V3. The unpacked extension works with a local, single-process ApplyPilot workspace. Standard HTML controls are the unit of support. A page can mix supported controls with custom or inaccessible controls.

## Install and connect

1. From the repository root, run `npm.cmd run build` after changing the workspace frontend. Start `.venv\Scripts\python run.py`. Open [ApplyPilot](http://127.0.0.1:8765), unlock it and save an application. The extension folder is ready to load without a build.
2. In Chrome open `chrome://extensions`, turn on Developer mode, choose **Load unpacked**, and select the repository's **extension** folder containing manifest.json. Pin ApplyPilot AI. After updates use Reload on the extension card, then pair again.
3. In ApplyPilot choose **Browser extension**, pick the saved application and select **Create pairing code**. Open the extension using its toolbar icon. Enter the code and choose **Request pairing**.
4. Verify the pending extension ID against the ID on the Chrome extension card. Confirm the employer and role. Choose **Approve extension** in ApplyPilot and **Finish connecting** in the panel. Complete this exchange within two minutes.
5. On the employer's actual application tab click the extension icon to grant temporary access. If the panel was already open on another tab, reopen it from this tab. Choose **Scan current form**. Check both the origin and the paired job. A paired job does not prove that a website belongs to the employer.
6. Review each suggested value and check only fields you want to share. For repeated work fieldsets select an experience first. Changing a role rebuilds the preview and clears the checks. Use **Prepare answer** for recognized questions. Review prior wording, context and verified excerpts, edit the answer, confirm it, approve and rescan. Select the approved response before filling.
7. Select **Fill selected**. Inspect readback results and the form itself. Use **Undo unchanged fills** while on the same document. Scan again when new fields appear. Complete unsupported fields manually, attach documents and submit yourself. Confirm the submission separately under Track.
8. Choose **Disconnect** or **Revoke** in the workspace to end access. Pair again for a different job. A stale local pairing after a restart can be cleared with Disconnect.

## Prepare the bank

Only current Verified records with Private turned off are eligible. Imported contacts start private. Edit the chosen record, clear Private and verify the new revision. Put the actual value in **Contact value** and the descriptor in **Contact type**. Split name fields need individually verified first and last names. The extension never guesses name boundaries.

| Bank data | Recognized uses |
| --- | --- |
| First name, Last name, Full name, Email, Phone | Corresponding native inputs, including common autocomplete tokens |
| Country, City, State, Postal code, Current location | Corresponding text or uniquely matching native option |
| LinkedIn, GitHub, Website, Portfolio | Labeled profile fields. Explicit LinkedIn and GitHub URLs can also come from Link records. |
| Work mode | Matching text or exact option, for example Remote in a native radio group with a legend |
| Experience with end set to Present | Current employer and title, plus start date inside a Current employment fieldset |
| Verified Experience chosen per numbered work section | Employer, job title, start, end or responsibilities inside recognized work fieldsets |
| Approved response for the paired application | Matching question wording after case and surrounding marker normalization. Similar questions require fresh review. |

Multiple different values for a field, duplicate ungrouped fields, absent sources or ambiguous option labels require manual review. A formatted date must fit the native control. Unchecked fields remain unfilled. Existing nonempty values are skipped, including preselected defaults. To replace an existing answer, manually clear it and rescan. Unsupported examples include custom comboboxes, shadow roots, embedded frames, file uploads, checkboxes, password fields and CAPTCHA. Sensitive labels are screened by English rules. Review every checked field because rules cannot recognize every wording.

## Trust and limitations

- The worker uses activeTab, scripting, sidePanel, session storage and a loopback host permission. It calls fixed endpoints at 127.0.0.1 port 8765, omits cookies and rejects redirects. The extension has no persistent permission for employer domains.
- The owner grants one job per pairing. Codes and handles are single-use. Bearer credentials stay in trusted extension session storage. The server stores digests in memory. Grants expire after 30 minutes of inactivity, workspace session expiry, explicit revocation, locking the issuing session or restarting the server. A previously displayed preview may remain on screen after revocation. Subsequent fills require fresh server authorization.
- Scanning sends descriptors, labels, option text and destination origin to the local server. Existing typed answers stay in the page. Prior reusable answers and verified evidence can be displayed for a selected question. Approval appends a job-specific answer revision and can supersede an existing approval for that question. Use the main Questions tab for extended editing or enabling future reuse.
- A preview expires after two minutes or a bank/application change. Fill authorization is consumed once and bound to the scanned origin and nonce. The worker checks the active tab and targets the scanned document. The detector rechecks control identity, field meaning, visibility, limits and emptiness. It reads values back after 300 ms. Later page scripts can change results. Undo is limited to still-matching writes in the same document. A site may observe an inserted value immediately and may perform its own actions in response to change events.
- No automatic submission, account creation, navigation or portal status updates. The extension does not bypass login or bot protection. It needs no paid API.

## Verification · 19 December 2026

### Public forms, read-only

The standalone detector ran in Chrome 159.0.8154.113 on public pages without login, user data, approval, typing, clicking submit or attaching a resume. Counts are observed recognized controls, not recall or write success. Listings can close or change.

| Site | Observed | Support claim |
| --- | --- | --- |
| Greenhouse | [Konovo](https://job-boards.greenhouse.io/konovo/jobs/5153247008) 7, [Truecaller](https://job-boards.greenhouse.io/truecaller/jobs/8497725) 6, [D3](https://job-boards.greenhouse.io/d3/jobs/4915295008) 6. First and last names, email, phone, LinkedIn across all three. Two questions on Konovo. | Detection on sampled pages only |
| Lever | [Entrata](https://jobs.lever.co/entrata/661bbcc5-3514-4ba3-b616-8838da6c53ec/apply) 7, [Musixmatch](https://jobs.lever.co/musixmatch/53ddd7af-a0f3-4499-9a97-31cddee0cfde/apply) 7, [Megaport](https://jobs.lever.co/megaport/49b7579a-729e-44a9-b6c2-e8b95847708d/apply) 5. Full name, email, phone, current company and LinkedIn across all three. | Detection on sampled pages only |
| Workday | [Public posting](https://visa.wd5.myworkdayjobs.com/Visa/job/Software-Engineer_REF089009W) returned HTTP 429. Stopped at that response. | Unverified |
| Naukri | Automated access blocked by robots policy. No application page examined. | Unverified |

No portal has passed a portal-wide write certification. The generic engine is available for manually reviewed native fields. This build has no site-specific adapters. The additional per-portal fixture and permitted sandbox gates in [the design](02-design.md) remain open.

### Controlled tests

- Chromium 158.0.8127.18 loaded an unpacked test copy pointing at a temporary bank on port 18767. The test drove the real panel HTML in an extension tab and used the installed worker against a controlled loopback form. Toolbar activation and the physical Chrome side panel on an employer domain were not exercised.
- The integrated test confirmed one-time pairing and owner authorization, six initial writes (email, country select, work-mode radio, employer, title, month), preservation of a name typed after preview, undo of five still-unchanged fields, preservation of a manual edit, a screening textarea, an explicitly selected repeated employer, an untouched second work entry and revocation. No submit event fired.
- Direct engine checks passed ten first-name layouts with 10/10 readbacks. They also checked existing, hidden, disabled, password, salary, reference and file controls. Separate cases covered a replaced element, sensitive relabeling and a delayed site reset. These fixtures measure a narrow set of HTML behaviors.
- 71 backend tests passed, including wrong-origin requests, one-use tokens, replayed fills, changed evidence, expired previews, private data exclusion and workspace lock. The existing Chrome workspace regression passed.

Run from the repository root after the frontend build with Python dependencies and Playwright installed. Use `npx.cmd playwright install chromium` if Chromium is missing. For an existing compatible binary set `PILOT_CHROMIUM` to its full executable path. The extension test uses a temporary profile and workspace.

~~~powershell
.venv\Scripts\python -m pytest -q
node tests/browser.mjs
node tests/extension.mjs
~~~

The separate public dry scan in tests/portal-scan.mjs is manual only. Review URLs and access permissions before any future run. Keep all writes confined to controlled forms.

### Saved job batches in the source checkout

With the application queue paired, choose up to three public search results and preview them in Chrome, or ask to prepare saved jobs. Only Saved entries without an earlier attempt (drafts and chat reminders are allowed) with unique Greenhouse or Lever posting URLs and matching live titles qualify. The panel rechecks up to six listings. Check the employer URLs, remove any jobs you want to skip, select a resume if needed and approve preparation. Sites may save fields immediately. A separate checkbox permits exact, unique work-example questions to use approved, reusable, source-backed answers from other jobs. The checkbox resets between batches. Similar wording requires review in chat. Review and submit each application personally. After an interruption, check existing tabs and receipts before retrying. An unresolved or changed form needs manual review.

## Supervised preparation

Queue pairing can optionally authorize one imported original by name. This grants the paired extension access to the entire file until revoked or expired. Removing the file blocks new downloads. Copies already transferred cannot be recalled. Leave access off to select a file yourself.

On a permitted company page, select the saved job and use Review this permitted company form. Approval lasts up to ten minutes for that job, tab, document and URL on the posting origin. Check the suggested fields before filling. Handle navigation, submission and confirmation yourself. Reauthorize after changing pages. This is guided assistance, with no blanket compatibility claim for company websites. LinkedIn and Naukri remain link-only.

## Explicit submission

After review, supported Greenhouse and Lever URLs with one recognized native same-origin POST submit button can offer a separate submission action. Approve only after checking the actual page. Chrome checks the reviewed document again and attempts submission once. Keep the panel open for up to two minutes to track a same-document submit event followed by a new receipt. Redirects, interrupted attempts and unclear outcomes require manual verification. Check the portal before retrying. A pending attempt is never retried automatically. This path has been checked on a controlled Greenhouse-style form only.
