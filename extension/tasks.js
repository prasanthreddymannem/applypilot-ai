import {
  canonical,
  fingerprint,
  constraints,
  relevant,
  shortlist,
  rationale,
} from "./agent.js";
import { boardLink, postings } from "./boards.js";

export const defaults = [
  "https://job-boards.greenhouse.io/stripe",
  "https://jobs.lever.co/veeva",
  "https://job-boards.greenhouse.io/databricks",
  "https://job-boards.greenhouse.io/grafanalabs",
  "https://job-boards.greenhouse.io/cloudflare",
].map((url) => ({ url, filter: "" }));

export async function discover(task, { check, record, send }) {
  const { watch } = await chrome.storage.local.get("watch");
  const sources = task.sources || (watch ? watch.sources || [watch] : defaults);
  await record(
    task.direct
      ? "Reading the linked posting."
      : "Checking public feeds and comparing new jobs with your profile.",
    "search",
  );
  let ranked = [],
    failures = 0,
    excluded = 0;
  if (task.direct) {
    const [job] = await postings(task.direct);
    if (!job || job.url !== task.direct) throw Error("Posting unavailable");
    const fit = await send("assess", { body: job });
    ranked.push({ job, url: job.url, fit });
    task.role = job.role.slice(0, 60);
    task.location = (job.location || "").slice(0, 85);
  } else {
    ({ ranked, failures, excluded } = await shortlist(task, sources, {
      list: () => send("list"),
      assess: (body) => send("assess", { body }),
      check,
      checkpoint: (message) => record(message, "search"),
    }));
  }
  check();
  if (!ranked.length) {
    await record(
      failures
        ? "Some feeds failed. Retry later."
        : excluded
          ? "No new matches after checking preferences and experience."
          : task.minimum
            ? "No matches after checking location, experience and published pay."
            : "No new matches. Try a broader role or location.",
      "search",
    );
    return {};
  }
  const batch = await Promise.all(
    ranked.map(async ({ job, url, fit }) => ({
      url,
      label: [job.company, job.role, job.location]
        .filter(Boolean)
        .join(" / ")
        .slice(0, 200),
      digest: await fingerprint(job),
      fit: [
        fit.matched + " matched",
        fit.missing + " missing",
        ...rationale(task, job, fit),
      ].join(", "),
    })),
  );
  check();
  task.batch = batch;
  task.urls = ranked.map((x) => x.url);
  task.index = 0;

  if (task.direct && ranked[0].fit.gaps?.length) task.batch = [];
  task.label = batch[0].label;
  await record(
    "Found " + ranked.length + " posting(s). Review the shortlist in Chrome.",
    "posting",
  );
  return { first: ranked[0] };
}
export async function executeBatch(
  task,
  { file, record, check, send, prepareBatch },
) {
  const selected = task.batch.filter((item) => !item.state);
  const invoke = () => send("list");
  for (const item of selected) {
    check();
    const url = item.url;
    task.index = task.urls.indexOf(url);
    task.label = item.label;
    await record("Rechecking the posting and your confirmed details.", "queue");
    try {
      const [job] = await postings(url);
      check();
      if (
        !job ||
        job.url !== url ||
        !["greenhouse", "lever"].includes(boardLink(url)?.portal) ||
        (await fingerprint(job)) !== item.digest ||
        (!task.direct && !task.fromQueue && !relevant(task, job))
      ) {
        item.state = "Posting changed or closed. Check the listing manually.";
      } else {
        const fit = await send("assess", { body: job });
        check();
        if (!constraints(task, job, fit)) {
          item.state = "No longer meets your filters. Skipped.";
        } else {
          const { jobs } = await invoke("track");
          check();
          const existing = jobs.filter((j) => canonical(j.url) === url);
          const queued = existing[0];
          if (
            task.fromQueue
              ? existing.length !== 1 ||
                queued.id !== item.saved ||
                queued.reviewed ||
                queued.state !== "Saved" ||
                queued.revision !== item.revision
              : existing.length > 0
          ) {
            item.state =
              "Queue changed or duplicate. Check the saved application.";
          } else {
            // Durable barrier before capture or field sharing. Recovery
            // never replays a write whose result was not observed.
            item.state =
              "Interrupted. Check Jobs and the form before continuing manually.";
            await record(
              task.fromQueue
                ? "Checking saved application."
                : "Saving this job before opening the form.",
              "queue",
            );
            check();
            const saved = task.fromQueue
              ? queued
              : await send("capture", { body: job });
            item.id = saved.id;
            check();
            await record("Saved. Checking the selected job.", "queue");
            check();
            const currentJob = await send("choose", { application: saved.id });
            check();
            if (
              canonical(currentJob.url) !== url ||
              currentJob.id !== saved.id ||
              (task.fromQueue && currentJob.revision !== item.revision) ||
              !["Saved", "Preparing"].includes(currentJob.state)
            )
              throw Error("Job changed");
            await record(
              "Opening the application and inspecting the page.",
              "browser",
            );
            check();
            const result = await prepareBatch({
              job: saved,
              file,
              check,
              notice: (text) => {
                task.message = text;
              },
            });
            check();
            item.state =
              result.filled +
              " fields verified. " +
              (result.unattached ? "Attach resume manually. " : "") +
              (result.waiting
                ? "Review a required screening answer in Chrome. "
                : "") +
              (result.missing
                ? "Please complete " +
                  result.missing +
                  " missing fields in Chrome." +
                  (result.fields.length
                    ? " Check " + result.fields.join(", ") + "."
                    : "")
                : "Please check the form and approve final review in Chrome. Only you can submit.");
          }
        }
      }
    } catch (error) {
      check();
      item.state = /verification|sign.in|captcha|login/i.test(error.message)
        ? "Please complete sign-in or verification in Chrome and check this job."
        : /reject|changed|replaced/i.test(error.message)
          ? "A value changed or the page replaced a field. Rescan in Chrome before sharing again."
          : "Could not verify this step. Check the form and Jobs manually. No automatic retry.";
    }
    check();
    item.state = item.state.slice(0, 200);
    await record(item.label.slice(0, 140) + " · " + item.state, "browser");
  }
  await record(
    "Batch finished. Review each open form in Chrome. Nothing was submitted.",
    "done",
  );
}
