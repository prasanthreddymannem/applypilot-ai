import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const server = spawn(
  ".venv/Scripts/python.exe",
  [
    "-u",
    "-c",
    `
import tempfile,uvicorn
from pathlib import Path
from bank import create_app
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as temp:
    app=create_app(Path(temp))
    print(app.state.setup)
    uvicorn.run(app,host="127.0.0.1",port=8765)
`,
  ],
  { stdio: ["ignore", "pipe", "pipe"] },
);
let browser;
try {
  const [code] = await once(server.stdout, "data");
  for await (const chunk of server.stderr.iterator({
    destroyOnReturn: false,
  })) {
    if (String(chunk).includes("Uvicorn running")) break;
    if (String(chunk).includes("ERROR")) throw Error(String(chunk));
  }
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", console.error);
  await page.goto("http://127.0.0.1:8765");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const fill = (label, value) => page.getByLabel(label).fill(value);
  await fill("Setup code", String(code).trim());
  await fill("Workspace password", "fictional-only-passphrase");
  await click("Create workspace");
  await click("Add evidence");
  await fill("Skill name", "PostgreSQL");
  await fill("How you used", "Indexed slow queries");
  await fill("Source or", "Personal project notes");
  await click("Save evidence");
  await click("Verify evidence");
  await click("Withdraw verification");
  await click("Edit");
  await fill("Skill name", "Postgres");
  await click("Save evidence");
  await page.getByText("Version history").waitFor();
  assert.equal(await page.locator("details").count(), 4);
  await click("Close");
  await page.reload();
  await page.getByText("Postgres", { exact: true }).waitFor();
  await click("Backup and restore");
  await fill("Workspace password", "fictional-only-passphrase");
  const download = page.waitForEvent("download");
  await click("Export backup");
  assert.match((await download).suggestedFilename(), /json$/);
  await page.getByText("Postgres", { exact: true }).click();
  page.once("dialog", dialog => dialog.accept());
  await click("Delete evidence");
  await page.getByText("Start with one piece of work").waitFor();
  await click("Backup and restore");
  await fill("Workspace password", "fictional-only-passphrase");
  await page.locator('input[type="file"]').setInputFiles(await (await download).path());
  await click("Restore backup");
  await page.getByText("Restored 1 records.").waitFor();
  await page.getByText("Postgres", { exact: true }).click();
  await page.getByText("Version history").waitFor();
  assert.equal(await page.locator("details").count(), 4);
  await click("Close");
  await click("Lock workspace");
  await page.getByText("Welcome back").waitFor();
  console.log("Browser workflow passed");
} finally {
  server.kill();
  await browser?.close();
}
