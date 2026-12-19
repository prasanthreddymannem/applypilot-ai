// Manual dry scan. No bank, login, extension credentials or writes.
import { chromium } from "playwright";
import { formEngine } from "../extension/detector.js";

const urls = [
  "https://job-boards.greenhouse.io/konovo/jobs/5153247008",
  "https://job-boards.greenhouse.io/truecaller/jobs/8497725",
  "https://job-boards.greenhouse.io/d3/jobs/4915295008",
  "https://jobs.lever.co/entrata/661bbcc5-3514-4ba3-b616-8838da6c53ec/apply",
  "https://jobs.lever.co/musixmatch/53ddd7af-a0f3-4499-9a97-31cddee0cfde/apply",
  "https://jobs.lever.co/megaport/49b7579a-729e-44a9-b6c2-e8b95847708d/apply",
  "https://visa.wd5.myworkdayjobs.com/Visa/job/Software-Engineer_REF089009W",
];
const browser = await chromium.launch({ channel: "chrome" });
console.log(browser.version());
try {
  for (const url of urls) {
    const page = await browser.newPage();
    try {
      const response = await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 18000,
      });
      if (!response.ok()) {
        console.log(url, response.status());
        continue;
      }
      await page
        .locator("input,textarea,select")
        .first()
        .waitFor({ state: "attached", timeout: 4000 })
        .catch(() => {});
      const report = await page.evaluate(formEngine, "scan");
      console.log(
        url,
        report.controls.length,
        report.controls
          .filter((c) => c.field)
          .map((c) => c.field + "=" + c.label.slice(0, 45)),
      );
    } catch (err) {
      console.log(url, err.message.split("\n")[0]);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
