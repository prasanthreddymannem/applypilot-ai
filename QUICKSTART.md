# ApplyPilot daily build

Extract the entire ZIP to a writable folder. On Windows double-click **Start ApplyPilot.cmd**. The Windows packages download Python on the first run. With the Starter use Python 3.12 and run `python start.py`. Keep the launcher open. If the browser closes, reopen http://127.0.0.1:8765. Restart online to retry missing optional components.

For an upgrade, stop the old server and back up the entire old data folder. Copy it into the new installation as data before the first launch. Keep the backup and do not run two servers against the same folder. The source checkout continues to use its own data folder.

Upload a resume in My Agent, check the import and confirm the details you want to share. Settings offers optional Gemini setup. Paste a key from Google AI Studio, consent and test it. Keep the default models unless a test fails. The local workflow also works without a key.

Open chrome://extensions, enable Developer mode and load the extension folder unpacked. For an existing installation reload it after updating the files. In ApplyPilot create a queue pairing code, paste it in the side panel and check the extension ID before approving. If disconnected, close extra panels and reconnect. Only authorize the resume you want to share. Check Jobs and open forms before retrying interrupted work. Never retry a submission with an uncertain outcome.

Try **Find Java jobs in Hyderabad every morning and prepare my applications**. Review the search card before starting. A running server checks the schedule and catches up after interruptions. The current search and filters persist. Replacing or cancelling the search changes the schedule. Use **start fresh** in a new search to ignore inherited filters.

## Optional local Gmail monitoring

Enable the Gmail API and create a desktop OAuth client in Google Cloud. Save the JSON outside this installation. In a local .env file set APPLYPILOT_GMAIL_DESKTOP_CLIENT to its absolute path using forward slashes. Restart with the launcher. In Jobs open Check recruiter updates, enable background checks and sign in. The server checks up to 15 inbox subjects about every five minutes without an open page. Confirm the sender in Gmail. Only clear interview or assessment matches for submitted applications advance automatically. Uncheck to disconnect. Reconnect after server restart or sign-out. Revoke account access in Google to remove consent.

## Hosted setup from source

For a Git-based deployment, use the included Procfile and the build command `python -m pip install -r requirements.txt && npm ci && npm run build`. Use a single Python 3.12 process behind HTTPS and a persistent private volume. Install requirements.txt, build with Node 24 using npm ci and npm run build, then start python cloud.py. Configure the HTTPS origin, sender credentials and data directory as shown in .env.example through your host's secret manager. For an existing single-owner database set APPLYPILOT_OWNER_EMAIL before starting. Use the extension downloaded from that hosted site. Mailbox monitoring is desktop-only and separate from hosted login email.
