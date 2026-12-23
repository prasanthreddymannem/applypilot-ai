import { chromium } from "playwright";
import { spawn, execFileSync } from "node:child_process";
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
for (const name of ["manifest.json", "boards.js", "panel.js", "tasks.js"]) {
  const path = join(ext, name);
  let source = (await readFile(path, "utf8"))
    .replaceAll("greenhouse.io", "greenhouse.test")
    .replace(":8765/", ":18767/")
    .replaceAll("lever.co", "lever.test");
  if (name === "manifest.json") {
    const manifest = JSON.parse(source);
    manifest.host_permissions.push(
      "https://job-boards.greenhouse.test/*",
      "https://jobs.lever.test/*",
    );
    source = JSON.stringify(manifest);
  }
  await writeFile(path, source);
}
const server = spawn(
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python",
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
    story=add(c,dict(ENTRY,title="Describe an outage",details="I reverted the release."))
    c.post("evidence/"+story+"/confirm",headers={"If-Match":"1"}).raise_for_status()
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
checks: try {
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
  await ui.getByRole("button", { name: "Unlock" }).click();
  await ui.getByRole("button", { name: "Profile", exact: true }).click();
  const testResume = execFileSync(
    process.platform === "win32"
      ? ".venv/Scripts/python.exe"
      : ".venv/bin/python",
    [
      "-c",
      `
from reportlab.pdfgen.canvas import Canvas
import sys,io
buf=io.BytesIO()
pdf=Canvas(buf)
for i,line in enumerate(["+1 202 555 0143","Skills","Python","Employment","Engineer | TCS | Jan 2020 - Dec 2022","Built billing reports","Improved accessibility","Education","B.Tech","Example University","2016 - 2020"]):
    pdf.drawString(50,730-25*i,line)
pdf.save()
sys.stdout.buffer.write(buf.getvalue())`,
    ],
  );
  if (process.env.TEST_IMPORT) {
    await ui.getByRole("button", { name: "Import resume" }).first().click();
    await ui.locator("input[type=file]").setInputFiles({
      name: "sample.pdf",
      mimeType: "application/pdf",
      buffer: testResume,
    });
    await ui.getByText(/Full extracted text/).waitFor({ timeout: 55000 });
    assert.equal(await ui.locator(".suggestions button").count(), 4);
    await ui.getByText("Use these details to fill job applications?").waitFor();
    await ui.getByText("Approve and save all (4)").click();
    await ui.getByText(/Imported 4/).waitFor();
  }
  await ui.getByRole("button", { name: "Jobs", exact: true }).click();
  await ui.locator(".jobrow").first().click();
  await ui.getByRole("button", { name: "Connect extension" }).click();
  await ui
    .locator("select[name=job] option")
    .nth(1)
    .waitFor({ state: "attached" });
  assert.ok(await ui.locator("select[name=job]").inputValue());
  if (process.env.PILOT_BACKGROUND) {
    await ui.locator("select[name=job]").selectOption("profile");
    await ui.getByText("Create pairing code").click();
    panel = await browser.newPage();
    await panel.goto(new URL("panel.html", sw.url()).href);
    await panel.fill("#code", await ui.getByTestId("pair-code").innerText());
    await panel.click("#pair");
    await ui.getByText("Approve extension").click();
    await panel.waitForSelector("#jobs");
    const dashboard = await browser.newPage();
    await dashboard.goto("http://127.0.0.1:18767");
    await dashboard.getByText("Chrome connected").waitFor({ timeout: 20000 });

    const fields = await browser.newPage();
    await fields.route("http://127.0.0.1:18767/controls", (r) =>
      r.fulfill({ contentType: "text/html", body: "<main></main>" }),
    );
    await fields.goto("http://127.0.0.1:18767/controls");
    await fields.setContent(
      '<input aria-label="Town where based"><input aria-label="Visa status"><input role="combobox" aria-label="City" aria-controls="locations"><div role="listbox" id="locations"><div role="option" onclick="document.querySelector(&quot;[role=combobox]&quot;).value=this.innerText">Pune</div></div>',
    );
    await fields.evaluate(
      "globalThis.applyScan=(" + formEngine.toString() + ");void 0",
    );
    const initial = await fields.evaluate(formEngine, "scan");
    assert.equal(initial.layout[0].assignable, true);
    assert.equal(initial.layout[1].assignable, false);
    assert.equal(initial.controls[2].field, "city");
    const override = await fields.evaluate(
      async (nonce) =>
        globalThis.applyScan("scan", {
          prior: nonce,
          mapping: { 0: "first name" },
        }),
      initial.nonce,
    );
    assert.equal(override.controls[0].field, "first name");
    await fields
      .locator("input")
      .first()
      .evaluate((el) => el.setAttribute("aria-label", "Salary"));
    const wrote = await fields.evaluate(
      (nonce) =>
        globalThis.applyScan("fill", {
          nonce,
          values: { 0: "Example", 2: "Pune" },
        }),
      override.nonce,
    );
    assert.equal(wrote.results[2], "Filled");
    assert.equal(await fields.locator("input").first().inputValue(), "");
    await fields.close();
    console.log("Custom dropdown and changed-field rejection passed");
    const board = "https://job-boards.greenhouse.test";
    const posting = {
      id: 77,
      title: "Developer",
      company_name: "Example",
      location: { name: "Delhi" },
      content: "Required: SQL",
    };
    await browser.route("https://boards-api.greenhouse.test/**", (route) =>
      route.fulfill({
        json: route.request().url().endsWith("/77")
          ? posting
          : { jobs: [posting] },
      }),
    );
    await browser.route("https://api.lever.test/**", (route) =>
      route.fulfill({ json: [] }),
    );
    await browser.route(
      (url) => url.origin === board,
      async (route) => {
        await route.fulfill({
          contentType: "text/html",
          body:
            '<form onsubmit="window.sent=true;return false"><h2>Step 1 of 2</h2><input required aria-label="Your first name" id="first">' +
            '<button type="button" onclick="window.firstValue=document.querySelector(&quot;#first&quot;).value; this.form.innerHTML=&quot;<h2>Step 2 of 2</h2><input required type=email><label>Resume<input type=file id=resume required></label><label>Describe a rollback<textarea required></textarea></label><button>Submit</button>&quot;">Next step</button></form>',
        });
      },
    );
    await panel.fill("#instruction", board + "/sample/jobs/77");
    await panel.click("#ask");
    await panel.locator("#batchStart").waitFor({ timeout: 18000 });
    const opened = browser.waitForEvent("page", { timeout: 18000 });
    const resume = await dashboard.pdf();
    await panel.setInputFiles("#batchFile", {
      name: "test.pdf",
      mimeType: "application/pdf",
      buffer: resume,
    });
    await panel.click("#batchStart");
    const tab = await opened;
    await tab.waitForLoadState();
    // Inactive tabs can start before Playwright attaches its request handler.
    if (
      await tab.evaluate(() => document.documentURI.startsWith("chrome-error:"))
    )
      await tab.reload();
    await panel.close();
    await tab.waitForFunction(
      () =>
        document.querySelector("input[type=email]")?.value ===
        "asha@example.org",
      undefined,
      { polling: 200, timeout: 12000 },
    );
    await tab.waitForFunction(
      (size) => document.querySelector("#resume")?.files[0]?.size === size,
      resume.length,
      { polling: 200, timeout: 10000 },
    );
    assert.equal(await tab.evaluate(() => window.firstValue), "Asha");
    assert.equal(await tab.evaluate(() => !!window.sent), false);
    await dashboard
      .getByText(/2 fields verified/)
      .first()
      .waitFor({ timeout: 15000 });
    const reply = dashboard.getByRole("textbox", {
      name: /Required question from the employer/,
    });
    await reply.fill("I rolled back the release.");
    await dashboard
      .getByRole("button", { name: "Review answer", exact: true })
      .click();
    await dashboard
      .getByRole("button", { name: /I checked the facts/ })
      .click();
    await reply.waitFor({ state: "hidden" });
    panel = await browser.newPage();
    await panel.goto(new URL("panel.html", sw.url()).href);
    await panel.waitForSelector("#scan");
    await tab.bringToFront();
    await panel.locator("#scan").evaluate((el) => el.click());
    await panel
      .locator("#fields")
      .getByText("I rolled back the release.", { exact: true })
      .waitFor();
    assert.equal(await tab.inputValue("textarea"), "");
    assert.equal(await tab.evaluate(() => !!window.sent), false);
    console.log(
      "Required question reached chat, approval returned in preview without a write.",
    );
    console.log(
      "Direct URL, background two-step preparation, attachment, readback and dashboard status passed without submission",
    );
    assert.equal(new URL(tab.url()).hostname, "job-boards.greenhouse.test");
    await tab.fill("textarea", "I rolled back the release.");
    await tab.evaluate(() => {
      const form = document.querySelector("form");
      form.method = "post";
      form.querySelector("button").textContent = "Submit application";
      form.onsubmit = (e) => {
        e.preventDefault();
        window.attempts = (window.attempts || 0) + 1;
        form.outerHTML = "<h1>Application submitted</h1>";
      };
    });
    const pressReview = async (id) => {
      await panel.waitForFunction(() => !document.querySelector("main").inert);
      await panel.locator(id).evaluate((el) => el.click());
    };
    await pressReview("#reviewPage");
    await panel.locator("#submitApproved").waitFor();
    panel.once("dialog", (d) => d.dismiss());
    await pressReview("#submitApproved");
    assert.equal(await tab.evaluate(() => window.attempts || 0), 0);
    panel.once("dialog", (d) => d.accept());
    await pressReview("#submitApproved");
    await panel
      .locator("#progress")
      .getByText("Applied")
      .waitFor({ timeout: 18000 });
    assert.equal(await tab.evaluate(() => window.attempts), 1);
    console.log(
      "Controlled confirmation, single submission event and receipt passed",
    );
    break checks;
  }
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
  const press = async (id) => {
    await panel.waitForFunction(() => !document.querySelector("main").inert);
    await panel.locator(id).evaluate((el) => el.click());
  };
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
  await panel
    .locator("#support .card")
    .filter({ hasText: "I reverted the release." })
    .locator("button")
    .evaluate((el) => el.click());
  await press("#remember");
  await press("#confirm");
  await press("#approve");
  await panel
    .locator("#fields")
    .getByText("I reverted the release.", { exact: true })
    .waitFor();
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
  const workEntry = panel.locator("#fields select").first();
  const selectedRole = workEntry
    .locator("option")
    .filter({ hasText: "Example Labs" });
  await workEntry.selectOption({
    value: await selectedRole.getAttribute("value"),
  });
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
  // Separate owner consent. No data goes to a live ATS. All origins below
  // are reserved .test domains remapped in the temporary extension copy.
  await panel.click("#disconnect");
  await ui.locator("select[name=job]").selectOption("profile");
  await ui.getByText("Create pairing code").click();
  await ui.getByTestId("pair-code").waitFor();
  await panel.fill("#code", await ui.getByTestId("pair-code").innerText());
  await panel.click("#pair");
  await ui.getByText("Approve extension").click();
  await panel.waitForSelector("#jobs");
  await panel.click("#profile summary");
  const popup = browser.waitForEvent("page");
  await panel.click("#importResume");
  const importPage = await popup;
  await importPage.locator("input[type=file]").waitFor({ state: "attached" });
  await importPage.close();
  const details = {
    "street address": "12 Sample Lane",
    "notice period": "30 days",
    "expected salary": "INR 1200000 annual",
    "work authorization": "India only",
    relocation: "Yes",
  };
  for (const [name, value] of Object.entries(details)) {
    await panel.selectOption("#detail", name);
    await panel.fill("#detailValue", value);
    await panel.click("#saveDetail");
    await panel
      .locator("#savedDetail")
      .getByText("Verified and saved.")
      .waitFor();
  }
  if (process.env.TEST_IMPORT)
    await panel.getByText("Education · 1", { exact: true }).waitFor();
  await panel.click("#newEvidence summary");
  await panel.fill("#careerTitle", "SQL");
  await panel.click("#addCareer");
  await panel
    .getByText("Skill · " + (process.env.TEST_IMPORT ? 2 : 1), { exact: true })
    .waitFor();
  await panel.click("#profile > summary");

  const dashboard = await browser.newPage();
  await dashboard.goto("http://127.0.0.1:18767");
  await dashboard.getByText("Chrome connected").waitFor({ timeout: 20000 });
  const leverId = "22222222-2222-4222-8222-222222222222";
  for (const gh of [true, false]) {
    const origin = gh
      ? "https://job-boards.greenhouse.test"
      : "https://jobs.lever.test";
    const api = gh
      ? "https://boards-api.greenhouse.test"
      : "https://api.lever.test";
    const url = origin + "/sample" + (gh ? "/jobs/42" : "/" + leverId);
    const data = gh
      ? {
          title: "Senior Backend Engineer",
          company_name: "Sample",
          location: { name: "Bangalore" },
          id: 42,
          content: "&lt;p&gt;Required: Python&lt;/p&gt;",
        }
      : {
          text: "System Engineer",
          id: leverId,
          categories: { location: "Delhi" },
          descriptionPlain: "Required: Java",
        };
    await browser.route(api + "/**", (route) =>
      route.fulfill({
        json: route
          .request()
          .url()
          .includes(gh ? "/42" : leverId)
          ? data
          : gh
            ? { jobs: [data] }
            : [data],
      }),
    );
    await browser.route(origin + "/**", (route) =>
      route.fulfill({
        contentType: "text/html",
        body:
          "<form onsubmit=\"event.preventDefault();window.sent=true;this.outerHTML='<h1>Application submitted</h1>'\"><label>First name<input></label><input type=email>" +
          (gh
            ? '<div><button type="button">Attach</button><label style="display:none" for="resume">Attach</label><input class="visually-hidden" id="resume" style="width:1px;height:1px" type=file></div><label for="cover_letter">Attach</label><input type=file id=cover_letter>'
            : '<label for="resume-upload-input">Resume/CV</label><input type=file name=resume id=resume-upload-input style="opacity:0">') +
          "<label>Why this role?<textarea required></textarea></label><button>Submit</button></form>",
      }),
    );
    await panel.evaluate(
      () => (document.querySelector("#discover").open = true),
    );
    await panel.bringToFront();
    await panel.fill("#url", url);
    await panel.fill("#filter", gh ? "Engineer Bangalore" : "Engineer Delhi");
    await panel.click("#watch");
    await panel.locator("#results button").first().waitFor();
    if (gh) {
      // Exercise the real Chrome alarm listener on an accelerated clock.
      const alarm = await sw.evaluate(() => chrome.alarms.get("board"));
      assert.equal(alarm.periodInMinutes, 60);
      await sw.evaluate(async () => {
        const original = globalThis.fetch;
        globalThis.fetch = (input, options) => {
          if (!String(input).startsWith("https://boards-api.greenhouse.test/"))
            return original(input, options);
          globalThis.fetch = original;
          return Promise.resolve(new Response(null, { status: 429 }));
        };
        await chrome.alarms.create("board", {
          when: Date.now() + 1200,
          periodInMinutes: 60,
        });
      });
      await panel.getByText(/Board returned 429/).waitFor({ timeout: 40000 });
      await panel.click("#refresh");
      await panel.locator("#results button").first().waitFor();
      console.log("Chrome alarm fired, handled 429 and recovered on retry");
    }
    if (gh) {
      await dashboard.bringToFront();
      await dashboard.getByText("1 watched boards", { exact: true }).waitFor();
      await dashboard
        .getByLabel("Message My Agent")
        .fill("Backend engineering jobs in Bengaluru");
      await dashboard
        .getByRole("button", { name: "Start", exact: true })
        .click();
      await dashboard
        .locator(".matchCard")
        .getByText(/Senior Backend Engineer/)
        .waitFor({ timeout: 40000 });
    } else {
      await panel.fill("#instruction", "Find system engineer roles");
      await panel.click("#ask");
      await panel
        .locator("#reply")
        .getByText(/Which location/)
        .waitFor();
      await panel.fill("#instruction", "Delhi");
      await panel.click("#ask");
    }
    await panel
      .locator("#reply")
      .getByText(/Posting 1 of 1/)
      .waitFor({ timeout: 55000 });
    if (gh) {
      await dashboard
        .getByRole("button", { name: "Pause", exact: true })
        .click();
      await panel
        .locator("#reply")
        .getByText(/Paused/)
        .waitFor({ timeout: 15000 });
      await panel.reload();
      await panel
        .locator("#reply")
        .getByText(/Paused/)
        .waitFor();
      await panel.click("#advance");
    }
    await panel.locator("#description").waitFor();
    assert.match(await panel.inputValue("#description"), /Required:/);
    if (gh) {
      await dashboard
        .getByRole("button", { name: "Save job", exact: true })
        .click({ timeout: 25000 });
      await dashboard
        .getByRole("button", { name: "Open form", exact: true })
        .waitFor({ timeout: 30000 });
      await panel.evaluate(
        () => (document.querySelector("#analysis").open = true),
      );
      console.log(
        "Dashboard search, activity, pause, panel recovery and save passed",
      );
    } else await panel.click("#saveJob");
    await panel.locator("#matches .card").first().waitFor();
    if (gh && process.env.TEST_IMPORT)
      assert.match(await panel.locator("#matches").textContent(), /Matched/);
    await panel.click("#pause");
    await panel.locator("#progress").getByText("Paused").waitFor();
    await panel.reload();
    await panel.locator("#progress").getByText("Paused").waitFor();
    await panel.click("#pause");
    await panel.locator("#openForm").waitFor();
    if (gh)
      await dashboard
        .locator(".transcript")
        .getByText(/Task restored/)
        .last()
        .waitFor({ timeout: 25000 });
    const opening = browser.waitForEvent("page", { timeout: 25000 });
    if (gh) {
      await dashboard
        .getByRole("button", { name: "Open form", exact: true })
        .click({ timeout: 20000 });
    } else await panel.click("#advance");
    const form = await opening;
    await form.locator("textarea").waitFor();
    if (gh)
      await form.evaluate(() => {
        document.querySelector("input").id = "first_name";
        const email = document.querySelector("input[type=email]");
        email.type = "text";
        email.id = "email";
        email.setAttribute("aria-label", "Email");
        document.querySelector("textarea").outerHTML =
          '<input aria-label="Why this role?" required id="answer">';
      });
    const question = gh ? "#answer" : "textarea";
    await form.bringToFront();
    if (gh) {
      const before = browser.pages().length;
      await panel.evaluate(() => {
        document.querySelector("#instruction").value =
          "Take me to the application page";
        document.querySelector("#ask").click();
      });
      await panel
        .locator("#reply")
        .getByText(/suggestions/)
        .waitFor();
      assert.equal(browser.pages().length, before);
      await press("#selectAll");
      await form.evaluate(() => {
        const first = document.querySelector("#first_name");
        first.replaceWith(first.cloneNode());
      });
      await press("#fill");
      await panel
        .locator("#message")
        .getByText(/Refreshed suggestions/)
        .waitFor();
      assert.equal(await form.inputValue("#first_name"), "");
      assert.equal(await form.inputValue("#email"), "asha@example.org");
      assert.equal(await panel.locator("#fields input:checked").count(), 0);
      console.log("Replanned after replacement without replaying writes");
    }
    if (gh) {
      await press("#current");
      await panel.locator("#candidate").waitFor();
      assert.equal(await panel.inputValue("#source"), url);
      await press("#dismiss");
    }
    await form.evaluate(() =>
      document.body.insertAdjacentHTML("afterbegin", "<input type=password>"),
    );
    await press("#advance");
    await panel
      .locator("#reply")
      .getByText(/Complete the verification/)
      .waitFor();
    await form.locator("input[type=password]").evaluate((e) => e.remove());
    const step = [
      ["Address line 1", details["street address"]],
      [
        gh ? "What is your notice period?" : "Current notice period",
        details["notice period"],
      ],
      [
        gh ? "Expected salary" : "What are your salary expectations?",
        details["expected salary"],
      ],
      [
        gh ? "Work authorization" : "Work authorisation",
        details["work authorization"],
      ],
      [gh ? "Willing to relocate" : "Are you open to relocation?", "Yes"],
      ["Current employer", "Example Labs"],
      ...(process.env.TEST_IMPORT
        ? [
            [gh ? "College" : "Name of university", "Example University"],
            ["Degree", "B.Tech"],
            ["Technical skills", "Python, SQL"],
          ]
        : []),
    ];
    await form.evaluate(
      (labels) => {
        const group = document.createElement("fieldset");
        group.id = "additional";
        for (const [i, title] of labels.entries()) {
          const el = document.createElement(i === 4 ? "select" : "input");
          el.setAttribute("aria-label", title);
          if (i === 4)
            el.append(
              new Option("Choose", ""),
              new Option("Yes", "Yes"),
              new Option("No", "No"),
            );
          group.append(el);
        }
        document.querySelector("form").append(group);
      },
      step.map(([title]) => title),
    );
    await press("#advance");
    await panel
      .locator("#reply")
      .getByText(/suggestions/)
      .waitFor();
    await panel.locator("#selectAll").waitFor();
    await press("#selectAll");
    const personal = panel.locator("#fields input[data-individual]");
    assert.equal(await personal.count(), 5);
    assert.equal(
      await panel.locator("#fields input[data-individual]:checked").count(),
      0,
    );
    await personal.evaluateAll((items) =>
      items.forEach((item) => item.click()),
    );
    await press("#fill");
    await panel.getByText(/Review the form\./).waitFor();
    assert.equal(
      await form.inputValue(gh ? "#email" : "input[type=email]"),
      "asha@example.org",
    );
    const actual = await form
      .locator("#additional input,#additional select")
      .evaluateAll((items) => items.map((el) => el.value));
    assert.deepEqual(
      actual,
      step.map(([, value]) => value),
    );
    console.log(
      gh ? "Greenhouse fixture" : "Lever fixture",
      actual.length,
      "additional controls verified including dropdown,",
      actual.filter((_, i) => i !== 4).join("").length,
      "text characters",
    );
    // A subsequent native step includes only a select and a previously missing contact.
    await form.evaluate(() => {
      const original = document.querySelector("form");
      const first = document.createElement("div");
      first.hidden = true;
      first.id = "step1";
      first.append(...original.childNodes);
      original.append(first);
      original.insertAdjacentHTML(
        "beforeend",
        '<label>City<input id="city"></label><label>Country of residence<select id="country"><option value="">Choose</option><option>India</option></select></label>',
      );
    });
    await press("#scan");
    await panel.locator("#preview").waitFor();
    if (gh) {
      await panel
        .getByText("Add to profile", { exact: true })
        .evaluate((el) => el.click());
      await panel.waitForFunction(
        () => document.querySelector("#detail").value === "city",
      );
      await panel
        .locator("#detailValue")
        .evaluate((el) => (el.value = "Delhi"));
      await press("#saveDetail");
      await panel.getByText("Delhi", { exact: true }).waitFor();
    }
    await press("#selectAll");
    await press("#fill");
    await panel.getByText(/Review the form\./).waitFor();
    assert.equal(await form.inputValue("#city"), "Delhi");
    assert.equal(await form.inputValue("#country"), "India");
    await form.evaluate(() =>
      document
        .querySelector("form")
        .insertAdjacentHTML(
          "beforeend",
          '<label>Describe an outage<textarea id="incident"></textarea></label>',
        ),
    );
    if (gh) await press("#advance");
    else
      await panel.evaluate(() => {
        document.querySelector("#instruction").value = "Help me answer";
        document.querySelector("#ask").click();
      });
    const incident = panel
      .locator("#fields .card")
      .filter({ hasText: "Describe an outage" });
    if (gh) {
      await incident
        .getByText("I reverted the release.", { exact: true })
        .waitFor();
      assert.equal(await form.inputValue("#incident"), "");
      await incident.getByText("Prepare answer").evaluate((el) => el.click());
    }
    await panel
      .getByText("Use as draft", { exact: true })
      .evaluate((el) => el.click());
    assert.equal(
      await panel.inputValue("#response"),
      "I reverted the release.",
    );
    await press("#confirm");
    await press("#approve");
    await panel.waitForFunction(() => !document.querySelector("main").inert);
    await incident.getByText(/Approved answer/).waitFor();
    await incident.locator("input").evaluate((el) => el.click());
    await press("#fill");
    await panel.getByText(/Review the form\./).waitFor();
    assert.equal(await form.inputValue("#incident"), "I reverted the release.");
    console.log("Verified cross-job draft, approval and readback");
    await form.evaluate(
      () => (document.querySelector("#step1").hidden = false),
    );
    await panel.evaluate(() => {
      document.querySelector("#instruction").value = "review";
      document.querySelector("#ask").click();
    });
    await panel.getByText(/Resolve on the form/).waitFor();
    await form.fill(
      gh ? question : "textarea:not(#incident)",
      "Synthetic answer",
    );
    await panel.setInputFiles("#resume", {
      name: "sample.pdf",
      mimeType: "application/pdf",
      buffer: testResume,
    });
    await press("#attach");
    await panel.getByText(/selected on page/).waitFor();
    assert.equal(
      await form.evaluate(
        () => document.querySelector("input[type=file]").files[0].name,
      ),
      "sample.pdf",
    );
    await press("#reviewPage");
    await panel.locator("#summary").waitFor();
    await form.fill(
      gh ? question : "textarea:not(#incident)",
      "Updated synthetic answer",
    );
    await press("#reviewed");
    await panel
      .locator("#message")
      .getByText(/Form changed/)
      .waitFor();
    assert.equal(await panel.locator("#pendingReceipt").isVisible(), false);
    await press("#reviewPage");
    await panel.locator("#summary").waitFor();
    await panel.getByText("Resume · sample.pdf", { exact: true }).waitFor();
    if (gh)
      await panel.getByText("Cover letter · empty", { exact: true }).waitFor();
    if (process.env.PILOT_VISUAL && gh) {
      await panel.setViewportSize({ width: 410, height: 860 });
      await panel
        .locator("#summary")
        .screenshot({ path: "build/agent-review.png" });
    }
    if (gh) await press("#autoTrack");
    await press("#reviewed");
    await panel.locator("#pendingReceipt").waitFor();
    assert.equal(await form.evaluate(() => !!window.sent), false);
    await press("#record");
    await panel.getByText(/Confirm only/).waitFor();
    await form.getByRole("button", { name: "Submit" }).click();
    if (!gh) {
      await press("#receipt");
      await panel.getByText(/Confirmation heading found/).waitFor();
      await press("#received");
      await press("#record");
    }
    await panel.locator("#progress").getByText("Applied").waitFor();
    await panel
      .locator("#reply")
      .getByText(/Submission confirmation recorded/)
      .waitFor();
    const stored = await sw.evaluate(async () =>
      JSON.stringify((await chrome.storage.local.get("pilotTask")).pilotTask),
    );
    assert.doesNotMatch(
      stored,
      /asha@|reverted the release|sample\.pdf|Synthetic answer|Sample Lane/i,
    );
    console.log(
      "Goal verified through confirmed tracker update",
      gh ? "Greenhouse" : "Lever",
    );
    await form.close();
    await panel.evaluate(
      () => (document.querySelector("#discover").open = true),
    );
    await panel.click("#stopWatch");
  }
  assert.equal(await panel.locator("#jobs option").count(), 4);
  await panel.fill(
    "#pasted",
    "Backend Engineer at Sample Labs\nhttps://www.linkedin.com/jobs/search/?currentJobId=12345&tracking=remove\nRequired: Python",
  );
  await panel.click("#manual");
  assert.equal(
    await panel.inputValue("#source"),
    "https://www.linkedin.com/jobs/view/12345/",
  );
  assert.equal(await panel.inputValue("#company"), "Sample Labs");
  await panel.click("#saveJob");
  await panel.getByText(/Manual portal/).waitFor({ state: "attached" });
  assert.equal(await panel.locator("#scan").isVisible(), false);
  assert.equal(await panel.locator("#jobs option").count(), 5);
  for (const gh of [true, false]) {
    const link = gh
      ? "https://job-boards.greenhouse.test/sample/jobs/244"
      : "https://jobs.lever.test/sample/33333333-3333-4333-8333-333333333333";
    await browser.route(
      (url) => url.href.startsWith(link),
      (route) =>
        route.fulfill({
          contentType: "text/html",
          body: `
      <form onsubmit="event.preventDefault();window.submitted=true">
      <label>First name<input id="given"></label><label>Email<input type=email id="mail" onchange="if(!document.getElementById('late'))this.form.insertAdjacentHTML('beforeend','<label>City<input id=late></label>')"></label>
      <label>Phone<input type=tel id="tel"></label>
      <label>Current employer<input id="employer"></label>
      <label>Postal code<input id="postal" required></label>
      <label>Expected salary<input id="salary"></label>
      <label>Work authorization<input id="legal"></label>
      <label>Last name<input value="Existing" id="existing"></label>
      <label>Resume<input type=file id="resume"></label>
      <label>Why here?<textarea required></textarea></label>
      <button>Submit</button></form>`,
        }),
    );
    await panel.bringToFront();
    await panel.evaluate(
      () => (document.querySelector("#discover").open = true),
    );
    await panel.fill(
      "#pasted",
      "Backend Developer at Sample Labs\n" + link + "\nRequired: SQL",
    );
    await panel.click("#manual");
    await panel.setInputFiles("#quickFile", {
      name: "sample.pdf",
      mimeType: "application/pdf",
      buffer: testResume,
    });
    const opened = browser.waitForEvent("page", { timeout: 20000 });
    await panel.click("#prepare");
    const application = await opened;
    await panel
      .locator("#progress")
      .filter({ hasText: /routine fields verified/ })
      .waitFor({ timeout: 15000 })
      .catch(async (e) => {
        console.log(
          application.url(),
          await panel.locator("#message").textContent(),
          await panel.locator("#progress").textContent(),
        );
        throw e;
      });
    assert.equal(await application.inputValue("#given"), "Asha");
    assert.equal(await application.inputValue("#mail"), "asha@example.org");
    if (process.env.TEST_IMPORT)
      assert.equal(await application.inputValue("#tel"), "+1 202 555 0143");
    assert.equal(await application.inputValue("#late"), "Delhi");
    assert.equal(await application.inputValue("#employer"), "Example Labs");
    assert.equal(await application.inputValue("#existing"), "Existing");
    assert.equal(await application.inputValue("#salary"), "");
    assert.equal(await application.inputValue("#legal"), "");
    assert.equal(
      await application.evaluate(
        () => document.querySelector("#resume").files[0].name,
      ),
      "sample.pdf",
    );
    if (gh) {
      await panel
        .locator("#fields .card")
        .filter({ hasText: "Postal code" })
        .locator("button")
        .evaluate((el) => el.click());
      await panel.waitForFunction(
        () => document.querySelector("#detail").value === "postal code",
      );
      await panel
        .locator("#detailValue")
        .evaluate((el) => (el.value = "110001"));
      await press("#saveDetail");
      await panel
        .locator("#savedDetail")
        .filter({ hasText: /verified on this application/ })
        .waitFor();
    }
    assert.equal(await application.inputValue("#postal"), "110001");
    assert.doesNotMatch(
      await panel.locator("#progress").textContent(),
      /Needs you: Postal code/,
    );
    assert.equal(await application.evaluate(() => !!window.submitted), false);
    assert.equal(await panel.locator("#reviewed").isDisabled(), true);
    console.log(
      gh ? "Greenhouse" : "Lever",
      await panel.locator("#progress").textContent(),
      "postal code verified, no submit",
    );
    await application.close();
  }
  console.log(
    "Two simulated ATS journeys passed including discovery, review, upload and user-confirmed tracking",
  );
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
  await page.setContent(
    '<fieldset><legend>City</legend><input></fieldset><input aria-label="Email" aria-description="Reference email">',
  );
  assert.deepEqual(
    (await page.evaluate(formEngine, "scan")).controls.map((c) => c.field),
    ["city", ""],
  );
  await page.setContent(
    '<span id="who">First name</span><div role="group" aria-labelledby="who"><input></div><div role="group" aria-label="City"><input><input></div><span id="reason">Reference email</span><input type=email aria-describedby="reason">',
  );
  const grouped = await page.evaluate(formEngine, "scan");
  assert.deepEqual(
    grouped.controls.map((c) => c.field),
    ["first name", "", "", ""],
  );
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
        .locator("#reply")
        .innerText()
        .catch(() => ""),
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
