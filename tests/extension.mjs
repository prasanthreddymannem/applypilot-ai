import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { resolve, join } from "node:path";
import { mkdtemp, cp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { formEngine } from "../extension/detector.js";

const root = await mkdtemp(join(tmpdir(), "pilot-tests-"));
const ext = join(root, "extension");
await cp(resolve("extension"), ext, { recursive: true });
const worker = join(ext, "worker.js");
await writeFile(
  worker,
  (await readFile(worker, "utf8")).replace(":8765/", ":18767/"),
);
const server = spawn(
  process.platform === "win32" ? ".venv/Scripts/python.exe" : ".venv/bin/python",
  [
    "-u",
    "-c",
    `
import sys, threading, tempfile, uvicorn, bank
from pathlib import Path
sys.path.insert(0,"tests")
from test_bank import add, ENTRY
from uuid import uuid4
from fastapi.testclient import TestClient
bank.ORIGIN="http://127.0.0.1:18767"
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
    app=bank.create_app(Path(folder))
    c=TestClient(app,base_url=bank.ORIGIN+bank.API+"/",headers={"origin":bank.ORIGIN})
    auth=c.post("setup",json={"password":"test-workspace-only","code":app.state.setup})
    c.headers["x-pilot"]=auth.json()["csrf"]
    for kind,title,context,end in [("Contact","Asha","First name",""),("Contact","India","Country",""),("Contact","Remote","Work mode",""),("Contact","asha@example.org","Email",""),("Experience","Engineer","Example Labs","Present")]:
        key=add(c,dict(ENTRY,kind=kind,title=title,context=context,end=end,start="2023-02" if end else ""))
        c.post("evidence/"+key+"/confirm",headers={"If-Match":"1"}).raise_for_status()
    c.post("applications?key="+str(uuid4()),json={"posting":"Engineer","company":"Example","role":"Engineer","requirements":[]}).raise_for_status()
    service=uvicorn.Server(uvicorn.Config(app,host="127.0.0.1",port=18767,access_log=False))
    def stop():
        sys.stdin.read()
        service.should_exit=True
    threading.Thread(target=stop,daemon=True).start()
    service.run()
`,
  ],
  { stdio: ["pipe", "ignore", "pipe"] },
);
let browser, panel;
try {
  for await (const line of server.stderr.iterator({ destroyOnReturn: false })) {
    if (String(line).includes("Uvicorn running")) break;
    if (String(line).includes("ERROR")) throw Error(String(line));
  }
  browser = await chromium.launchPersistentContext("", {
    channel: "chromium",
    executablePath: process.env.PILOT_CHROMIUM || undefined,
    headless: true,
    args: ["--disable-extensions-except=" + ext, "--load-extension=" + ext],
  });
  console.log(browser.browser()?.version());
  const sw =
    browser.serviceWorkers()[0] ||
    (await browser.waitForEvent("serviceworker", { timeout: 8000 }));
  const ui = await browser.newPage();
  browser.setDefaultTimeout(10000);
  await ui.goto("http://127.0.0.1:18767");
  await ui.locator("[name=password]").fill("test-workspace-only");
  await ui.getByRole("button", { name: "Unlock workspace" }).click();
  await ui.getByRole("button", { name: "Applications", exact: true }).click();
  await ui.locator(".jobrow").first().click();
  await ui.getByRole("button", { name: "Connect extension" }).click();
  await ui
    .locator("select[name=job] option")
    .nth(1)
    .waitFor({ state: "attached" });
  assert.ok(await ui.locator("select[name=job]").inputValue());
  await ui.getByText("Create pairing code").click();
  const code = await ui.getByTestId("pair-code").innerText();
  panel = await browser.newPage();
  await panel.goto(new URL("panel.html", sw.url()).href);
  await panel.fill("#code", code);
  await panel.click("#pair");
  await ui.getByText("Approve extension").click();
  await ui.getByText(/approved · chrome-extension/).waitFor();
  await panel.click("#connect");
  await panel.waitForSelector("#scan");
  const page = await browser.newPage();
  await page.route("http://127.0.0.1:18767/test-form", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<form onsubmit="window.submitted=true;return false"><label>First Name<input id="first"></label><input type=email><label>Country<select><option value="">Choose</option><option value="in">India</option></select></label><fieldset><legend>Work mode</legend><label><input type="radio" name="mode">Remote</label><label><input type="radio" name="mode">Hybrid</label></fieldset><fieldset><legend>Current employment</legend><label>Employer<input id="employer"></label><label>Job title<input id="title"></label><label>Start date<input type=month></label></fieldset><label>Describe an outage<textarea></textarea></label><button>Submit</button></form>',
    }),
  );
  await page.goto("http://127.0.0.1:18767/test-form");
  await page.bringToFront();
  const press = (id) => panel.locator(id).evaluate((el) => el.click());
  await press("#scan");
  await panel.locator("#preview").waitFor();
  const picks = panel.locator("#fields input");
  assert.equal(await picks.count(), 7);
  await picks.evaluateAll((els) => els.forEach((el) => el.click()));
  await page.fill("#first", "My value");
  await press("#fill");
  await panel.getByText("Review the form.", { exact: false }).waitFor();
  assert.equal(await page.inputValue("#first"), "My value");
  assert.equal(await page.inputValue("input[type=email]"), "asha@example.org");
  assert.equal(await page.inputValue("select"), "in");
  assert.equal(
    await page.locator("input[type=radio]").first().isChecked(),
    true,
  );
  assert.equal(await page.inputValue("#employer"), "Example Labs");
  assert.equal(await page.inputValue("#title"), "Engineer");
  assert.equal(await page.inputValue("input[type=month]"), "2023-02");
  await page.fill("#title", "User edit");
  await press("#undo");
  await panel.getByText("Reverted 5 fields.").waitFor();
  assert.equal(await page.inputValue("#title"), "User edit");
  assert.equal(await page.inputValue("select"), "");
  await press("#scan");
  await panel.locator("#preview").waitFor();
  await press("#fields button");
  await panel.locator("#response").waitFor();
  await panel.fill("#response", "I reverted the release.");
  await press("#confirm");
  await press("#approve");
  await panel.getByText("I reverted the release.", { exact: true }).waitFor();
  await panel
    .locator("#fields .card")
    .filter({ hasText: "Describe an outage" })
    .locator("input")
    .evaluate((el) => el.click());
  await press("#fill");
  await panel.getByText("Review the form.", { exact: false }).waitFor();
  assert.equal(await page.inputValue("textarea"), "I reverted the release.");
  assert.equal(await page.evaluate(() => !!window.submitted), false);
  await page.evaluate(() =>
    document.body.insertAdjacentHTML(
      "beforeend",
      '<fieldset><legend>Work experience 1</legend><label>Employer<input id="role1"></label></fieldset><fieldset><legend>Work experience 2</legend><label>Employer<input id="role2"></label></fieldset>',
    ),
  );
  await press("#scan");
  await panel.locator("#fields select").first().selectOption({ index: 1 });
  const employer = panel
    .locator("#fields .card")
    .filter({ hasText: "Work entry 1 · Employer" })
    .locator("input");
  await employer.evaluate((el) => el.click());
  await press("#fill");
  await panel.getByText("Review the form.", { exact: false }).waitFor();
  assert.equal(await page.inputValue("#role1"), "Example Labs");
  assert.equal(await page.inputValue("#role2"), "");
  assert.equal(await page.inputValue("input[type=email]"), "");
  await ui.getByText("Revoke").click();
  await ui.getByText("Revoke").waitFor({ state: "hidden" });
  await page.bringToFront();
  await press("#scan");
  await panel.getByText(/Pairing unavailable/).waitFor();
  await ui.getByRole("button", { name: "Close", exact: true }).click();
  await ui.getByRole("button", { name: "Questions", exact: true }).click();
  await ui.getByLabel("Saved questions").selectOption({ index: 1 });
  await ui.getByLabel("Response", { exact: true }).waitFor();
  assert.equal(
    await ui.getByLabel("Response", { exact: true }).inputValue(),
    "I reverted the release.",
  );
  await ui.getByRole("button", { name: "Track", exact: true }).click();
  await ui.getByLabel("I submitted").check();
  await ui.getByRole("button", { name: "Insert approved answers" }).click();
  await ui.getByText(/Review these answers/).waitFor();
  assert.match(
    await ui.getByLabel("Final answers").inputValue(),
    /I reverted the release/,
  );
  console.log(
    "Pairing, preview, selection, readback, undo, screening, revocation passed",
  );
  const formEngineWrapper = (args) => globalThis.testForm("fill", args);
  await page.addScriptTag({
    content: "globalThis.testForm = " + formEngine.toString(),
  });
  const layouts = [
    '<label for="a">First Name *</label><input id="a">',
    "<label>First name<input></label>",
    '<span id="label">Given Name</span><input aria-labelledby="label">',
    '<input placeholder="First name">',
    '<input autocomplete="given-name">',
    '<input aria-label="First name">',
    '<label for="a">First name</label><input id="a" required>',
    '<input aria-label="First name" maxlength=15>',
    '<fieldset><legend>Profile</legend><input aria-label="First Name"></fieldset>',
    '<label>First name<input type="text" autocomplete="given-name"></label>',
  ];
  for (const layout of layouts) {
    await page.setContent(
      layout +
        '<input aria-label="Last name" value="existing"><input aria-label="Salary"><input hidden type="email"><input disabled type="tel"><input type="password"><input aria-label="Reference email"><input type="file">',
    );
    const report = await page.evaluate(formEngine, "scan");
    assert.deepEqual(report.controls.map((c) => c.field).filter(Boolean), [
      "first name",
    ]);
    const result = await page.evaluate(formEngineWrapper, {
      nonce: report.nonce,
      values: { 0: "Asha" },
    });
    assert.equal(result.results[0], "Filled");
  }
  console.log("10 controlled layouts passed");
  await page.setContent('<input aria-label="First name"><input type="email">');
  const old = await page.evaluate(formEngine, "scan");
  await page.evaluate(() => {
    const input = document.querySelector("input");
    input.replaceWith(input.cloneNode());
    document
      .querySelector("input[type=email]")
      .setAttribute("aria-label", "Salary");
  });
  const rejected = await page.evaluate(formEngineWrapper, {
    nonce: old.nonce,
    values: { 0: "Asha", 1: "a@example.org" },
  });
  assert.deepEqual(Object.values(rejected.results), [
    "Changed · skipped",
    "Changed · skipped",
  ]);
  await page.setContent(
    '<input aria-label="First name" onchange="setTimeout(()=>this.value=\'\',50)">',
  );
  const reset = await page.evaluate(formEngine, "scan");
  const reverted = await page.evaluate(formEngineWrapper, {
    nonce: reset.nonce,
    values: { 0: "Asha" },
  });
  assert.match(reverted.results[0], /Rejected/);
  console.log("Replacement, sensitive relabel and delayed reset passed");
} catch (error) {
  if (panel)
    console.log(
      await panel
        .locator("#message")
        .textContent({ timeout: 1000 })
        .catch(() => ""),
    );
  throw error;
} finally {
  server.stdin.end();
  await browser?.close();
  await rm(root, { recursive: true, force: true });
}
