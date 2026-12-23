import assert from "node:assert/strict";
import { instruction, relevant, shortlist } from "../extension/agent.js";
import { constraints } from "../extension/agent.js";
import { registry, afterObservation } from "../extension/tools.js";
import { preparePage } from "../extension/prepare.js";

import { permittedCompanyPage } from "../extension/boards.js";
const employer = "https://careers.example.org/job";
assert.ok(permittedCompanyPage(employer + "/form", employer));
assert.ok(
  !permittedCompanyPage("https://careers.example.org.other.org/", employer),
);
for (const url of [
  "https://www.linkedin.com/jobs",
  "https://naukri.com",
  "https://127.0.0.1",
  "http://example.org",
  "https://login.okta.com",
])
  assert.ok(!permittedCompanyPage(url));

for (const stop of [true, false]) {
  let reads = 0,
    writes = 0;
  const controls = [
    "city",
    "email",
    "expected salary",
    "question",
    "work authorization",
  ].map((field) => ({ field }));
  await assert.rejects(
    preparePage({
      check() {
        if (stop && reads) throw Error("Stopped");
      },
      notice() {},
      async scan() {
        reads++;
        return {
          controls,
          reasons: ["", "Existing value"],
          values: controls.map(() => ({ value: "sample" })),
        };
      },
      async write(indices) {
        writes++;
        assert.deepEqual(indices, [0]);
        return { results: ["Rejected"] };
      },
      attach: () => assert.fail("Unexpected resume disclosure"),
      review: () => assert.fail("Unexpected review"),
    }),
    stop ? /Stopped/ : /changed or rejected/,
  );
  assert.equal(writes, stop ? 0 : 1);
  assert.equal(reads, stop ? 1 : 2);
}

const flexible = instruction(
  "Could you shortlist hybrid backend roles around Pune with Java, exclude senior roles?",
);
assert.deepEqual(flexible, {
  action: "find",
  role: "backend",
  location: "pune",
  mode: "hybrid",
  skill: "java",
  exclude: "senior",
});
assert.equal(
  relevant(flexible, { role: "Senior Backend Engineer", location: "Pune" }),
  false,
);
assert.equal(
  constraints(flexible, { posting: "Hybrid JavaScript" }, {}),
  false,
);
assert.equal(constraints(flexible, { posting: "Hybrid Java" }, {}), true);
assert.equal(
  constraints(flexible, { posting: "Hybrid Java" }, { gaps: ["experience"] }),
  false,
);
const invoke = registry({ observe: () => true, fill: () => true });
assert.ok(await invoke("observe"));
for (const args of [
  ["submit"],
  ["constructor"],
  ["observe", { url: "other" }],
  ["fill", { indices: [0] }],
  ["fill", { indices: [1] }, [0]],
  ["fill", { indices: [-1] }, [-1]],
]) {
  await assert.rejects(invoke(...args));
}
assert.equal(
  afterObservation({
    controls: [{ field: "question" }],
    values: [{ value: "" }],
  }),
  "screen",
);
assert.equal(
  afterObservation({
    controls: [{ field: "" }],
    values: [{ value: "" }],
    reasons: ["Existing value or ambiguous group"],
  }),
  "review",
);

