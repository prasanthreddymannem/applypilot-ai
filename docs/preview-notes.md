# ApplyPilot AI · v0.1.0

Prepare a job application on your own computer, then reuse the evidence behind it. This first public preview connects resume review, job matching, screening answers, optional Chrome autofill and application history. No subscription or AI key required.

## Pick one download

| Download | Choose this for |
|---|---|
| [Windows x64](https://github.com/prasanthreddymannem/applypilot-ai/releases/download/v0.1.0/ApplyPilot-Windows-x64.zip) | Intel or AMD Windows PCs. Evaluated under emulation only. |
| [Windows ARM64](https://github.com/prasanthreddymannem/applypilot-ai/releases/download/v0.1.0/ApplyPilot-Windows-ARM64.zip) | ARM-based Windows PCs. Tested on Windows ARM64 with 8 GB RAM. |
| [Python Starter](https://github.com/prasanthreddymannem/applypilot-ai/releases/download/v0.1.0/ApplyPilot-Starter.zip) | An existing Python 3.12 installation. Tested on Windows ARM64. macOS and Linux are unverified. |

[SHA-256 checksums](https://github.com/prasanthreddymannem/applypilot-ai/releases/download/v0.1.0/SHA256SUMS.txt) · [Installation and troubleshooting](https://github.com/prasanthreddymannem/applypilot-ai/blob/v0.1.0/README.md) · [Release checks](https://github.com/prasanthreddymannem/applypilot-ai/blob/v0.1.0/docs/12-release.md)

Use a package above. GitHub’s automatic source archives require a developer setup.

## First launch

1. Extract the entire ZIP to a new private, writable folder. First setup needs internet access. Windows packages fetch verified uv and use it to install Python locally. All packages install Python dependencies on first use.
2. On Windows double-click **Start ApplyPilot.cmd**. Leave the window open. For Starter on macOS or Linux, the intended command is `python3 start.py`.
3. Create a workspace password and paste a resume. PDF and DOCX upload requires a local Docker engine. Review and approve evidence before comparing your first job.
4. For optional autofill, [load the extension](https://github.com/prasanthreddymannem/applypilot-ai/blob/v0.1.0/docs/08-extension.md) and pair it with one job. Check selected fields and submit personally.

## Before sharing personal data

- This is a single-user preview. Store the workspace and plaintext backups on an encrypted device. Back up existing work before changing folders.
- Check extracted dates, skills and screening replies. MiniLM ranks evidence. Generative models remain excluded. A previous answer requires fresh approval.
- Autofill was tested on controlled forms. Greenhouse and Lever received read-only detection checks. Workday and Naukri remain unverified. A website can read filled values before submission.

[Report a problem](https://github.com/prasanthreddymannem/applypilot-ai/issues) with your platform, steps and fictional examples. Never attach a real resume, workspace, backup or pairing code.
