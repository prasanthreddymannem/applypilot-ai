// Exercise the extracted desktop runtime with an isolated bank and a real Chrome tab.
import { chromium } from "playwright";
import { spawn } from "node:child_process";

import { resolve } from "node:path";
import { createInterface } from "node:readline";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";

const root = resolve(process.argv[2]);
assert.ok(
  !existsSync(resolve(root, "data")),
  "Use a freshly extracted portable package without user data.",
);
const interpreter = existsSync(resolve(root,"runtime/python.exe")) ? "runtime/python.exe" :
  process.platform==="win32"? ".venv/Scripts/python.exe":".venv/bin/python";
const server = spawn(
  resolve(root, interpreter),
  [
    "-B",
    "-u",
    "-c",
    `
import webbrowser, bank, sys, threading, tempfile
bank.ORIGIN="http://127.0.0.1:18768"
from run import DesktopServer, uvicorn
from pathlib import Path
webbrowser.open=lambda url: print("LAUNCH",url,flush=True)
sys.argv.append("--open")
isolated=tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
app=bank.create_app(Path(isolated.name))
server=DesktopServer(uvicorn.Config(app,host="127.0.0.1",port=18768,access_log=False))
def shutdown():
    sys.stdin.read()
    server.should_exit=True
threading.Thread(target=shutdown,daemon=True).start()
server.run()
`,
  ],
  { cwd: root, stdio: ["pipe", "pipe", "inherit"] },
);
let browser;
try {
  let url;
  for await (const line of createInterface({ input: server.stdout })) {
    if (line.startsWith("LAUNCH ")) {
      url = line.slice(7);
      break;
    }
  }
  assert.ok(url?.startsWith("http://127.0.0.1:18768/#setup="));
  browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const external = [];
  await page.route("**/*", (route) => {
    const dest = new URL(route.request().url());
    if (dest.hostname !== "127.0.0.1") {
      external.push(dest.hostname);
      return route.abort();
    }
    return route.continue();
  });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto(url);
  await page.getByLabel("Workspace password").fill("fictional-password-only");
  assert.equal(new URL(page.url()).hash, "");
  await click("Create workspace");
  await click("Import resume");
  await page
    .getByLabel("Paste your resume")
    .fill(
      "Projects\nRecovery\n- I restored checkout by reverting a failed deployment.",
    );
  await click("Review text");
  await click("Approve item");
  await click("Import approved (1)");
  await click("Add a job");
  await page
    .getByLabel("Job description")
    .fill(
      "Role: Support Engineer\nCompany: Fictional\nRequired: Incident recovery",
    );
  await click("Extract requirements");
  await click("Save and compare");
  await page.getByText(/Local semantic search/).waitFor();
  await click("Questions");
  await page
    .getByLabel("Screening question")
    .fill("How did you recover from an outage?");
  await click("Find evidence");
  await page.getByText("Local MiniLM and keyword search").waitFor();
  await click("Insert exact excerpt");
  await click("Save draft");
  await page.getByText("Draft saved.").waitFor();
  await click("Lock workspace");
  await page.getByText("Welcome back").waitFor();
  assert.deepEqual(external, []);
  console.log(
    "Portable runtime, setup handoff, paste, verified evidence, local semantic matching, draft and lock passed.",
  );
} finally {
  server.stdin.end();
  await browser?.close();
}
