# Deploy ApplyPilot with email sign-in

Use this mode for a shared server. Anyone who verifies an email can sign up. Each address gets its own profile, resume storage, conversations and jobs. The sender account has no special access through the app. If you need private membership, restrict access at your hosting gateway before opening the site.

## 1. Prepare the server

Use Python 3.12 and Node 22. Mount a private persistent disk outside the public `dist` directory. Keep it attached across deployments. Use one instance with one worker because pending codes and request limits live in memory.

**Upgrading an existing installation?** Stop writes and back up the entire data directory before the first start. If it contains a root `bank.sqlite3`, set `APPLYPILOT_OWNER_EMAIL` to the original owner's exact address. Verify this value before starting. ApplyPilot permanently binds that database to this address on first startup. Missing initial ownership, a later mismatch or a missing bound database stops startup. Never delete the registry to bypass a mismatch. Check the disk mount and restore the matching backup. This setting does not restrict new registrations.

## 2. Configure Gmail and the host

Use a dedicated sending account. Enable [Google 2-Step Verification and app passwords](https://support.google.com/accounts/answer/185833?hl=en), then [create an app password](https://myaccount.google.com/apppasswords). Revoke any password previously shared in messages. Your host must allow outbound TLS to `smtp.gmail.com` on port 465. Only the operator needs Gmail. Recipients can use other email providers.

Enter these values in the server environment. Never expose them to frontend builds or commit your credentials. For a private file, copy [the template](../.env.example) to `.env` beside `cloud.py`. Hosting settings take precedence. Git ignores the private file.

| Variable | Value |
| --- | --- |
| APPLYPILOT_PUBLIC_URL | Required. Exact public origin such as `https://jobs.example.org` without a path |
| APPLYPILOT_GMAIL_USER | Required. Full Gmail sender address |
| APPLYPILOT_GMAIL_APP_PASSWORD | Required secret. Use the sender's app password |
| APPLYPILOT_DATA_DIR | Persistent mount directory such as `/var/data/applypilot`. Defaults to project `data`, which may disappear on redeploy |
| APPLYPILOT_OWNER_EMAIL | Original owner for a legacy database only. Leave unset for a fresh install |
| PORT | Host-provided listening port, default 8000 |

## 3. Build and start

From the repository root, use this build command.

```sh
python -m pip install -r requirements.txt && npm ci --include=dev && npm run build
```

Keep the Python dependencies and generated `dist` directory in the runtime. Set the start command to

```sh
python cloud.py
```

Serve the site at the domain root behind HTTPS. Preserve the public Host and browser Origin headers. Keep the internal HTTP port private. Disable caching of API responses and avoid logging request bodies, cookies or credentials. Restrict trusted proxy headers to your gateway.

## 4. Sign in and verify

Open the public URL, enter your email and type the six-digit code in the same browser within five minutes. A successful login invalidates outstanding codes for that address. Five incorrect attempts invalidate a challenge. Sessions use secure, HTTP-only cookies and last eight hours. Sign out on shared devices. Export and restore require a recent sign-in within five minutes.

Check `/api/v1/state` while signed out. Expect `emailLogin: true` and `setup: false`. To check separation, create a fictional entry, open another browser profile with a second email and confirm it starts empty. Restart the service and verify the first account retains the entry. A restart clears pending codes but preserves unexpired sessions on the persistent disk.

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Launcher setup code appears | Change the service start command from the local launcher to `python cloud.py`. Redeploy the latest build and refresh the public URL |
| Missing interface | Run the build and retain `dist/index.html` |
| Invalid origin or HTTP 403 | Match the configured HTTPS domain and port exactly. Check forwarded Host and health-check hostname |
| No code or HTTP 503 | Check spam, sender address, app password and outbound SMTP access. A blocked port requires a host that allows SMTP |
| HTTP 429 | Wait at least 60 seconds between requests. Rolling hourly limits are 6 per address, 20 per client IP and 60 overall. Failed sends count. A shared proxy IP can affect multiple users |
| Expired code | Request a new code in the same browser. Allow cookies and use a single worker |
| Empty profile after deployment | Verify the original email and persistent volume before entering more data. Different email aliases can create separate profiles |

## Data protection and recovery

The server stores private information in unencrypted SQLite files. Encrypt the disk and backups and restrict administrator access. Gmail processes the recipient address and login email. Protect the receiving mailbox because access to it grants account access. The registry uses hashed identifiers, which remain potentially identifiable.

Keep `accounts.sqlite3`, `users/<address-hash>/bank.sqlite3`, any legacy root database and all accompanying files together. Stop the service, snapshot the complete private directory and verify the copy in an isolated environment. To recover, stop the service, preserve the current directory, restore a consistent snapshot and restart with matching ownership settings. Restoring a snapshot may restore still-valid sessions. Individual exports are not full server backups.

## Hosted extension preview

Use **Browser extension > Install in Chrome** while signed in. Download and extract the ZIP for your server. Enable Developer mode at `chrome://extensions`, click Load unpacked and choose the extracted folder. Replace the extension after changing server domains or upgrading its code. The ordinary source extension still targets the local server.

Choose a job or queue scope on the website, generate a pairing code, and paste it in the panel. Verify the requesting extension ID before approval. Use a private Chrome profile. The server receives job details and approved profile changes according to your grant. The ZIP contains static code and the configured public origin. It contains no login or pairing secrets. Keep the repository's extension directory and LICENSE available to the server.

The proxy must preserve Origin, Authorization and X-ApplyPilot-Route on extension requests without logging them. Revoke access from Browser extension. Pairing is held in memory and may need renewal after a restart, sign-out, idle timeout or eviction from the eight most recent accounts. Pairing again clears extension-side searches and board watches on this hosted build. The server-side search remains separate. HTTP tests cover pairing and isolation. Check actual Chrome connectivity on your deployment before relying on the integration.

 Server Gemini features depend on available credential storage. This deployment has no built-in invitation list or per-user disk quotas. Monitor storage and protect public endpoints against abuse. Automated cloud checks use simulated delivery. Confirm actual mail delivery and HTTPS routing on your host.
