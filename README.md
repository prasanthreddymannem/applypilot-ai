# ApplyPilot AI

### Private cloud deployment with Gmail codes

For one owner per database. Build from source with Python 3.12 and Node 22 using `python -m pip install -r requirements.txt && npm ci --include=dev && npm run build`. Start with **`python cloud.py`**. Use a single instance and worker behind HTTPS, preserve the external Host header and mount persistent storage. Back up the existing data folder before changing the deployment. No database migration is needed for login.

| Server setting | Value |
| --- | --- |
| `APPLYPILOT_PUBLIC_URL` | Public HTTPS origin, e.g. `https://jobs.example.org`, without a path |
| `APPLYPILOT_OWNER_EMAIL` | The only mailbox allowed to sign in |
| `APPLYPILOT_GMAIL_APP_PASSWORD` | Sender's [Google app password](https://myaccount.google.com/apppasswords), stored as a secret. Requires 2-Step Verification |
| `APPLYPILOT_GMAIL_USER` | Optional distinct Gmail sender. Defaults to the owner |
| `APPLYPILOT_DATA_DIR` | Absolute persistent folder containing bank.sqlite3. Defaults to data under the project |
| `PORT` | Normally set by the host. Defaults to 8000 |

The host must allow Gmail SMTP over TLS on port 465. Keep the Gmail secret and data folder out of Git. The configured owner controls **all** information in this database. Changing that setting transfers access. Email codes last five minutes, work only in the requesting browser and expire after five wrong attempts. A restart clears pending codes. The cloud server holds private data in unencrypted SQLite. Protect the volume and backups. The Chrome extension still connects to the local backend. The local launcher keeps password login.

