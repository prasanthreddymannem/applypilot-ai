# Engineering automation

[CI runs](https://github.com/prasanthreddymannem/applypilot-ai/actions/workflows/ci.yml) · [Workflow](../.github/workflows/ci.yml) · [Public release procedure](12-release.md)

## What ran

[Run 50589921834](https://github.com/prasanthreddymannem/applypilot-ai/actions/runs/50589921834) on push to main at 7dbec5e passed both hosted jobs. No hosted step failed in this run. The results below come from the job logs. Pull request and manual dispatch triggers were configured but were not separately exercised in this run.

| Runner | Observed results |
|---|---|
| [Ubuntu 24.04](https://github.com/prasanthreddymannem/applypilot-ai/actions/runs/50589921834/job/156101404371) | TypeScript and Vite build passed. Python 3.12 ran 90 tests with one warning in 4.80 s. npm verified registry signatures on 24 packages and attestations on 14. pip found no broken requirements. 47 wheels passed metadata checks. |
| Ubuntu browser and packaging steps | Chrome workflow passed with local Docker PDF and DOCX processing enabled. Chromium extension tests passed pairing, preview, selection, readback, undo, screening, revocation, ten controlled layouts, element replacement, sensitive relabeling and delayed reset. All three ZIP checksums passed. |
| [Windows Server 2025 x64](https://github.com/prasanthreddymannem/applypilot-ai/actions/runs/50589921834/job/156101866381) | Downloaded the same candidate artifact, checked the x64 digest and extracted into a path containing a space. Launcher setup used CPython 3.12.16. Chrome passed setup handoff, paste, verification, local semantic matching, draft and lock. |
| Local Windows ARM64 | 90 Python tests passed with one Starlette TestClient deprecation warning. The nine focused automation and review tests also passed separately. |

The Windows job exercises a newly built candidate on a native x64 hosted runner. The original v0.1.0 assets, historical emulation checks and published hashes remain unchanged. Ubuntu ran the application from source. CI does not establish Windows desktop double-click behavior, a macOS installation, Linux Starter compatibility, ARM runner support or live employer portal compatibility.

## Triggers and cost

- Pushes, pull requests and manual dispatches run the Linux job. It uses the lockfile, Python and npm download caches, Node 24 and Python 3.12. The two browser harnesses now select the virtual environment path for their platform. Chrome drives the application. Playwright installs Chromium without the separate headless shell for the unpacked extension.
- Main pushes, tags and manual dispatches also retain candidates and start the Windows job after Linux passes. Pull requests and ordinary feature branch pushes validate packaging without uploading or paying for a second runner. If a branch has a pull request, GitHub can emit both events.
- Runs supersede older runs for the same ref or pull request. Jobs time out after 18 and 12 minutes respectively. The three ZIPs and checksum file share a three-day artifact. Additional compression is disabled. No live portal probes, generation benchmarks or publishing run here.
- The token is read-only for repository contents. Checkout does not persist credentials. The workflow uses pull_request and requires no deployment secrets. Actions are pinned by commit. When updating, compare the pinned revisions with their official release tags and review the changes.

## Distribution checks

The [builder](../tools/package_desktop.py) creates Starter, Windows ARM64 and Windows x64 candidates with `--preview`. The build/v0.1.0 path is a staging directory on the disposable runner. Its name does not identify a published release. Preserve original release artifacts separately when rebuilding locally.

The builder checks file membership, duplicate names, ZIP CRCs, required notices, model digests, screenshot digests, launcher substitutions and consistent content across targets. It scans text entries for selected credential formats, personal home paths and exported bank structures. Rejections identify the filename without echoing the matching value. A failed step blocks artifact upload. Only the four named outputs are eligible. The workflow never uploads the workspace, reports or browser profile.

During local validation, the first text rules flagged the Python backup serializer and the frontend password autocomplete attribute. Matching the opening records object and requiring a standalone credential key resolved both false positives. Synthetic regression cases cover export text, secret-like assignments, private keys, home directories and replaced screenshots. Review any changed screenshot before updating its digest.

These checks cannot recognize all private prose, arbitrary secrets or every modified binary. Keep synthetic fixtures and inspect the candidate before publication. A checksum verifies byte consistency and does not authenticate the publisher.

## Dependency checks

npm ci verifies locked dependencies and disables install scripts. npm audit signatures verifies registry signatures and available provenance attestations. Python installs binary wheels only. [The report check](../tools/check_wheels.py) rejects direct references, yanked distributions, unexpected download origins and missing or malformed SHA-256 metadata. pip check verifies installed dependency consistency. The report checks metadata after installation. They do not independently pin every transitive wheel or identify known vulnerabilities. Docker base image changes and first-run transitive package resolution remain outside the checksum guarantee.

## Operating the workflow

1. Open **Actions → CI**, choose a run and inspect the first failed step. For a fresh candidate select **Run workflow** and the intended ref. To reproduce individual steps use the commands in the workflow on an isolated checkout. Docker needs a local Linux engine. Use synthetic inputs only.
2. For a package rejection, remove the unexpected data at its source. For a dependency failure, check the lockfile, upstream provenance and platform wheel availability. Keep the checks enabled. Re-run transient service failures after checking the upstream service.
3. Download **candidates** only from a successful trusted revision. Extract the artifact and compare each ZIP against SHA256SUMS.txt. On Linux run `sha256sum --check SHA256SUMS.txt` inside that folder. On Windows use `Get-FileHash` as described in the release guide.
4. Follow the separate release review before publishing. The CI badge reports main branch status. An artifact or green badge alone does not designate a public release.
