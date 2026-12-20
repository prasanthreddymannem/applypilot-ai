import {extract} from "../web/extract.ts";
import assert from "node:assert/strict";
function group(...text) {
 return extract(text.map((text,i)=>({text,where:"Page "+(i+1)})),"synthetic");
}
const records = group("Experience","Assistant System Engineer","TCS","Jan 2021 - Present","Maintained APIs","Improved dashboards","- Migrated reports during 2021 - 2022","Education","B.Tech","Example University","2016 - 2020","B.Tech | Example University | 2016 – 2020","Projects","Invoice project","Built APIs","Reduced manual review");
assert.deepEqual(records.map(r=>[r.title,r.context,r.start,r.end]),[["Assistant System Engineer","TCS","2021-01","Present"],["B.Tech","Example University","2016","2020"],["Invoice project","","",""]]);
assert.match(records[0].details,/Maintained APIs\nImproved dashboards\nMigrated/);
assert.match(records[2].details,/Reduced manual review/);
const header = "Developer | TCS | Jan 2020 - Dec 2022";
assert.equal(group("Education","B.Tech | Example","B.Tech | Example").length,1);
assert.deepEqual(group("Experience","Engineer","TCS","2020 - 2022","Engineer","TCS","2023 - Present").map(r=>r.start),["2020","2023"]);
const work=group("Work experience",header,"- Built APIs",header,"- Maintained billing","Senior Engineer | TCS | 01/2023 - Present");
assert.equal(work.length,2);
assert.match(work[0].excerpt,/Built APIs[\s\S]*Maintained billing/);
assert.equal(work[1].start,"2023-01");
assert.equal(group("Education","B.Tech | A | 2016 - 2020","M.Tech | A | 2021 - 2023").length,2);
console.log("Grouping, repeated headers, date protection, education and promotions passed");
const semantic = extract(["Career trajectory","Developer | Sample | 2020 - Present","Academic credentials","B.Tech","Example University","2016 - 2020"].map((text,i)=>({text,where:"Page 1", heading:["Experience",undefined,"Education",undefined,"Education"][i]})), "synthetic");
assert.deepEqual(semantic.map(r=>[r.kind,r.context]),[["Experience","Sample"],["Education","Example University"]]);
assert.deepEqual(group("W O R K   E X P E R I E N C E","Engineer | Example | 2022 - Present","EDUCATIONAL QUALIFICATIONS","B.Tech | College").map(r=>r.kind),["Experience","Education"]);

import { combined, several } from "./fictional-resumes.mjs";
import { reviewReason, skillShape } from "../web/extract.ts";
const parsed = group(...combined);
const roles = parsed.filter((r) => r.kind === "Experience");
assert.deepEqual(
  roles.map((r) => [r.context, r.title, r.city, r.start, r.end]),
  [["Pebble Wharf", "Software Engineer", "Cardiff", "2021-03", "Present"]],
);
assert.match(roles[0].details, /Harbor Notes[\s\S]*indexes\nPDF guides/);
assert.equal(
  parsed.find((r) => r.kind === "Contact" && r.context === "City").title,
  "Bristol",
);
const projects = parsed.filter((r) => r.kind === "Project");
assert.deepEqual(
  projects.map((r) => r.title),
  ["Orchard Atlas", "Lantern Ledger"],
);
assert.match(projects[0].details, /GPS coordinates/);
assert.match(projects[1].details, /volunteers and suppliers/);
assert.equal(parsed.filter((r) => r.kind === "Education").length, 1);
const skillNames = (items) =>
  items.filter((r) => r.kind === "Skill").map((r) => r.title);
assert.deepEqual(skillNames(parsed), [
  "Java",
  "Spring Boot",
  "PostgreSQL",
  "Python",
  "FastAPI",
  "React",
  "Node.js",
]);
const multi = group(...several);
assert.equal(multi.filter((r) => r.kind === "Project").length, 3);
assert.deepEqual(skillNames(multi), [
  "C#",
  ".NET",
  "Docker",
  "Java",
  "Python",
  "SQLite",
  "SQL",
  "Git",
]);
assert.ok(reviewReason(group("Employment", "Sample Product | Description")[0]));
assert.ok(reviewReason(group("Experience", "Engineer | Fictional")[0]));
assert.ok(reviewReason(group("Skills", "Uncertain Label")[0]));
for (const fragment of [
  "https://example.org",
  "using Java",
  "reports, tools",
  "and dashboards",
  "Built a website.",
])
  assert.ok(!skillShape(fragment));
console.log(
  "Nested product, job city, contact city, inline stacks, wrapped bullets and review flags passed",
);