**Source checkout** · Unlock ApplyPilot and start in **My Agent**. Import your resume, review the results and choose **Complete profile** to answer common questions together. Contact sharing is opt-in. You can keep or remove original files under **Resumes**. For browser search, [connect the Chrome panel and watch a public employer board](docs/15-agent.md#my-agent). You still choose the attachment and submit yourself. The published preview predates this workflow.

**Gemini is optional.** The standard launcher attempts to install the [Google Gen AI SDK](https://github.com/googleapis/python-genai) (Apache 2.0) and [keyring](https://github.com/jaraco/keyring) (MIT). Both are installed locally and excluded from starter archives. Under **Profile setup → Gemini**, review the [provider terms](https://ai.google.dev/gemini-api/terms) before testing. A fixed diagnostic goes to [Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite). The [Flash setting](https://ai.google.dev/gemini-api/docs/models/gemini-3.6-flash) selects verified examples for drafts if requested. It receives predefined skill and topic tags. Optional form interpretation sends filtered keywords, control attributes and, if selected, a text-free diagram derived locally from the visible tab. In **My Agent**, separately opt in to Gemini planning for filtered job instructions. The counter includes setup, planning, interpretation and drafting attempts. [Read the Greenhouse batch instructions](docs/15-agent.md#prepare-a-greenhouse-batch) before sharing data. Remove the saved key before moving the workspace. The key is tied to your OS account and workspace path.

The local database is unencrypted. JSON exports include private evidence but omit original files, Gemini settings and keys. For a complete data backup, close ApplyPilot and copy the data directory to protected storage. Upgrading from version 4 creates a verified pre-m5 SQLite backup. Chat history and form reminders are stored locally and omitted from JSON exports. For rollback, close the app, preserve the current data directory, and use a copy of the backup named bank.sqlite3 in a fresh data directory with the previous application version.

[![CI](https://github.com/prasanthreddymannem/applypilot-ai/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/prasanthreddymannem/applypilot-ai/actions/workflows/ci.yml)

**Keep the evidence behind your answers. Reuse it on your next application.**

Using the current source checkout? [Prepare a selected application](docs/15-agent.md#prepare-a-selected-application) with your approved profile and an optional resume. This experimental workflow targets hosted Greenhouse and Lever forms. You handle verification, sensitive questions and submission. The original preview download predates this workflow.

**Trying the latest source?** See the [Chrome application queue walkthrough](docs/15-agent.md) for resume grouping, public job discovery, selected attachments and confirmation tracking. These changes are outside the published v0.1.0 preview.

In the paired Chrome panel, try [a goal-directed search](docs/15-agent.md#give-the-assistant-a-goal) such as “Find relevant backend engineering jobs in Bengaluru and prepare my applications.” The assistant searches boards you choose and prepares a shortlist for your review.

Job seekers repeatedly type the same details, look up project outcomes and rewrite answers to slightly different questions. Weeks later, it can be hard to remember which version went to which employer.

ApplyPilot is a local workspace for that entire process. Build a **Career Evidence Bank** from your resume and notes, compare a posting against verified facts, prepare answers, fill selected form fields and keep a record of what you sent.

**Public preview** · Single user · English resumes and postings · No subscription, API key or cloud account

[Get started](#get-started) · [Walkthrough](#walkthrough) · [Chrome extension](#chrome-extension) · [Results](#measured-results) · [Architecture](#architecture) · [Contribute](#contribute)

![ApplyPilot Fit view for a UI Engineer role. WCAG and JavaScript are matched, screen reader testing is related, and the selected requirement links to a resume excerpt.](docs/images/fit.png)

*Screenshots come from the running Windows ARM64 build with fictional applicants, employers and a controlled local form.*

## What changes on the second application?

At Meridian, you answer “How did you improve accessibility?” using a verified project story.

> I removed a keyboard trap in the booking flow and checked tab order using a screen reader.

At Seabrook, the question becomes “How did you improve keyboard accessibility?” If you allowed reuse, ApplyPilot shows the previous answer alongside the project that supports it. Choose **Use as draft**, check that the wording still fits and approve it for the new job. A change to linked evidence makes the old answer ineligible for automatic reuse.

In our [scripted comparison](docs/10-testing.md), reuse removed **90 characters of answer entry** and saved one interaction. Both applications still required review and approval. We haven't measured time saved by real applicants.

![Seabrook screening question showing the previous Meridian answer, Use as draft and the verified Access audit story](docs/images/reuse.png)

## Get started

### Choose an installation

[Release notes](https://github.com/prasanthreddymannem/applypilot-ai/releases/tag/v0.1.0) · [SHA-256 checksums](https://github.com/prasanthreddymannem/applypilot-ai/releases/download/v0.1.0/SHA256SUMS.txt) · [Verification and platform details](docs/12-release.md)

**First launch requires internet access.** Extract the entire ZIP into a new private, writable folder. On Windows, check **Settings → System → About → System type**. Choose x64 for Intel or AMD, ARM64 for an ARM-based PC. Double-click **Start ApplyPilot.cmd** and leave the window open. The Windows launchers fetch a checksum-verified copy of uv, set up Python 3.12 and install dependencies. No administrator installation of Python is required. The earlier preview uses Docker for files. Current source runs the reader locally.

| Package | How to use it |
|---|---|
| [Windows x64](https://github.com/prasanthreddymannem/applypilot-ai/releases/download/v0.1.0/ApplyPilot-Windows-x64.zip) | Intel or AMD Windows. Native x64 hardware was not tested. |
| [Windows ARM64](https://github.com/prasanthreddymannem/applypilot-ai/releases/download/v0.1.0/ApplyPilot-Windows-ARM64.zip) | Tested on Windows ARM64 with 8 GB RAM. |
| [Python Starter](https://github.com/prasanthreddymannem/applypilot-ai/releases/download/v0.1.0/ApplyPilot-Starter.zip) | Install Python 3.12 and extract **ApplyPilot-Starter.zip**. On Windows double-click **Start ApplyPilot.cmd**. On macOS or Linux the intended command is `python3 start.py`. First launch downloads dependencies. The interface and model files are included. |
| Source checkout | Install Git, Python 3.12 and Node.js 24 with npm. Run the commands below with internet access for initial setup. |

~~~sh
git clone https://github.com/prasanthreddymannem/applypilot-ai.git
cd applypilot-ai
python start.py
~~~

Use `python3` if that is your Python 3.12 command. The launcher builds the interface, creates a virtual environment and attempts to install local search dependencies and checksum-verified model files. Use `python start.py --basic` to skip optional search setup. Keyword search works without MiniLM.

### Open your workspace

1. Leave the launcher window open. If the browser doesn't open, visit [ApplyPilot on this computer](http://127.0.0.1:8765) and use the one-time setup code printed in the window.
2. Choose a password and keep it safe. There is no email reset.
3. To stop, save your work, lock the workspace and press **Ctrl+C** in the launcher. Reopen the same folder next time. Your data lives beside the launcher in `data/`.

## Walkthrough

### 1. Review your resume

From current source choose **Import resume** and select a trusted text PDF or DOCX, or paste the text. Check the section counts and unassigned lines, choose whether to use contact details on applications, then click **Approve and save all**. No Docker setup is needed. The standard launcher attempts to install Docling Parse and downloads about 192 MB for GLiNER on first use. See the [import guide](docs/05-m2.md) for limitations and privacy.

Review contact details, skills, education, employment, projects and achievements beside their source text. Correct mistakes, add missed facts and approve only the items you want to keep. **Verified** means you personally checked the information.

![DOCX review showing the original email line, extracted suggestions, editable category and approval controls](docs/images/import.png)

### 2. Maintain the Career Evidence Bank

Add project outcomes and career stories from your own notes. Each item has a source, verification state and revision history. Edits require fresh verification. Private records stay out of matching, screening retrieval and autofill. Imported contacts start private.

![Career Evidence Bank showing verified WCAG and JavaScript skills, a fictional contact and the Access audit project](docs/images/bank.png)

### 3. Compare a job

Open **Applications → Add job**, paste the posting and select **Extract requirements**. Check the company, role, priorities and requirement wording before **Save and compare**. The saved posting and reviewed requirements are frozen for that application.

In **Fit**, select a requirement to see its original wording, explanation and supporting records. A related project can help you decide what to discuss. It does not establish a qualification. Review missing skills, dates, location and eligibility yourself. There is no overall compatibility percentage.

### 4. Prepare answers and track what you sent

Under **Questions**, paste a question and choose **Find evidence**. Review the suggested excerpts and earlier answers. Write or edit your response, check personal attribution and confirm the facts. Enable **Suggest on similar** only for wording you want to reuse. Personal terms need fresh answers.

After you submit the employer's form yourself, use **Track** to record the stage, next action, follow-up date, resume filename and final answers. Check inserted answers against your actual submission. **History** preserves the submitted evidence revisions. Follow-ups are local records and send no messages.

## Chrome extension

The optional unpacked extension pairs with one saved application. Keep ApplyPilot running and unlocked.

1. For contact autofill, edit only the contact records you intend to share, clear **Private** and verify the new revisions.
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the **extension** folder containing manifest.json. Pin ApplyPilot AI.
3. In ApplyPilot choose **Browser extension**, select the job and **Create pairing code**. Enter it in the extension and choose **Request pairing**.
4. Check the extension ID against the Chrome card and confirm the employer and role. Choose **Approve extension**, then **Finish connecting** in the panel within two minutes.
5. On the application tab, click the toolbar icon and choose **Scan current form**. Verify the site address and paired job. Select an experience for repeated work sections. Use **Prepare answer** for recognized questions, approve and rescan.
6. Select individual fields and choose **Fill selected**. Inspect the results. **Undo unchanged fills** is available on the same document. Rescan dynamic fields, complete unsupported controls and submit manually. Disconnect or revoke access when finished.

<img src="docs/images/extension.png" width="350" alt="Extension preview on a controlled local form showing two selected values and one skipped field">

**Compatibility.** Tests covered ten controlled layouts, including standard text fields and supported native options. Read-only scans detected fields on three Greenhouse and three Lever forms. Live writes and submissions were not tested there. Workday returned HTTP 429 and Naukri disallowed automated access. Neither is verified. See the [field and portal matrix](docs/08-extension.md) for details.

## Why evidence-based answers?

MiniLM helps find relevant evidence even when a question uses different words. ApplyPilot can insert an exact excerpt or bring back approved wording for editing. It asks for clarification when evidence is insufficient. Users remain responsible for the final claim.

We tested local generators with six answerable prompts and six that required an explicit unknown response. Qwen3 1.7B and 4B each handled only **four of six** unknown cases correctly. In a separate small-model check, a team saving became a personal claim. That distinction matters in an application. Generators remain experimental and the preview ZIPs exclude them. [Model comparison and rubric](docs/07-m4.md) · [Engineering review](docs/11-review.md)

## Measured results

These are synthetic tests on Windows ARM64. Set A was used to investigate and repair extraction errors. Set B was held back from tuning.

| Measure | Set A before fixes | Set A after fixes | Independent Set B |
|---|---:|---:|---:|
| Resume field precision | 91.0% | 100% | 97.9% (47/48) |
| Resume field recall | 84.9% | 100% | 94.0% (47/50) |
| Intended story ranked first | 35/40 | 35/40 | 19/20 |
| Intended story in top three | 38/40 | 38/40 | 20/20 |

Set A used 12 profiles rendered as both PDF and DOCX. Set B used eight new profiles, four per format. Precision measures how many suggestions were correct. Recall measures how many expected values were recovered. Retrieval scores measure the combined MiniLM and keyword pipeline.

**Where it still fails**

- Only seven of eight held-out work histories matched exactly. A numeric date range and skills under a “Platforms” heading caused misses. Set B didn't measure education or achievements. Scanned images need text supplied separately.
- Four of ten unrelated questions still surfaced weak semantic suggestions on Set A. All ten requested clarification and produced no automatic starter.
- The warm manual control completed slightly faster than reuse in automation. The test fills a whole answer in one action and cannot measure human writing time.
- The release journey passed in stages, including restart and recovery. The subsequent review recorded 83 passing Python tests, a production build, Chrome import, extension and portable smoke checks. These results cover the tested configuration only.

[Evaluation method and reproduction steps](docs/10-testing.md) · [Engineering findings and release risks](docs/11-review.md)

## Architecture

The web app and extension share one local backend. After setup, the core workflow runs offline on CPU. Visiting an employer's site still requires a connection.

~~~mermaid
flowchart LR
    UI["Browser workspace<br/>React + TypeScript"] --> API["FastAPI on loopback<br/>127.0.0.1:8765"]
    API <--> DB[("SQLite<br/>Evidence, revisions, jobs")]
    API --> Search["Keyword rules + optional<br/>MiniLM via ONNX Runtime"]
    API --> Parser["Local reader<br/>Docling Parse, pypdf, python-docx"]
    Parser -->|Text and source locations| API
    Ext["Chrome MV3 side panel"] <-->|Paired job| API
    Ext -->|Selected fields only| Form["Active application form"]
~~~

The second diagram follows a fact across applications. A historical snapshot records what was used at submission time.

~~~mermaid
flowchart TD
    Source["Resume excerpt or manual note"] --> Review["Review and verify"]
    Review --> Bank["Current evidence revision"]
    Bank -->|Verified and shareable| Match["Job fit and question retrieval"]
    Match --> Draft["Editable response with sources"]
    Draft --> Approval["Approve for this job"]
    Approval -->|Reuse enabled and sources current| Next["Draft for another job"]
    Next --> Draft
    Approval -->|Confirm what was sent| History["Submission snapshot"]
    Bank -->|Edited| Review
~~~

| Layer | Technology and responsibility |
|---|---|
| Workspace | React, TypeScript and Vite for resume review, job comparison and tracking |
| Local service | Python, FastAPI, Pydantic and Uvicorn for validation, sessions and workflow rules |
| Persistence | SQLite, SQLAlchemy and Alembic for local storage and migrations |
| Retrieval | Keyword matching, NumPy, Hugging Face Tokenizers and quantized all-MiniLM-L6-v2 via ONNX Runtime |
| Browser integration | Chrome Manifest V3, activeTab, scripting, session storage and side panel |

[Product requirements](docs/01-understand.md) · [Design decisions](docs/02-design.md) · [Desktop packaging](docs/09-desktop.md)

## Privacy and recovery

- Use a private, writable folder on an encrypted device. Keep the service on loopback. ApplyPilot is designed for one owner. The workspace password controls app access. SQLite files and JSON exports rely on device protection.
- **Backup and restore → Export backup** includes private text, revisions and job history. Protect the exported JSON. Before upgrading or moving, export and verify a restore in an empty workspace. Keep the original until you confirm your records.
- Making a record private or deleting it does not erase old submission snapshots, copied answers, migration backups or exports. Review those separately. Complete erasure across all copies has not been verified.
- A website can read a value as soon as it is filled. Check the destination before sharing. Pairing confirms the selected job in ApplyPilot and cannot establish that the site belongs to that employer.

## Troubleshooting

| Symptom | What to check |
|---|---|
| Browser didn't open or port is busy | Check the launcher window and try [the local address](http://127.0.0.1:8765). Avoid starting two copies on the same port. |
| Workspace looks empty | Check which folder you launched. Each copy has its own data directory. |
| File import unavailable | Restart through the standard launcher to install the local reader. Alternatively paste text. [Import guide](docs/05-m2.md) |
| Only keyword search appears | For source or Starter installs, retry `python start.py` with internet access. Optional packages may be unavailable on your platform. |
| Extension shows no suggestions | Verify sharing and approval status, reopen the toolbar icon on the form tab and rescan. Disconnect and pair again after a server restart or job change. |
| UI changes missing after editing source | Run `npm run build` from the repository root and refresh. Reload the unpacked extension separately after extension changes. |

## Contribute

[CI results and automation guide](docs/13-automation.md) covers the Ubuntu browser and backend checks, native Windows Server x64 candidate test, package safeguards and how to reproduce failures. The public v0.1.0 downloads retain their original platform coverage.

Read the [contributor guide](https://github.com/prasanthreddymannem/applypilot-ai/blob/main/AGENTS.md). Open an issue with the platform, steps, expected behavior and actual result. Use fictional data. Never attach a real resume, workspace, export, password or pairing code.

For a pull request, start from a source checkout, run the launcher once and stop it. Add a regression test and describe what you verified. These commands use Windows PowerShell with Chrome installed and the local parser image ready.

~~~powershell
.venv\Scripts\python -m pip install -r tests/requirements.txt
npm.cmd run build
.venv\Scripts\python -m pytest -q
$env:TEST_IMPORT = '1'
node tests/browser.mjs
npx.cmd playwright install chromium
node tests/extension.mjs
~~~

Use controlled forms for writes. Never submit a real application during testing. Report skipped checks and keep public portal probes separate from automated regression runs.

## License

ApplyPilot is distributed under [Apache 2.0](LICENSE). Third-party libraries and models retain their own terms. Keep the packaged notices with redistributed builds. See [model sources and checksums](docs/03-m0.md) and the [distribution review](docs/11-review.md).
