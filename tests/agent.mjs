import assert from "node:assert/strict";
import { instruction, relevant, shortlist } from "../extension/agent.js";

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
