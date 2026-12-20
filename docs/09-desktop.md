# Desktop setup and integration checks

For published v0.1.0 packages use [the preview instructions](12-release.md). The embedded ARM runtime below is a local experiment only.

See [Start here](../README.md) for everyday use. The desktop launcher opens the browser after the server binds to loopback. For a first visit only, it passes the random setup code through a URL fragment. The web app removes the fragment as it starts. Authentication and the setup code check still run on the server. Direct visits can use the printed code.

## Changes to the journey

- The first workspace offers resume import, manual entry and starting with a job. File import checks for the local Docker parser and offers setup when its image is absent. Pasted text needs no Docker. File setup builds the bundled parser with the local Docker engine and requires internet access the first time.
- An open application stays mounted while visiting the bank. Switching job tabs preserves unsaved fields. Changing the bank prompts a match refresh. Leaving a job with unsaved changes triggers a warning. Save before locking the workspace.
- Connect extension selects the current job. Check Contact details before pairing. The Questions tab refreshes saved responses when it regains focus. In Track, explicitly confirm submission and choose Insert approved answers. This reads current approvals, skips stale answers and appends missing text. Compare the result with what you sent before saving.
- The mobile menu exposes library categories and workspace actions. Job navigation remains available on narrow screens. The answer editor links to its supporting examples and back.

## Build

Use a clean checkout and the versions in requirements.txt and requirements-search.txt. Install tests/requirements.txt for development. Build web assets with npm ci and npm run build. Provide verified MiniLM assets in models or .venv as described in [M0](03-m0.md). The Python starter needs no embedded runtime. Build it with `python tools/package_desktop.py`.

For both ZIPs use a native Windows ARM64 Python 3.12 virtual environment in .venv. Download the [official Python embedded runtime](https://www.python.org/ftp/python/3.12.9/python-3.12.9-embed-arm64.zip) into .venv using its original filename. The builder verifies the pinned digest and bundles the specified installed wheels, Python runtime, MiniLM files, application, extension, local parser source and documentation. It excludes the user data directory, benchmarks, generator weights and environment credentials.

~~~powershell
.venv\Scripts\python tools/package_desktop.py --windows-arm64
~~~

## Regression coverage

- Run `.venv\Scripts\python -m pytest -q` for the API, data, migrations, matching, screening and security tests.
- Run `node tests/browser.mjs` with Chrome. Enable TEST_IMPORT=1 with Docker Desktop and the parser image for upload coverage. Layout checks at 360px include onboarding, review, fit and screening. The full workflow checks evidence selection, job navigation, approval transfer, backup and restore.
- Run `node tests/extension.mjs` with Playwright Chromium. It pairs a test copy of the unpacked extension to a temporary server, tests controlled writes and checks that a panel-approved answer reaches Questions and Track. The [portal limits](08-extension.md) still apply.
- Extract the portable ZIP into a fresh directory with a space in the path. Run `node tests/portable.mjs "path to extracted folder"`. This launches the embedded interpreter on a test port, intercepts the initial browser launch URL, opens it in Chrome and blocks non-loopback browser requests. It exercises setup, pasted import, semantic matching, drafting and locking. It creates a synthetic data directory in that extraction.
- Only Windows ARM64 was exercised here. Other platforms require separate checks. Browser viewport testing does not establish support for mobile Chrome extensions. First-time file setup and semantic package downloads depend on local platform and network availability.
