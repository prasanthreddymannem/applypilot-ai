import { chromium } from "playwright";
import { combined } from "./fictional-resumes.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const python =
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python";
const server = spawn(
  python,
  [
    "-u",
    "-c",
    `
import tempfile,uvicorn,bank,threading,sys
bank.ORIGIN="http://127.0.0.1:18766"
from pathlib import Path
from bank import create_app
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as temp:
    app=create_app(Path(temp))
    print(app.state.setup)
    server=uvicorn.Server(uvicorn.Config(app,host="127.0.0.1",port=18766))
    def shutdown():
        sys.stdin.read()
        server.should_exit=True
    threading.Thread(target=shutdown,daemon=True).start()
    server.run()
`,
  ],
  { stdio: ["pipe", "pipe", "pipe"] },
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
  page.setDefaultTimeout(12000);
  async function narrow(label) {
    await page.setViewportSize({ width: 360, height: 790 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert.equal(overflow, 0, label);
    if (process.env.PILOT_VISUAL)
      await page.screenshot({ path: "build/" + label + ".png" });
  }
  async function wide(label) {
    await page.setViewportSize({ width: 1340, height: 850 });
    if (process.env.PILOT_VISUAL)
      await page.screenshot({ path: "build/" + label + ".png" });
  }
  page.on("pageerror", console.error);
  await page.goto("http://127.0.0.1:18766");
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const fill = (label, value) => page.getByLabel(label).fill(value);
  await fill("Setup code", String(code).trim());
  await fill("Password", "fictional-only-passphrase");
  await click("Create profile");
  await page.getByText("Start with your resume").waitFor();
  await narrow("welcome-mobile");
  await click("Menu");
  await page.getByRole("button", { name: "Jobs", exact: true }).waitFor();
  await click("Menu");
  await wide("welcome");
  await fill("Message My Agent", "What is my status?");
  await click("Send message");
  await page.getByText(/0 saved, 0 in preparation/).waitFor();
  await fill("Message My Agent", "My notice period is 30 days");
  await click("Send message");
  await click("Confirm and save");
  await page.getByText("Saved your notice period in Profile.").waitFor();
  await fill("Message My Agent", "What is my notice period?");
  await click("Send message");
  await page
    .locator(".transcript .agentLine")
    .filter({ hasText: /notice period.*30 days/i })
    .last()
    .waitFor();
  await click("Undo last save");
  await page.getByText("Removed the last detail I saved.").waitFor();
  await click("Profile");
  await click("Import resume");
  await fill(
    "Paste your resume",
    "applicant@example.org\nSummary\nAn unmapped sentence\nSkills\nJava",
  );
  await click("Review text");
  await page.getByText(/No experience found/).waitFor({ timeout: 45000 });
  await page.getByText(/No education found/).waitFor();
  await page
    .locator(".unassigned")
    .getByText(/An unmapped sentence/)
    .waitFor();
  await page.getByRole("radio", { name: "No", exact: true }).waitFor();
  assert.ok(
    await page.getByRole("radio", { name: "No", exact: true }).isChecked(),
  );
  await click("Close");
  await click("Profile setup");
  await page
    .getByRole("textbox", { name: "city", exact: true })
    .fill("Bristol");
  await click("Review answers");
  await click("Confirm and save answers");
  await click("Undo last detail");
  await page.getByText("Last detail removed.").waitFor();
  await click("Interview");
  await page.getByLabel("Interview topic").selectOption("notice period");
  await fill("Your answer", "30 days");
  await click("Review answer");
  await page.getByText("30 days", { exact: true }).waitFor();
  await click("Confirm and save");
  await page.getByText(/Saved notice period/).waitFor();
  await narrow("profile-interview");
  await click("Undo last save");
  await page.getByText(/Last interview entry removed/).waitFor();
  await click("Gemini");
  await page.getByText(/test attempts today/).waitFor();
  await click("Close");
  await wide("welcome");
  if (process.env.TEST_IMPORT) {
    for (const kind of ["pdf", "docx"]) {
      const buffer = execFileSync(python, [
        "-c",
        `import sys; sys.path.insert(0,'tests'); from resumes import fixture; sys.stdout.buffer.write(fixture(1,'${kind}')[0])`,
      ]);
      await click("Import resume");
      await page.getByLabel(/Keep the original file/).check();
      const upload = page.locator("input[type=file]");
      await upload.setInputFiles({
        name: "broken." + kind,
        mimeType: "application/octet-stream",
        buffer: Buffer.from("broken"),
      });
      await page.getByText(/Unreadable file/).waitFor({ timeout: 55000 });
      await upload.setInputFiles({
        name: "example." + kind,
        mimeType: "application/octet-stream",
        buffer,
      });
      await page.getByText(/Full extracted text/).waitFor({ timeout: 55000 });
      await page.getByText("Experience · 1", { exact: true }).waitFor();
      await page.getByText("Education · 1", { exact: true }).waitFor();
      await page
        .locator(".suggestions")
        .getByRole("button", { name: /Skill.*Python/ })
        .click();
      if (kind === "pdf") {
        await fill("Details", "Python on a personal project");
        await click("Clear selection");
        await page.getByLabel("Include this item").check();
        await click("Approve and save all (1)");
        await page.getByText(/Imported 1/).waitFor();
        await page.getByText("Python", { exact: true }).click();
        await page.getByText("Python on a personal project").first().waitFor();
        assert.match(
          await page.locator("blockquote").first().innerText(),
          /Python/,
        );
        await click("Close");
      } else {
        await page
          .locator(".suggestions")
          .getByText(/Already saved/)
          .first()
          .waitFor();
        await click("Close");
        await page.getByText("Python", { exact: true }).click();
        page.once("dialog", (d) => d.accept());
        await click("Delete detail");
      }
    }
    await click("Profile setup");
    await click("Resumes");
    await page.getByText("example.pdf", { exact: true }).waitFor();
    await page.getByText("example.docx", { exact: true }).waitFor();
    assert.equal(await page.locator(".savedFile").count(), 2);
    await page.locator(".savedFile button").first().click();
    await click("Delete file");
    await page.locator(".savedFile").last().waitFor();
    await click("Close");
  }
  await click("Add detail");
  await fill("Skill name", "PostgreSQL");
  await fill("How you used", "Indexed slow queries");
  await fill("Source or", "Personal project notes");
  await click("Save detail");
  await click("Confirm detail");
  await click("Withdraw verification");
  await click("Edit");
  await fill("Skill name", "Postgres");
  await click("Save detail");
  await page.getByText("Version history").waitFor();
  assert.equal(await page.locator("details").count(), 4);
  await click("Close");
  await page.reload();
  await click("Profile");
  await page.getByText("Postgres", { exact: true }).waitFor();
  await click("Backup and restore");
  await fill("Password", "fictional-only-passphrase");
  const download = page.waitForEvent("download");
  await click("Export backup");
  assert.match((await download).suggestedFilename(), /json$/);
  await page.getByText("Postgres", { exact: true }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await click("Delete detail");
  await page.getByText("Start with your resume").waitFor();
  await click("Backup and restore");
  await fill("Password", "fictional-only-passphrase");
  await page
    .locator('input[type="file"]')
    .setInputFiles(await (await download).path());
  await click("Restore backup");
  await page.getByText("Restored 1 details.").waitFor();
  await page.getByText("Postgres", { exact: true }).click();
  await page.getByText("Version history").waitFor();
  assert.equal(await page.locator("details").count(), 4);
  await click("Close");
  await page.getByText("Postgres", { exact: true }).click();
  await click("Confirm detail");
  await page.getByText("Version history").waitFor();
  await page.getByRole("button", { name: "Withdraw verification" }).waitFor();
  await click("Close");
  await click("Jobs");
  await click("Add job");
  await fill(
    "Job description",
    "Company: Example\nRole: Software Engineer\nRequired: Postgres, Kubernetes\nPreferred: Java",
  );
  await click("Extract requirements");
  await page.getByText("Review job details").waitFor();
  await narrow("review-mobile");
  await wide("review");
  await click("Save and compare");
  await page.getByLabel("Used in application").first().check();
  await narrow("fit-mobile");
  await page.getByRole("button", { name: "All jobs" }).waitFor();
  await wide("fit");
  await click("Profile");
  await click("Jobs");
  assert.ok(await page.getByLabel("Used in application").first().isChecked());
  await click("Questions");
  await fill("Screening question", "Describe your Postgres work.");
  await click("Find evidence");
  await click("Insert exact excerpt");
  await click("Save draft");
  await page.getByText("Draft saved.").waitFor();
  await page.getByLabel("Suggest on similar").check();
  await page.getByLabel("I checked the facts").check();
  await click("Approve answer");
  await page.getByText("Approved for this question.").waitFor();
  await narrow("questions-mobile");
  await wide("questions");
  await click("Track");
  await page.getByLabel("I submitted").check();
  await fill("Resume filename", "backend-v2.pdf");
  await click("Insert approved answers");
  await page.getByText(/Review these answers/).waitFor();
  assert.match(
    await page.getByLabel("Final answers").inputValue(),
    /Indexed slow queries/,
  );
  await click("Save update");
  await page.getByText("Submission record").waitFor();
  await page.reload();
  await click("Jobs");
  await page.getByRole("button", { name: /Software Engineer/ }).click();
  await click("History");
  await page.getByText(/backend-v2/).waitFor();
  await page.getByText(/Answers · Describe your Postgres work/).waitFor();
  await click("All jobs");
  await click("Add job");
  await fill(
    "Job description",
    "Company: Another\nRole: Database Engineer\nRequired: PostgreSQL",
  );
  await click("Extract requirements");
  await click("Save and compare");
  await click("Questions");
  await fill("Screening question", "Describe your Postgres experience.");
  await click("Find evidence");
  await click("Use as draft");
  assert.equal(
    await page.getByLabel("Response", { exact: true }).inputValue(),
    "Indexed slow queries",
  );
  assert.equal(
    await page.getByRole("button", { name: "Copy", exact: true }).count(),
    0,
  );
  await click("Profile");
  await click("Import resume");
  await fill(
    "Paste your resume",
    [...combined, "Employment", "Uncertain Product | Fictional"].join("\n"),
  );
  await click("Review text");
  await page
    .getByText(/Excluded until reviewed/)
    .first()
    .waitFor({ timeout: 45000 });
  assert.equal(
    await page.getByLabel("Include Experience · Uncertain Product").isChecked(),
    false,
  );
  assert.equal(
    await page
      .getByRole("button", { name: /Approve and save all|Import approved/ })
      .count(),
    1,
  );
  await page.getByRole("button", { name: /Approve and save all/ }).click();
  await page.locator("dialog").waitFor({ state: "hidden" });
  await page.reload();
  const saved = await page.evaluate(async () =>
    Object.values(await (await fetch("/api/v1/evidence")).json()),
  );
  const jobs = saved.filter((r) => r.kind === "Experience");
  assert.deepEqual(
    jobs.map((r) => [r.title, r.context, r.city, r.start, r.end]),
    [["Software Engineer", "Pebble Wharf", "Cardiff", "2021-03", "Present"]],
  );
  assert.match(jobs[0].details, /Harbor Notes[\s\S]*PDF guides/);
  assert.equal(
    saved.filter(
      (r) =>
        r.kind === "Project" &&
        ["Orchard Atlas", "Lantern Ledger"].includes(r.title),
    ).length,
    2,
  );
  assert.equal(saved.filter((r) => r.kind === "Education").length, 1);
  assert.ok(
    saved.some(
      (r) =>
        r.kind === "Contact" && r.context === "City" && r.title === "Bristol",
    ),
  );
  assert.ok(
    saved
      .filter((r) => r.kind === "Skill")
      .every((r) => !r.title.includes(",") && !r.title.includes("://")),
  );
  console.log(
    "One-save resume verified after reload. Uncertain employment excluded.",
  );
  await click("Lock");
  await page.getByText("Welcome back").waitFor();
  console.log("Browser workflow passed");
} finally {
  server.stdin.end();
  await browser?.close();
}
