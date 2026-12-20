// Run on Windows ARM64 with a freshly extracted portable package. Synthetic inputs only.
import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { resolve, join } from "node:path";
import { existsSync } from "node:fs";
import { readFile, writeFile, cp } from "node:fs/promises";
import assert from "node:assert/strict";

const root = resolve(process.argv[2]);
assert.ok(!existsSync(join(root, "data")), "Use an unused copy");
const base = "http://127.0.0.1:18769";
const extension = join(root, "qa-extension");
await cp(join(root, "extension"), extension, { recursive: true });
const worker = join(extension, "worker.js");
await writeFile(
  worker,
  (await readFile(worker, "utf8")).replace(":8765/", ":18769/"),
);
let server, browser, ui, panel;
const password = "synthetic QA only 76542";
async function start(folder) {
  server = spawn(
    resolve(root, "runtime/python.exe"),
    [
      "-B",
      "-u",
      "-c",
      `
import bank,webbrowser,sys,threading
from pathlib import Path
bank.ORIGIN="${base}"
from run import DesktopServer, uvicorn
webbrowser.open=lambda url:print("OPEN",url,flush=True)
sys.argv.append("--open")
app=bank.create_app(Path("${folder}"))
server=DesktopServer(uvicorn.Config(app,host="127.0.0.1",port=18769,access_log=False))
def shutdown():
    sys.stdin.read()
    server.should_exit=True
threading.Thread(target=shutdown,daemon=True).start()
server.run()
`,
    ],
    { cwd: root, stdio: ["pipe", "pipe", "inherit"] },
  );
  for await (const line of createInterface({ input: server.stdout })) {
    if (line.startsWith("OPEN ")) {
      // A new workspace can differ only by URL fragment. Force a fresh app boot.
      await ui.goto("about:blank");
      await ui.goto(line.slice(5));
      return;
    }
  }
  throw Error("Server failed to start");
}
async function stop() {
  if (server?.exitCode === null) {
    const exited = once(server, "exit");
    server.stdin.end();
    await exited;
  }
}
const click = (name) => ui.getByRole("button", { name, exact: true }).click();
async function login(first) {
  await ui.getByLabel("Workspace password").fill(password);
  await click(first ? "Create workspace" : "Unlock workspace");
  await ui.getByText("Career Evidence Bank", { exact: true }).waitFor();
}
const q1 = "How did you improve accessibility?";
const q2 = "How did you improve keyboard accessibility?";
const response =
  "I removed a keyboard trap in the booking flow and checked tab order using a screen reader.";
