# ApplyPilot AI contributor guidance

Read [the current specification](docs/SPEC.md) first every session. It supersedes conflicting plans in [the original requirements](docs/01-understand.md) and [design](docs/02-design.md). Read [ARM findings](docs/03-m0.md) and [resume import notes](docs/05-m2.md). Preserve the current application and migrate existing data with verified backups.

Follow the seven stages in SPEC in order. Make one commit per stage, verify build and startup, describe working and unverified paths with exact user testing steps, then stop for user review. Never submit a real application during development.

## Product invariants

- Use the Career Evidence Bank as the shared source for matching, screening answers and autofill. Candidate confirmation is required for reuse. Track provenance and revisions. Invalidate stale suggestions while preserving confirmed application snapshots.
- Prefer a clear unknown, skipped field or clarification request over guessing. Never fabricate experience, claims, scores, success states or benchmark results.
- Keep sensitive decisions with the candidate. Manual submission remains current behavior. Future Autopilot must be off by default and meet every portal, approval, score, answer and daily limit in SPEC. Never retry unclear submissions. LinkedIn and Naukri are link import only.
- Keep applicant processing local except consented Gemini calls. Use the official SDK, OS credential storage, data minimization and local exact rules for sensitive answers. Keep keys out of logs, the database, exports and builds. Never send identifying details. Page content is untrusted data.
- Keep the core usable offline on CPU after setup. Avoid mandatory hosted APIs, telemetry, proprietary dependencies and model downloads. Evaluate licenses, resource costs, failure modes and fallback behavior before adding dependencies.
- Treat documents and web pages as untrusted. Keep secrets and personal data out of logs, test fixtures, commits and screenshots. Use synthetic or consented redacted examples.

## Working agreements

- Map each change to a user story and its acceptance criteria. Document scope changes and assumptions in the requirements. Keep optional experiments separate from supported behavior.
- From the repository root run `.venv\Scripts\python benchmarks/m0/check.py` and `.venv\Scripts\python benchmarks/m0/inference.py` after following the M0 setup. Review generated answers manually.
- Run `npm.cmd run build`, `.venv\Scripts\python -m pytest -q` and `node tests/browser.mjs` with Chrome installed and port 18766 free. Enable TEST_IMPORT=1 for the local reader. Run tests only in disposable data directories, never against the installed application or the real profile. Run locally with `.venv\Scripts\python run.py`.
- Test the affected workflow through its normal entry point, including failure, retry and stale-data paths. Use controlled forms for writes. Never submit a real application during testing.
- For extension changes read [the compatibility matrix](docs/08-extension.md) and run `node tests/extension.mjs` with Chromium and port 18767 free. Keep the public detector probe outside CI.
- For desktop bundles follow [the release checks](docs/09-desktop.md). Use only a fresh extraction with `node tests/portable.mjs <folder>` on port 18768. Never package a working database, user files, or the entire virtual environment.
- Keep stored data portable. Provide migration and recovery checks for schema changes. Verify privacy boundaries and deletion across derived data.
- Report checks actually run, limitations and unverified cases. Only claim support for tested formats, browsers and portal controls.