const goal = instruction(
  "Find relevant backend engineering jobs in Bengaluru and prepare my applications.",
);
assert.deepEqual(goal, {
  action: "find",
  role: "backend engineering",
  location: "bengaluru",
});
assert.equal(instruction("Find backend jobs").action, "location");
assert.equal(instruction("in Bengaluru", "backend").location, "bengaluru");
assert.equal(instruction("submit all applications").action, "clarify");
assert.equal(
  instruction("Find analyst jobs in Delhi and submit").action,
  "clarify",
);
assert.equal(
  relevant(goal, { role: "Front end Engineer", location: "Bangalore" }),
  false,
);
assert.equal(
  relevant(goal, { role: "Backend Engineer", location: "Mumbai" }),
  false,
);
const board = "https://job-boards.greenhouse.io/example";
const jobs = Array.from({ length: 6 }, (_, i) => ({
  role: "Senior back-end engineer",
  location: "Bangalore, India",
  url: board + "/jobs/" + i,
}));
const sources = [{ url: board }];
let reads = 0;
const tools = {
  check() {},
  checkpoint() {},
  list: async () => ({ jobs: [{ url: jobs[0].url + "#app" }] }),
  read: async (url) => {
    if (url === board) {
      if (!reads++) throw new TypeError("transient");
      return jobs;
    }
    return jobs.filter((j) => j.url === url);
  },
  assess: async (job) => ({
    matched: job.url.endsWith("2") ? 2 : 1,
    missing: 0,
  }),
};
const result = await shortlist(goal, sources, tools);
assert.equal(reads, 2);
assert.deepEqual(
  result.ranked.map((j) => j.url),
  [jobs[2].url, jobs[1].url, jobs[3].url],
);
for (const [status, count] of [
  [429, 1],
  [503, 2],
]) {
  let calls = 0;
  const failure = await shortlist(goal, sources, {
    ...tools,
    read: async () => {
      calls++;
      throw Error("Board returned " + status);
    },
  });
  assert.equal(calls, count);
  assert.equal(failure.failures, 1);
}
let paused = false;
await assert.rejects(
  shortlist(goal, sources, {
    ...tools,
    read: async () => {
      paused = true;
      return jobs;
    },
    check() {
      if (paused) throw Error("paused");
    },
  }),
  /paused/,
);
console.log(
  "Goal parsing, aliases, queue exclusion, ranking, retry bounds and pause passed",
);

const payGoal = instruction("Java jobs in Hyd, minimum 6 LPA");
assert.equal(payGoal.location, "hyderabad");
assert.equal(payGoal.minimum, 6);
for (const [posting, accepted] of [
  ["CTC: 6 - 9 LPA", true],
  ["Salary 5 to 10 LPA", true],
  ["Salary 4 to 5 LPA", false],
  ["Competitive compensation", true],
  ["Bonus 10 LPA", true],
]) {
  assert.equal(constraints(payGoal, { role: "Java", posting }, {}), accepted);
}

const rankedPay = await shortlist({ ...goal, minimum: 6 }, sources, {
  ...tools,
  read: async (url) =>
    url === board
      ? jobs
      : jobs
          .filter((j) => j.url === url)
          .map((j) => ({
            ...j,
            posting: j.url.endsWith("5") ? "Salary: 8 LPA" : "Pay negotiable",
          })),
  assess: async () => ({ matched: 2, missing: 0 }),
});
assert.equal(rankedPay.ranked[0].url, jobs[5].url);
assert.equal(rankedPay.ranked.length, 3);
console.log("Unknown pay retained and confirmed pay ranked first");

const { savedBatch } = await import("../extension/agent.js");
const queue = jobs.map((j, i) => ({
  ...j,
  id: String(i),
  label: "Example · " + j.role,
  revision: 1,
  state: "Saved",
}));
queue[0].state = "Applied";
queue[1].reviewed = true;
queue[2].revision = 2;
queue.push({ ...queue[3], id: "another" });
const preview = await savedBatch(
  async (action) => {
    if (action === "list") return { jobs: queue };
    assert.equal(action, "assess");
    return { matched: 1, missing: 0 };
  },
  async (url) =>
    jobs
      .filter((j) => j.url === url)
      .map((j) => ({
        ...j,
        posting: "Example public requirements",
        company: "Example",
      })),
);
assert.deepEqual(
  preview.batch.map((item) => item.saved),
  ["4", "5"],
);
console.log(
  "Saved batch skips submissions, earlier reviews, updates and duplicate URLs",
);

const { routineFields } = await import("../extension/prepare.js");
const savedExample = {
  controls: [{ field: "question", label: "Describe a technical challenge." }],
  values: [{ value: "I tested a change.", batchApproved: true }],
  reasons: [""],
};
assert.deepEqual(routineFields(savedExample, new Set()), []);
assert.deepEqual(routineFields(savedExample, new Set(), true), [0]);
assert.deepEqual(
  routineFields(
    savedExample,
    new Set(["question:Describe a technical challenge."]),
    true,
  ),
  [],
);
savedExample.values[0].batchApproved = false;
assert.deepEqual(routineFields(savedExample, new Set(), true), []);