async function application(company, question, reuse) {
  let actions = 0,
    answerChars = 0;
  const begin = performance.now();
  const command = async (name) => {
    await click(name);
    actions++;
  };
  const fill = async (label, value) => {
    await ui.getByLabel(label, { exact: true }).fill(value);
    actions++;
  };
  const check = async (label) => {
    await ui.getByLabel(label).check();
    actions++;
  };
  await command("Add job");
  await fill(
    "Job description",
    "Company: " +
      company +
      "\nRole: UI Engineer\nRequired: WCAG, JavaScript\nPreferred: Screen reader testing",
  );
  await command("Extract requirements");
  await command("Save and compare");
  await ui.getByText(/Local semantic search/).waitFor();
  await ui.getByText("Matched", { exact: true }).first().waitFor();
  assert.equal(await ui.getByText("Matched", {exact:true}).count(),2);
  await command("Questions");
  await fill("Screening question", question);
  await command("Find evidence");
  await ui.getByText("Local MiniLM and keyword search").waitFor();
  if (reuse) {
    await command("Use as draft");
    assert.equal(
      await ui.getByLabel("Response", { exact: true }).inputValue(),
      response,
    );
    assert.equal(
      await ui.getByRole("button", { name: "Copy", exact: true }).count(),
      0,
    );
  } else {
    const source = ui
      .locator(".proof")
      .filter({ hasText: "Access audit" })
      .first();
    await source.getByRole("checkbox").check();
    actions++;
    await fill("Response", response);
    answerChars = response.length;
  }
  await check("Suggest on similar");
  await check("I checked the facts");
  await command("Approve answer");
  await ui.getByText("Approved for this question.").waitFor();
  const preparation = actions;
  await command("Connect extension");
  await ui
    .locator("select[name=job] option")
    .nth(1)
    .waitFor({ state: "attached" });
  assert.ok(await ui.locator("select[name=job]").inputValue());
  await command("Create pairing code");
  const code = await ui.getByTestId("pair-code").innerText();
  await panel.fill("#code", code);
  await panel.click("#pair");
  actions += 2;
  await command("Approve extension");
  await ui.getByText(/approved · chrome-extension/).waitFor();
  await panel.click("#connect");
  actions++;
  await panel.waitForSelector("#scan");
  const form = await browser.newPage();
  await form.route(base + "/mock", (r) =>
    r.fulfill({
      contentType: "text/html",
      body:
        '<form onsubmit="window.sent=true;return false"><input type=email><label>' +
        question +
        '<textarea></textarea></label><input aria-label="City" value="Existing"><button>Submit</button></form>',
    }),
  );
  await form.goto(base + "/mock");
  await form.bringToFront();
  const press = async (id) => {
    await panel.locator(id).evaluate((el) => el.click());
    actions++;
  };
  await press("#scan");
  await panel.locator("#preview").waitFor();
  const boxes = panel.locator("#fields input");
  assert.equal(await boxes.count(), 2);
  await boxes.evaluateAll((list) => list.forEach((el) => el.click()));
  actions += 2;
  await press("#fill");
  await panel.getByText(/Review the form/).waitFor();
  assert.equal(
    await form.inputValue("input[type=email]"),
    "release@example.org",
  );
  assert.equal(await form.inputValue("textarea"), response);
  assert.equal(await form.inputValue("[aria-label=City]"), "Existing");
  assert.ok(!(await form.evaluate(() => window.sent)));
  console.log(
    company,
    JSON.stringify({
      reuse,
      preparation,
      actions,
      answerChars,
      readyMs: Math.round(performance.now() - begin),
    }),
  );
  await press("#disconnect");
  await panel.locator("#pair").waitFor();
  await form.close();
  await ui.bringToFront();
  await click("Close");
  await click("Track");
  await ui.getByLabel("I submitted").check();
  await click("Insert approved answers");
  await ui.getByText(/Review these answers/).waitFor();
  assert.ok(
    (await ui.getByLabel("Final answers").inputValue()).includes(response),
  );
  await ui.getByLabel("Follow-up date").fill("2027-04-05");
  await click("Save update");
  await ui.getByText("Submission record").waitFor();
  await click("All jobs");
}
try {
  browser = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: true,
    executablePath: process.env.PILOT_CHROMIUM || undefined,
    args: [
      "--disable-extensions-except=" + extension,
      "--load-extension=" + extension,
    ],
  });
  console.log(browser.browser()?.version());
  browser.setDefaultTimeout(20000);
  const sw =
    browser.serviceWorkers()[0] ||
    (await browser.waitForEvent("serviceworker"));
  ui = await browser.newPage();
  panel = await browser.newPage();
  await panel.goto(new URL("panel.html", sw.url()).href);
  await start("data");
  await login(true);
  await click("Import resume");
  const file = execFileSync(".venv/Scripts/python.exe", [
    "-c",
    `
import io, sys
from docx import Document
doc=Document()
doc.sections[0].header.paragraphs[0].text="Marin Day"
for item in ["release@example.org","Technical Skills","WCAG, JavaScript, WCAG","Projects","Access audit","- I removed a keyboard trap in the booking flow and checked tab order using a screen reader."]:
    doc.add_paragraph(item)
buf=io.BytesIO()
doc.save(buf)
sys.stdout.buffer.write(buf.getvalue())
`,
  ]);
  await ui
    .locator("input[type=file]")
    .setInputFiles({
      name: "release.docx",
      mimeType: "application/octet-stream",
      buffer: file,
    });
  await ui.getByText(/Full extracted text/).waitFor({ timeout: 30000 });
  assert.equal(await ui.locator(".suggestions button").count(), 5);
  await ui
    .locator(".suggestions button")
    .filter({ hasText: "release@example.org" })
    .click();
  await ui.getByRole("radio", {name:"Yes",exact:true}).check();
  await ui.getByLabel("Include Contact · Marin Day").uncheck();
  await ui.getByLabel("Include Skill · WCAG").check();
  await click("Approve and save all (4)");
  await ui.getByText(/Imported 4/).waitFor();
  await click("Applications");
  await application("Meridian", q1, false);
  await application("Seabrook", q2, true);
  await application("Fairbank", q2, false);
  await click("Lock workspace");
  await ui.getByText("Welcome back").waitFor();
  assert.equal(
    (await ui.request.get(base + "/api/v1/applications")).status(),
    401,
  );
  await stop();
  await start("data");
  await login(false);
  await click("Applications");
  await ui.locator(".jobrow").nth(2).waitFor();
  assert.equal(await ui.locator(".jobrow").count(), 3);
  await click("Backup and restore");
  await ui.getByLabel("Workspace password").fill(password);
  const pending = ui.waitForEvent("download");
  await click("Export backup");
  const backup = JSON.parse(
    await readFile(await (await pending).path(), "utf8"),
  );
  assert.equal(Object.keys(backup.jobs).length, 3);
  for (const job of Object.values(backup.jobs)) {
    assert.equal(job.events.at(-1).follow, "2027-04-05");
    assert.ok(job.events.at(-1).answers.includes(response));
  }
  await click("Lock workspace");
  await ui.getByText("Welcome back").waitFor();
  await stop();
  await start("recovery");
  await login(true);
  await click("Backup and restore");
  await ui.getByLabel("Workspace password").fill(password);
  await ui
    .locator("input[type=file]")
    .setInputFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });
  await click("Restore backup");
  await ui.getByText("Restored 4 records.").waitFor();
  const jobs = await (
    await ui.request.get(base + "/api/v1/applications")
  ).json();
  assert.deepEqual(jobs, backup.jobs);
  await click("Applications");
  await ui.getByRole("button", { name: /Seabrook/ }).click();
  await click("History");
  await ui.getByText(/I removed a keyboard trap/).waitFor();
  console.log("Logout, process restart and recovery passed.");
} catch (error) {
  if (panel)
    console.log(
      await panel
        .locator("#message")
        .innerText({ timeout: 1000 })
        .catch(() => ""),
    );
  if (ui)
    console.log(
      await ui
        .locator("[role=alert]")
        .allTextContents()
        .catch(() => []),
    );
  throw error;
} finally {
  await stop();
  await browser?.close();
}
