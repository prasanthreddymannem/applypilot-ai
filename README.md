# ApplyPilot AI

Keep verified career examples, compare jobs and prepare applications on your own computer. No subscription, AI key or cloud account is required.

## Start here

Extract the entire ZIP to a writable folder. On Windows ARM64 use the Windows ARM64 package and double-click **Start ApplyPilot.cmd**. It includes Python, the interface and MiniLM. Leave the window open while you work. To stop, press Ctrl+C in that window. Reopen the same copy next time.

On other computers use the Starter package with Python 3.12 installed. On Windows double-click **Start ApplyPilot.cmd**. On macOS or Linux run `python3 start.py` from the extracted folder. The first run downloads Python packages. The starter includes MiniLM. If optional model dependencies are unavailable the app uses keyword matching. No generator is required.

For a Git checkout use Python 3.12 and Node.js 24. Run `python start.py` once to build the interface, set up the environment and fetch checksum-verified MiniLM assets. Later runs reuse these files. Run `python start.py --basic` to skip installing search extras. After frontend changes rebuild with `npm run build`.

## First application

1. Create a workspace password in the browser window that opens. If needed open [ApplyPilot](http://127.0.0.1:8765) and enter the one-time setup code printed by the launcher. Keep your password safe. There is no email reset.
2. Choose **Import resume**. Paste text for the simplest setup. File uploads use an isolated local Docker parser. Review each suggestion before importing. A verified item means you confirmed it yourself.
3. Open **Applications**, choose **Add job**, paste a posting and review requirements. Use **Fit** to inspect evidence, **Questions** to prepare replies and **Track** to record what you actually sent.
4. For optional Chrome autofill, see [extension instructions](docs/08-extension.md). You control each fill and submit the form yourself.

The workspace is in the data folder beside the launcher. A new folder starts a separate workspace. Use Backup and restore before moving or upgrading. Exported JSON includes private text and history. Restore requires an empty workspace. Store the data folder and exports securely. The app relies on your device for disk encryption.

## Components

The application uses the Apache 2.0 license. Third-party software keeps its own licensing terms. The [all-MiniLM-L6-v2 model](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and tokenizer are Apache 2.0 assets. See LICENSE, packaged dependency notices and [model details](docs/03-m0.md).

Read the [engineering review](docs/11-review.md) before distributing a build. Keep the licenses folder with each ZIP. Use a private, device-encrypted folder outside shared or synced directories. Marking evidence private or deleting it does not erase prior submission snapshots, manually copied text, migration backups or exports. Review those copies separately. A site can read filled fields before you submit.
