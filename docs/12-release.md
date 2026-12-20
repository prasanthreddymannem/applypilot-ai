# ApplyPilot AI v0.1.0 · Public preview

[GitHub prerelease](https://github.com/prasanthreddymannem/applypilot-ai/releases/tag/v0.1.0) · [User guide](../README.md) · [SHA-256 manifest](https://github.com/prasanthreddymannem/applypilot-ai/releases/download/v0.1.0/SHA256SUMS.txt)

## Installation and coverage

Extract one full ZIP into a new writable folder outside synced directories. Never extract over a workspace. On Windows double-click **Start ApplyPilot.cmd**. Leave the launcher open. First use requires internet. On subsequent launches keep the same folder and Python installation. Use Ctrl+C to stop after saving. For an upgrade, export from the previous app and restore into an empty workspace. Keep the original until you verify the result.

| Package | Setup and evidence |
|---|---|
| ApplyPilot-Windows-ARM64.zip | Windows ARM64 laptop, 8 GB RAM. Launcher setup and Chrome smoke passed with native managed CPython 3.12.16. |
| ApplyPilot-Windows-x64.zip | Experimental. Setup installed win-amd64 CPython 3.12.16 and dependencies under Windows ARM emulation. Native Intel and AMD machines were unavailable. See timing below. |
| ApplyPilot-Starter.zip | Bring Python 3.12. Setup and Chrome smoke passed on Windows ARM64 with existing Python 3.12.9. On macOS or Linux try `python3 start.py`. Both remain unverified. |

The Windows launchers use curl, Windows PowerShell and .NET to download and verify [uv 0.14.0](https://github.com/astral-sh/uv/releases/tag/0.14.0). The architecture-specific SHA-256 pins are in tools/package_desktop.py. uv creates a local virtual environment backed by a [managed Python](https://docs.astral.sh/uv/concepts/python-versions/). The managed interpreter may live outside the app folder. Keep it installed. All three packages use pip and require compatible binary wheels. Initial transitive dependencies can change. If optional search installation fails, keyword search remains available. Docker is needed only for local file import. Start with paste.

## What can ship

This manifest supersedes the earlier embedded-runtime experiment in [desktop checks](09-desktop.md) and [review](11-review.md). Do **not** upload the separate legacy build directory ZIPs. Release only the four named files in build/v0.1.0.

| Included material | Review and distribution decision |
|---|---|
| ApplyPilot source, compiled UI, extension, migrations, parser instructions, documentation and synthetic screenshots | Project [Apache-2.0 license](../LICENSE). Original UI captures use synthetic data. No real applications or owner records. |
| React and React DOM 19.3.1, Scheduler 0.28.0 | MIT. Retain the three installed copyright and permission notices. |
| Lucide React 0.552.0 | ISC including MIT Feather portions. Keep both notices in licenses/lucide-react.txt. |
| Vite 7.3.8 generated preload helper | Include installed LICENSE.md as licenses/vite.txt for MIT and upstream attributions. Toolchain itself excluded. |
| [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) tokenizer and ARM int8 ONNX file | Apache-2.0 upstream designation. Unmodified bytes checked against [both pins](03-m0.md), upstream link and mapping in licenses/assets.txt and docs. No separate upstream NOTICE found in the model file list. Retain [Apache terms](https://www.apache.org/licenses/LICENSE-2.0) and these notices. |

The installed npm production tree was compared with the shipped notices. No Python runtime, Microsoft runtime DLLs, wheels, uv executables, Docker image, Qwen weights or inference CLI are redistributed. This avoids unresolved native redistribution questions from the internal portable build. First-run downloads retain their own upstream terms. Recheck licenses and notices before changing files or bundling additional runtimes. This is an engineering review limited to this distribution. It does not provide legal sign-off or cover future downloads.

## Build and verification record

1. Start with a clean checkout. Install Python 3.12, Node 24 and the [development dependencies](../README.md#contribute). Prepare the [model files](03-m0.md) via start.py or place verified copies under models. Check that only intended changes are present. Use npm ci for a clean dependency install.
2. Run the production build, Python suite and browser regression. For v0.1.0 the build passed, 83 Python tests passed with one TestClient deprecation warning and the Chrome regression passed with Docker import enabled. Prior extension and holdout results are in [testing](10-testing.md).
3. Run `.venv\Scripts\python tools/package_desktop.py --preview`. The builder validates the archive membership, CRCs, absence of duplicate names, required notices, pinned model bytes, architecture substitutions and identical shared files across targets. It writes SHA256SUMS.txt after checking all three archives. Only approved paths enter the packages. Review source and image contents separately. No workspace directories, migration backups, environment files, caches, absolute home paths or uploaded resumes belong in a release.
4. Extract to unused directories. For Windows bundles run `"Start ApplyPilot.cmd" --setup-only` in cmd.exe. For Starter run `python start.py --setup-only`. From the checkout run `node tests/portable.mjs "<fresh folder>"` with Chrome and port 18768 free. This uses the installed interpreter with a temporary launch handoff and a synthetic bank. It checks setup, paste, verification, semantic matching, draft and lock. It does not test OS download warnings, a double-click or a pristine machine. Downloads can use local caches. The smoke tests used release candidates. Compare executable contents after final documentation changes.
5. Commit reviewed files and push the release revision. Create a GitHub **draft prerelease** for v0.1.0 targeting that exact revision. Use [the release notes](https://github.com/prasanthreddymannem/applypilot-ai/blob/v0.1.0/docs/preview-notes.md). Attach the three ZIPs and SHA256SUMS.txt only. Compare remote asset digests before publishing. Keep the prerelease flag set. Do not replace an existing tag or silently change published binaries.
6. After publication run `.venv\Scripts\python tools/verify_release.py` from the checkout retaining the original build artifacts. It checks public GitHub status and links, downloads all four assets anonymously and compares every byte and the manifest. Archive timestamps can vary across rebuilds.

Users can compare a download with the matching line of SHA256SUMS.txt. On Windows run `Get-FileHash .\ApplyPilot-Windows-ARM64.zip -Algorithm SHA256` in PowerShell, substituting your filename. On Linux run `sha256sum ApplyPilot-Starter.zip` or use `shasum -a 256 ApplyPilot-Starter.zip` on macOS. Stop if hashes differ. Checksums detect mismatches. The preview has no independent signature.

## Limitations

The first Windows launcher trial failed because Get-FileHash was unavailable in the invoked legacy PowerShell. The revised launcher uses the .NET SHA-256 implementation and verifies the download before extracting uv. Individual scripts and ZIPs are unsigned.

Under x64 emulation the first two browser runs stalled on native imports with a 15-second semantic wait. A 120-second retry also failed. Standalone inference succeeded. Moving the optional imports ahead of server and stdin reader threads on win-amd64 let the diagnostic run complete with the same model. This observation does not establish behavior on native x64 PCs.

Private exports and old snapshots require separate protection. Check resume suggestions and answer attribution. No live portal write compatibility is claimed. See the [extension matrix](08-extension.md) and [evaluation](10-testing.md).

## Post-publication verification

GitHub prerelease v0.1.0 points to [40cfc31](https://github.com/prasanthreddymannem/applypilot-ai/commit/40cfc31dcab263965e919c57df629e663f00c083). All four draft asset digests matched before publishing. Anonymous requests verified the public prerelease flag, release page, all download links, tagged guide, release documentation, extension guide and issue tracker. Downloaded files matched local bytes and the three manifest entries.

| Asset | Bytes | SHA-256 |
|---|---:|---|
| ApplyPilot-Starter.zip | 18,254,722 | `b2ba520a7b76252010b49e56b48b488e8fd0c97b6de62de296a369e9d92ce29c` |
| ApplyPilot-Windows-ARM64.zip | 18,255,337 | `bfbde321ee4cfb15dee2fffd63433030a8ba5e40cdecc60d84ba48f44940ccaa` |
| ApplyPilot-Windows-x64.zip | 18,255,339 | `294f5d6ece32e1d20a8500147c4ecdf98b7548435636fdf2f8f6f2ef9022bbae` |
| SHA256SUMS.txt | 277 | `f3d0cf0ddda5342a5c267b339ebd67669dce23723bba2682f685c434f2569f37` |

All three ZIPs contained 52 expected entries each. The final x64 ZIP passed fresh setup and the original 15-second browser assertions under emulation after the startup change. Final ARM64 and Starter extractions passed the same browser workflow using the interpreters installed by their respective candidates. The launcher and dependency files were unchanged. This verification record was added to main after release. The tagged archives remain unchanged.
