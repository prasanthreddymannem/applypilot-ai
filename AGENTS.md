# ApplyPilot AI contributor guidance

Read [the product requirements](docs/01-understand.md) before making changes. The project is in requirements review. Wait for explicit implementation approval before scaffolding, installing dependencies or writing application code.

## Product invariants

- Use the Career Evidence Bank as the shared source for matching, screening answers and autofill. Candidate confirmation is required for reuse. Track provenance and revisions. Invalidate stale suggestions while preserving confirmed application snapshots.
- Prefer a clear unknown, skipped field or clarification request over guessing. Never fabricate experience, claims, scores, success states or benchmark results.
- Keep submission and sensitive decisions with the candidate. Respect field selection, existing values, site boundaries and approval scope.
- Keep the core usable offline on CPU after setup. Avoid mandatory hosted APIs, telemetry, proprietary dependencies and model downloads. Evaluate licenses, resource costs, failure modes and fallback behavior before adding dependencies.
- Treat documents and web pages as untrusted. Keep secrets and personal data out of logs, test fixtures, commits and screenshots. Use synthetic or consented redacted examples.

## Working agreements

- Map each change to a user story and its acceptance criteria. Document scope changes and assumptions in the requirements. Keep optional experiments separate from supported behavior.
- Inspect the repository before choosing commands. No build or test commands exist yet. Record verified setup and test commands here when tooling is introduced.
- Test the affected workflow through its normal entry point, including failure, retry and stale-data paths. Use controlled forms for writes. Never submit a real application during testing.
- Keep stored data portable. Provide migration and recovery checks for schema changes. Verify privacy boundaries and deletion across derived data.
- Report checks actually run, limitations and unverified cases. Only claim support for tested formats, browsers and portal controls.
