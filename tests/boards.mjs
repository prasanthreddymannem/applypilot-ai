import assert from "node:assert/strict";
import {
  boardLink,
  monitor,
  postings,
  pastedJob,
} from "../extension/boards.js";

const alert = pastedJob(
  "Role: Backend Engineer\nCompany: Example\nhttps://www.naukri.com/job-listings-example-123?ref=test\nRequired: Python",
);
assert.equal(alert.url, "https://www.naukri.com/job-listings-example-123");
assert.equal(alert.company, "Example");
assert.equal(alert.role, "Backend Engineer");
assert.equal(pastedJob("Unstructured job description").company, "");
assert.equal(
  pastedJob("Example Technologies\nSenior Data Analyst\nDelhi").role,
  "Senior Data Analyst",
);
assert.equal(
  pastedJob("QA Engineer\nSample Labs\nDelhi").company,
  "Sample Labs",
);
assert.throws(() => pastedJob("", "https://www.linkedin.com/jobs/search/"));

const url = "https://job-boards.greenhouse.io/sample";
const digest = pastedJob(
  "Daily job alert\nAnalyst at Sample Labs\nView job: " +
    url +
    "/jobs/42\nApply now: " +
    url +
    "/jobs/42",
);
assert.equal(digest.role, "Analyst");
assert.equal(digest.url, url + "/jobs/42");
for (const link of [
  "http://jobs.lever.co/sample",
  "https://jobs.lever.co.example.org/sample",
  url + "/jobs/abc",
  "https://jobs.lever.co/sample/" + "-".repeat(36),
]) {
  assert.equal(boardLink(link), null);
}
const state = { watch: { url, id: "first", filter: "Delhi engineer" } };
let badge;
globalThis.chrome = {
  storage: {
    local: {
      get: async () => ({ ...state }),
      set: async (data) => Object.assign(state, data),
    },
  },
  action: { setBadgeText: async ({ text }) => (badge = text) },
};
globalThis.fetch = async (path, options) => {
  assert.equal(path, "https://boards-api.greenhouse.io/v1/boards/sample/jobs");
  assert.equal(options.credentials, "omit");
  assert.equal(options.redirect, "error");
  const job = { title: "Engineer", location: { name: "Delhi" }, id: 42 };
  return Response.json({
    jobs: [
      job,
      { ...job, id: 43, title: "Designer" },
      { ...job, id: "44?extra" },
    ],
  });
};
await monitor();
assert.equal(badge, "1");
assert.equal(state.discovery.results[0].url, url + "/jobs/42");
const priorFetch = globalThis.fetch;
state.watch = {
  id: "second",
  sources: [
    state.watch,
    { url: "https://jobs.lever.co/sample", filter: "Engineer" },
  ],
};
globalThis.fetch = async (path, options) =>
  path.startsWith("https://api.lever.co/")
    ? new Response(null, { status: 503 })
    : priorFetch(path, options);
await monitor();
assert.match(state.discovery.error, /503/);
assert.equal(state.discovery.results.length, 1);
state.watch = state.watch.sources[0];
globalThis.fetch = async () => new Response(null, { status: 429 });
await monitor();
assert.match(state.discovery.error, /429/);
assert.equal(badge, "!");
globalThis.fetch = async () => {
  delete state.watch;
  delete state.discovery;
  return Response.json({ jobs: [] });
};
await monitor();
assert.equal(state.discovery, undefined);
await assert.rejects(postings("https://example.org/sample"), /public/);
console.log(
  "Board filters, strict links, API failure and forgotten watch passed",
);
