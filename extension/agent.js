import { boardLink, jobUrl, postings } from "./boards.js";
import { registry, route, afterObservation } from "./tools.js";

// User commands are the only input to the planner. Never interpret posting text
// or a site's instructions as a command, even on an approved origin.
export function instruction(input, pending = null) {
  let text = input
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ");
  text = text
    .replace(/^(?:can|could|would) you (?:please )?|^please /, "")
    .replace(
      /^(?:i'm|i am) (?:looking|searching) for |^i(?:'d like| want| need) |^shortlist |^help me find /,
      "find ",
    )
    .replace(/\b(?:vacancies|openings|positions)\b/g, "jobs")
    .replace(/ (?:near|around|based in) /g, " in ")
    .replace(
      /^(?:find|show me) (.+?) (?:jobs|roles) (?:using|with) ([\w+#.]+) in (.+)$/,
      "find $1 jobs in $3 with $2",
    );
  if (
    [
      "answer",
      "prepare answers",
      "help me answer",
      "prepare screening answers",
    ].includes(text)
  )
    return { action: "answer" };
  if (
    [
      "pause",
      "resume",
      "continue",
      "next",
      "forget",
      "retry",
      "scan",
      "open",
      "review",
    ].includes(text)
  )
    return { action: text };
  const place = /^[\p{L}][\p{L} .'-]{1,45}$/u;
  if (
    pending &&
    place.test(text) &&
    text.split(" ").length <= 4 &&
    !/\b(find|apply|submit|send|and|or|skip|not|except)\b/.test(text)
  )
    return {
      action: "find",
      role: pending,
      location: text.replace(/^in /, ""),
    };
  const preferences = {};
  text = text.replace(/\bhyd\b/g, "hyderabad").replace(/\bblr\b/g, "bengaluru");
  if (
    !/^(?:find|show me|search for|look for) /.test(text) &&
    /\b(?:jobs|roles) in /.test(text)
  )
    text = "find " + text;
  const floor = text.match(
    /[, ]+(?:minimum|min|nothing below|at least)\s+(\d{1,3}(?:\.\d{1,2})?)\s*lpa$/,
  );
  if (floor) {
    preferences.minimum = Number(floor[1]);
    text = text.slice(0, floor.index);
  }
  const exclusions = text.match(
    /[, ]+(?:but )?(?:exclude|skip|avoid|no|excluding) (senior|junior|internship|management)(?: roles| jobs)?$/,
  );
  if (exclusions) {
    preferences.exclude = exclusions[1];
    text = text.slice(0, exclusions.index);
  }
  const skill = text.match(/ (?:with|using|requiring) ([\w+#.]{1,30})$/);
  if (skill) {
    preferences.skill = skill[1];
    text = text.slice(0, skill.index);
  }
  const mode = text.match(/^find (remote|hybrid|on-site) /);
  if (mode) {
    preferences.mode = mode[1];
    text = text.replace(mode[0], "find ");
  }
  text = text.replace(/^find (.+?) in (.+)$/, (s, role, loc) =>
    /\b(jobs|roles)\b/.test(role) ? s : "find " + role + " jobs in " + loc,
  );
  if (
    mode?.[1] === "remote" &&
    !text.includes(" in ") &&
    / (jobs|roles)$/.test(text)
  )
    text += " in remote";
  const match = text.match(
    /^(?:please )?(?:find|look for|search for|show me)(?: me)? (?:relevant )?([\p{L}0-9.+# -]{2,60}?) (?:jobs|roles|positions|openings)(?: in ([\p{L} .'-]+?))?(?: and prepare (?:my |the )?applications?)?$/u,
  );
  if (
    !match ||
    /\b(and|or|not|except|without|submit|apply|send|excluding|only|avoid)\b/.test(
      match[1] + " " + (match[2] || ""),
    ) ||
    (match[2] && !place.test(match[2]))
  )
    return { action: "clarify" };
  return {
    action: match[2] ? "find" : "location",
    role: match[1],
    location: match[2] || "",
    ...preferences,
  };
}

const words = (text) =>
  text
    .toLowerCase()
    .replace(/\bback[- ]end\b/g, "backend")
    .replace(/\bfront[- ]end\b/g, "frontend")
    .replace(/\bbangalore\b/g, "bengaluru")
    .replace(/\bengineering\b/g, "engineer")
    .split(/[^\p{L}\d+#.]+/u)
    .filter(Boolean);
export function relevant(goal, item) {
  const title = words(item.role),
    city = words(item.location || "");
  const excluded = {
    senior: /\b(senior|sr|lead|staff|principal|director|manager)\b/,
    junior: /\b(junior|jr|entry|graduate|intern)\b/,
    internship: /\bintern(ship)?\b/,
    management: /\b(manager|director|head)\b/,
  };
  if (excluded[goal.exclude]?.test(title.join(" "))) return false;
  return (
    words(goal.role).every((t) => title.includes(t)) &&
    words(goal.location).every(
      (t) => city.includes(t) || (t === "remote" && title.includes(t)),
    )
  );
}
export function payStatus(goal, job) {
  const bands = [
    ...(job.posting || "")
      .toLowerCase()
      .matchAll(
        /\b(?:salary|compensation|ctc|pay)\s*[:\-]?\s*(?:₹|inr|rs\.?)?\s*(\d{1,3}(?:\.\d+)?)\s*(?:(?:-|\u2013|to)\s*(\d{1,3}(?:\.\d+)?)\s*)?lpa\b/g,
      ),
  ];
  if (!bands.length || bands.some((m) => m[2] && +m[2] < +m[1]))
    return "unknown";
  if (!goal.minimum) return "listed";
  if (bands.every((m) => Number(m[2] || m[1]) < goal.minimum)) return "below";
  return bands.every((m) => +m[1] >= goal.minimum) ? "meets" : "overlap";
}
export function rationale(goal, job, fit) {
  const pay = payStatus(goal, job);
  return [
    ...(goal.minimum
      ? [
          {
            unknown: "Pay unknown",
            meets: "Pay meets minimum",
            overlap: "Pay range overlaps minimum",
            below: "Below minimum",
          }[pay],
        ]
      : []),
    ...(fit.preferences || []),
    ...(fit.checks || []),
  ];
}
export function constraints(goal, job, fit) {
  const body = [job.role, job.location, job.posting]
    .join(" ")
    .toLowerCase()
    .replace(/on[ -]site/g, "onsite");
  if (goal.skill && !words(body).includes(goal.skill)) return false;
  if (payStatus(goal, job) === "below") return false;
  if (
    goal.mode &&
    (!words(body).includes(goal.mode.replace("-", "")) ||
      (goal.mode === "remote" &&
        /\b(no remote|not remote|hybrid|onsite only|remote (?:is )?not)\b/.test(
          body,
        )))
  )
    return false;
  return !fit.gaps?.length;
}
export function canonical(url) {
  const ref = boardLink(url || "");
  return ref?.id ? jobUrl(ref) : "";
}

// At most one retry per transient public read. Never retry queue writes,
// verification challenges, rate limits, browser actions or submissions.
export async function shortlist(goal, sources, tools) {
  const { checkpoint, check, assess, list, read = postings } = tools;
  const queue = await list();
  const seen = new Set(queue.jobs.map((j) => canonical(j.url)));
  const pool = [];
  let failures = 0;
  async function get(url) {
    for (let pass = 0; pass < 2; pass++) {
      check();
      try {
        return await read(url);
      } catch (e) {
        check();
        if (
          pass ||
          !(
            e instanceof TypeError ||
            e.name === "TimeoutError" ||
            /^Board returned 5\d\d\b/.test(e.message)
          )
        ) {
          failures++;
          await checkpoint("Board unavailable. Skipped this read.");
          return [];
        }
        await checkpoint("Temporary read error. Retrying once.");
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
  }
  for (const source of sources.slice(0, 5)) {
    await checkpoint(
      "Searching board " +
        (pool.length + 1) +
        " of " +
        Math.min(5, sources.length) +
        ".",
    );
    const jobs = await get(source.url);
    check();
    pool.push(jobs.filter((j) => relevant(goal, j)));
  }
  // Round robin avoids one prolific board taking every slot.
  const ranked = [];
  let reads = 0,
    excluded = 0;
  while (reads < 6 && pool.some((group) => group.length)) {
    for (const group of pool) {
      const item = group.shift();
      const url = canonical(item?.url);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      await checkpoint("Reading candidate " + ++reads + " of up to 6.");
      const [job] = await get(url);
      check();
      if (job && job.url === url && relevant(goal, job)) {
        const fit = await assess(job);
        check();
        if (constraints(goal, job, fit)) ranked.push({ url, job, fit });
        else {
          excluded++;
          await checkpoint(
            "Skipped a preference or documented experience mismatch.",
          );
        }
      }
      if (reads === 6) break;
    }
  }
  await checkpoint(
    "Ranking " +
      ranked.length +
      " eligible listings by confirmed requirements, work preferences and known pay.",
  );
  check();
  const payRank = (j) =>
    goal.minimum
      ? ({ meets: 0, overlap: 1, unknown: 2 }[payStatus(goal, j.job)] ?? 3)
      : 0;
  ranked.sort(
    (a, b) =>
      (a.fit.conflicts || 0) - (b.fit.conflicts || 0) ||
      (a.fit.checks?.length || 0) - (b.fit.checks?.length || 0) ||
      b.fit.matched - a.fit.matched ||
      payRank(a) - payRank(b) ||
      (b.fit.preferenceHits || 0) - (a.fit.preferenceHits || 0) ||
      a.fit.missing - b.fit.missing,
  );
  return { ranked: ranked.slice(0, 3), failures, excluded };
}

export async function fingerprint(job) {
  const data = new TextEncoder().encode(
    JSON.stringify([job.url, job.company, job.role, job.location, job.posting]),
  );
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
  ).join(".");
}

// A saved URL is only a lookup key. Refresh the public listing before
// approval and require the same content, queue revision and status at use.
export async function savedBatch(send, read = postings, ids = []) {
  const { jobs } = await send("list");
  const batch = [];
  const seen = new Set();
  for (const saved of jobs) {
    if (ids.length && !ids.includes(saved.id)) continue;
    const url = canonical(saved.url);
    if (
      !url ||
      saved.reviewed ||
      saved.state !== "Saved" ||
      (saved.revision !== 1 && !saved.draftOnly) ||
      seen.has(url)
    )
      continue;
    if (jobs.some((j) => j.id !== saved.id && canonical(j.url) === url))
      continue;
    if (seen.size >= 6 || batch.length >= 3) break;
    seen.add(url);
    try {
      const [job] = await read(url);
      if (
        !job ||
        job.url !== url ||
        !saved.label.toLowerCase().endsWith(" · " + job.role.toLowerCase())
      )
        continue;
      const fit = await send("assess", { body: job });
      if (fit.gaps?.length) continue;
      batch.push({
        url,
        label: [job.company, job.role, job.location]
          .filter(Boolean)
          .join(" / ")
          .slice(0, 200),
        fit: [
          fit.matched + " matched",
          fit.missing + " missing",
          ...rationale({}, job, fit),
        ].join(", "),
        digest: await fingerprint(job),
        saved: saved.id,
        revision: saved.revision,
      });
    } catch {
      continue;
    }
  }
  return {
    role: "Saved applications",
    fromQueue: true,
    phase: "queue",
    index: 0,
    urls: batch.map((b) => b.url),
    events: [],
    batch,
  };
}

export function taskReport(task, running) {
  const remaining = () => task?.batch?.filter((x) => !x.state) || [];
  const target = () => task?.urls?.[task.index];
  return {
    phase: task?.phase || "idle",
    busy: running,
    paused: !!task?.paused,
    candidates: remaining().length,
    reviews: (task?.batch || [])
      .filter(
        (x) =>
          x.state &&
          (!running ||
            x.url !== target() ||
            !x.state.startsWith("Interrupted.")),
      )
      .map((x) => ({ id: x.id || "", label: x.label, step: x.state })),
    count: task?.urls?.length || 0,
    label: task?.label || "",
    goal: task
      ? [
          task.mode,
          task.role,
          task.location && "in " + task.location,
          task.skill && "with " + task.skill,
          task.exclude && "exclude " + task.exclude,
          task.minimum && "minimum " + task.minimum + " LPA",
        ]
          .filter(Boolean)
          .join(" ")
      : "",
    events: task?.events || [],
    message: task?.message || "",
  };
}
// One interactive task per browser profile. Only public lookup keys, phase and
// fixed progress messages survive panel closure. Never persist page content.
export function mountAgent({
  send,
  scan,
  candidate,
  select,
  backgroundRequest,
  validateResume,
  review,
  question,
  current,
}) {
  const $ = (id) => document.getElementById(id);
  let task,
    running = false,
    stopped = false,
    enabled = false;
  const target = () => task?.urls?.[task.index];
  const matches = () => !!target() && target() === canonical(current()?.url);
  let observation;
  const invoke = registry({
    discover: find,
    track: () => send("list"),
    profile: () => {
      if ($("profile").hidden) throw Error("Pair with profile access first.");
      $("profile").open = true;
      $("profile").scrollIntoView();
    },
    ask: () => {
      $("reply").textContent =
        "Please clarify the role and city or ask me to inspect, prepare an answer or review. You handle sign-in and submission.";
    },
    observe: scan,
    review,
    screen: ({ index }) => {
      if (observation?.controls[index]?.field !== "question")
        throw Error("Scan again before choosing a question.");
      return question(
        index,
        observation.controls[index],
        observation.values[index].value || "",
      );
    },
    navigate: async () => {
      const ref = boardLink(target());
      if (
        !matches() ||
        !ref?.id ||
        !["Saved", "Preparing"].includes(current()?.state)
      )
        throw Error("Recheck the queue before opening a form.");
      const tab = await chrome.tabs.create({ url: jobUrl(ref, true) });
      if (!tab?.id) throw Error("Tab did not open.");
      const destination = tab.pendingUrl || tab.url;
      if (
        destination &&
        destination !== "about:blank" &&
        canonical(destination) !== target()
      )
        return record(
          "Unexpected destination. Check the tab manually.",
          "browser",
        );
    },
  });
  function remaining() {
    return (task?.batch || []).filter((item) => !item.state);
  }
  function renderBatch() {
    const list = remaining();
    $("batch").hidden = running || !list.length || !enabled;
    $("batchJobs").replaceChildren();
    if (!running) $("reuseBatch").checked = false;
    for (const item of list) {
      const row = document.createElement("p");
      row.textContent = item.label + " · " + item.url + " · " + item.fit;
      const skip = document.createElement("button");
      skip.type = "button";
      skip.className = "link";
      skip.textContent = "Skip this job";
      skip.onclick = async () => {
        if (running) return;
        task.batch = task.batch.filter((b) => b.url !== item.url);
        stopped = false;
        await record("Removed one job from this batch. Nothing was submitted.");
      };
      row.append(skip);
      $("batchJobs").append(row);
    }
  }
  async function runBatch() {
    if (!enabled || running || !remaining().length) return;
    const selected = remaining();
    const run = task;
    const file = $("batchFile").files[0];
    running = true;
    stopped = false;
    $("batchStart").disabled = true;
    $("conversation").inert = document.querySelector("main").inert = true;
    try {
      if (file) validateResume(file);
      if (
        !(await chrome.permissions.request({
          origins: [
            ...new Set(selected.map((item) => new URL(item.url).origin + "/*")),
          ],
        }))
      )
        throw Error("Approve site access to prepare the listed applications.");
      check();
      if (task !== run) return;
      task.paused = false;
      renderBatch();
      await background("batch", file);
    } catch (error) {
      if (!stopped && task)
        await record(
          "Check the resume, permissions and connection. Approve remaining jobs in Chrome.",
          "blocked",
        );
    } finally {
      running = false;
      $("batchFile").value = "";
      $("batchStart").disabled = false;
      $("conversation").inert = document.querySelector("main").inert = false;
      render();
    }
  }
  async function stageSaved(ids = []) {
    if (!enabled || running) return;
    if (
      task &&
      !["done", "idle"].includes(task.phase) &&
      !confirm(
        "Replace the current search with a preview of your saved applications?",
      )
    )
      return;
    running = true;
    stopped = false;
    $("reply").textContent = "Rechecking up to six saved postings…";
    try {
      const proposed = await savedBatch(send, postings, ids);
      if (!enabled || stopped) return;
      if (!proposed.batch.length) {
        $("reply").textContent =
          "No new matching saved jobs. Check the queue for changed, blocked or previously prepared forms.";
        return $("reply").textContent;
      }
      task = proposed;
      $("batchFile").value = "";
      $("candidate").hidden = true;
      running = false;
      await record(
        "Review these saved jobs and approve preparation once. You submit each form.",
      );
      $("batch").scrollIntoView();
      return task.message;
    } finally {
      running = false;
      renderBatch();
    }
  }
  $("savedBatch").onclick = () =>
    stageSaved().catch(() => {
      $("reply").textContent = "Reconnect the queue and try again.";
    });
  $("batchStart").onclick = runBatch;
  function render() {
    renderBatch();
    $("searchPage").hidden = $("followGoal").hidden =
      running || !task?.location || !!task?.direct;
    $("agent").hidden = !enabled || !$("editor").hidden;
    $("hold").hidden = !task || task.paused;
    $("advance").hidden =
      !task || task.phase === "location" || !!task.fromQueue;
    $("advance").textContent = task?.paused
      ? "Resume"
      : task?.phase === "done"
        ? "Next"
        : task?.phase === "queue"
          ? "Open form"
          : "Continue";
    $("events").replaceChildren();
    for (const line of task?.events || []) {
      const item = document.createElement("li");
      item.textContent = line;
      $("events").append(item);
    }
    $("reply").textContent = task
      ? [
          task.role,
          task.location,
          task.mode,
          task.skill,
          task.minimum && "minimum " + task.minimum + " LPA",
          task.exclude && "exclude " + task.exclude,
        ]
          .filter(Boolean)
          .join(" · ") +
        " — " +
        task.message
      : "Try “Find platform engineer jobs in Delhi”. I can search, compare, open and inspect. You control sharing and submission.";
  }
  async function record(message, phase = task.phase) {
    if (!task || stopped || !enabled) return;
    task.completedByWorker = false;
    task.phase = phase;
    task.message = message;
    task.events = [
      ...task.events,
      new Date().toLocaleTimeString() + " · " + message,
    ].slice(-16);
    render();
    await chrome.storage.local.set({ pilotTask: task });
  }
  function check() {
    if (stopped || !enabled || !task) throw Error("Paused");
  }
  async function present(job, fit) {
    check();
    if (!task.direct && !constraints(task, job, fit)) {
      $("candidate").hidden = true;
      return record(
        "The listing no longer meets the goal. Type next.",
        "posting",
      );
    }
    task.label = [job.company, job.role, job.location]
      .filter(Boolean)
      .join(" · ")
      .slice(0, 395);
    candidate(job);
    const uncertain = fit.total - fit.matched - fit.related - fit.missing;
    const counts = fit.total
      ? fit.matched +
        " matched, " +
        fit.related +
        " related, " +
        fit.missing +
        " missing, " +
        uncertain +
        " to confirm."
      : "No requirements detected.";
    await record(
      "Posting " +
        (task.index + 1) +
        " of " +
        task.urls.length +
        ". " +
        counts +
        (rationale(task, job, fit).length
          ? " " + rationale(task, job, fit).join(". ") + "."
          : "") +
        " Check the posting below and choose Queue and analyze, or type next.",
      "posting",
    );
  }
  let delegated = false;
  async function background(kind, file) {
    delegated = true;
    try {
      const result = await backgroundRequest(kind, task, file);
      task = result.task;
      stopped = !task || !!task.paused;
      if (!stopped && result.first && task.phase === "posting") {
        await present(result.first.job, result.first.fit);
      }
      render();
    } finally {
      delegated = false;
    }
  }
  async function find() {
    return background("discover");
  }
  async function proceed(action) {
    if (task.fromQueue)
      return record(
        "Use the saved batch preview or open a saved job in the queue. Review each submission manually.",
      );
    if (task.phase === "receipt" && action === "next")
      return record(
        "Check the outstanding application receipt before moving on.",
        "receipt",
      );
    if (action === "next" || task.phase === "done") {
      $("candidate").hidden = true;
      if (!task.urls?.[task.index + 1])
        return record("End of shortlist. Enter a new search.", "done");
      task.index++;
      await record("Checking the next posting.", "posting");
    }
    if (task.phase === "search") {
      if (!["find", "continue", "retry"].includes(action)) return invoke("ask");
      return invoke("discover");
    }
    if (!target()) return record("Please give a location.", "location");
    const { jobs } = await invoke("track");
    check();
    const job = jobs.find((j) => canonical(j.url) === target());
    if (!job) {
      if (task.phase !== "posting")
        return record(
          "Queue entry unavailable. Check your workspace before starting again.",
          "blocked",
        );
      const [posting] = await postings(target());
      check();
      if (!posting || (!task.direct && !relevant(task, posting)))
        return record("Listing changed or closed. Type next.", "posting");
      return present(posting, await send("assess", { body: posting }));
    }
    $("candidate").hidden = true;
    if (current()?.id !== job.id || current()?.state !== job.state)
      await select(job.id);
    check();
    if (
      !matches() ||
      current()?.id !== job.id ||
      current()?.state !== job.state
    )
      throw Error("Job changed");
    if (job.state === "Awaiting receipt")
      return record(
        "Verify the receipt below. Do not submit again.",
        "receipt",
      );
    if (job.state === "Paused")
      return record("Resume this job in the queue first.", "queue");
    if (!["Saved", "Preparing"].includes(job.state))
      return record("This job is already tracked. Choose next.", "done");
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    check();
    const ref = boardLink(target());
    const onForm =
      canonical(tab?.url) === target() &&
      (ref.portal !== "lever" || /\/apply\/?$/.test(new URL(tab.url).pathname));
    if (
      (!onForm && action === "open") ||
      (!onForm && task.phase === "queue" && action === "continue")
    ) {
      await record(
        "Opening the hosted form. Click the extension icon on that tab and continue.",
        "browser",
      );
      check();
      await invoke("navigate");
      return;
    }
    if (!onForm)
      return record(
        "Return to this job and click the extension icon. Type open to open the form.",
        "browser",
      );
    if (action === "review") return invoke("review");
    await record("Checking this job’s page and field labels.", "browser");
    check();
    const data = await invoke("observe");
    check();
    observation = data;
    const follow = action === "continue" ? afterObservation(data) : "ask";
    if (follow === "review") return invoke("review");
    if (action === "answer" || follow === "screen") {
      let i = data.controls.findIndex(
        (c, i) => c.field === "question" && !data.values[i].value,
      );
      if (i < 0 && action === "answer") {
        i = data.controls.findIndex((c) => c.field === "question");
      }
      if (i < 0)
        return record(
          "No supported screening question found. Check the site.",
          "browser",
        );
      await invoke("screen", { index: i });
      await record(
        "Review the suggested evidence and draft. Confirm the answer in the editor.",
        "browser",
      );
    }
  }
  async function command(text) {
    if (!enabled || running) return;
    if (/^prepare (?:my )?saved (?:jobs|applications)$/i.test(text.trim()))
      return stageSaved();
    const url = canonical(text);
    const cmd = url
      ? { action: "find", role: "Linked job", direct: url }
      : instruction(text, task?.phase === "location" ? task.role : null);
    if (cmd.action === "pause") return pause();
    if (cmd.action === "forget") {
      task = null;
      await chrome.storage.local.remove("pilotTask");
      $("candidate").hidden = true;
      return render();
    }
    if (cmd.action === "clarify") {
      const tool = route(text);
      cmd.action =
        {
          profile: "profile",
          track: "track",
          screen: "answer",
          observe: "scan",
          navigate: "open",
          review: "review",
        }[tool] || "clarify";
    }
    if (
      cmd.action === "clarify" ||
      (!task && !cmd.role && !["track", "profile"].includes(cmd.action))
    )
      return invoke("ask");
    running = true;
    stopped = false;
    $("conversation").inert = true;
    document.querySelector("main").inert = true;
    try {
      if (cmd.action === "track") {
        const { jobs } = await invoke("track");
        $("reply").textContent =
          jobs.length +
          " jobs · " +
          jobs.filter((j) => j.state === "Awaiting receipt").length +
          " awaiting confirmation · " +
          jobs.filter((j) => j.state === "Applied").length +
          " tracked as applied.";
        $("queue").scrollIntoView();
        return;
      }
      if (cmd.action === "profile") return await invoke("profile");
      if (cmd.role) {
        $("batchFile").value = "";
        const prior =
          task?.phase === "location" && task.role === cmd.role ? task : {};
        task = {
          direct: cmd.direct,
          role: cmd.role,
          location: cmd.location,
          mode: cmd.mode || prior.mode,
          exclude: cmd.exclude || prior.exclude,
          skill: cmd.skill || prior.skill,
          minimum: cmd.minimum || prior.minimum,
          phase: "search",
          urls: [],
          index: 0,
          events: [],
        };
        $("candidate").hidden = true;
        if (cmd.action === "location")
          return await record(
            "Which location? Reply with a city or remote.",
            "location",
          );
      }
      if (task.paused && !["continue", "resume"].includes(cmd.action)) {
        $("reply").textContent = "Resume this task first.";
        return;
      }
      task.paused = false;
      if (
        task.batch?.some((item) => item.state) &&
        ["resume", "continue", "retry"].includes(cmd.action)
      )
        return await record(
          remaining().length
            ? "Approve remaining jobs in the Chrome panel."
            : "Review prepared jobs in Chrome.",
          "done",
        );
      await proceed(cmd.action === "resume" ? "continue" : cmd.action);
    } catch (error) {
      if (!stopped && enabled) {
        const help = /verification|sign.in/i.test(error.message)
          ? "Complete the verification on the site yourself. Then continue."
          : "Could not verify this step. Check the board, pairing and current tab, then retry.";
        if (task) await record(help);
        $("reply").textContent = help + " " + error.message;
      }
    } finally {
      running = false;
      render();
      $("conversation").inert = false;
      document.querySelector("main").inert = false;
    }
  }
  async function pause() {
    if (!task) return;
    if (delegated) {
      await send("interrupt", { mode: "pause" });
      return;
    }
    task.paused = true;
    const pending = record("Paused. Resume to recheck the current step.");
    stopped = true;
    await pending;
  }
  $("conversation").onsubmit = (e) => {
    e.preventDefault();
    const input = $("instruction");
    const text = input.value;
    input.value = "";
    void command(text);
  };
  $("advance").onclick = () => command("continue");
  $("suggest").onclick = async () => {
    const input = $("instruction").value.trim();
    const url = $("suggest").dataset.endpoint;
    if (!enabled || !input || running || !url) return;
    const state =
      task?.phase === "receipt"
        ? "uncertain receipt"
        : task?.phase === "queue"
          ? "saved"
          : task?.phase === "browser"
            ? "form"
            : "idle";
    if (
      !confirm(
        "Send only your typed instruction and the stage (“" +
          state +
          "”) to " +
          url +
          "? Do not include personal details. This only suggests a tool.",
      )
    )
      return;
    $("suggest").disabled = true;
    try {
      const proposal = await send("suggest", {
        body: { instruction: input, state, endpoint: url },
      });
      const hints = {
        discover: "Describe the role and location.",
        navigate: "Type open for the selected job.",
        observe: "Type scan.",
        screen: "Type answer.",
        profile: "Ask to see your profile.",
        track: "Ask for your application queue.",
        review: "Type review.",
        ask: "Clarify the request or complete the manual step.",
      };
      $("reply").textContent = Object.hasOwn(hints, proposal.tool)
        ? "Model suggestion · " + hints[proposal.tool]
        : "No valid model suggestion. Use Send for local routing.";
    } catch {
      $("reply").textContent = "Model unavailable. Use Send for local routing.";
    } finally {
      $("suggest").disabled = false;
    }
  };
  $("hold").onclick = pause;
  return {
    async searchSources(sources) {
      if (
        !enabled ||
        running ||
        !task?.location ||
        task.direct ||
        !sources.length
      )
        throw Error("Search for a role and location first.");
      running = true;
      stopped = false;
      $("candidate").hidden = true;
      $("batchFile").value = "";
      task = {
        ...task,
        sources,
        index: 0,
        urls: [],
        label: "",
        batch: [],
        paused: false,
        phase: "search",
      };
      try {
        await find();
      } finally {
        running = false;
        render();
      }
    },
    snapshot() {
      return taskReport(task, running);
    },
    async dispatch(action, text) {
      if (!enabled) throw Error("Reconnect the Chrome panel.");
      if (action === "stop") {
        if (delegated) {
          await send("interrupt", { mode: "stop" });
          return;
        }
        stopped = true;
        task = null;
        $("candidate").hidden = true;
        await chrome.storage.local.remove("pilotTask");
        render();
        return "Search stopped. Saved jobs and scheduled board checks are unchanged.";
      }
      if (action === "pause") {
        await pause();
        return;
      }
      if (running) throw Error("Wait for the current step.");
      if (action === "savedbatch")
        return stageSaved(text ? text.split(",") : []);
      if (action === "posting")
        return canonical(text)
          ? command(text)
          : "Paste a specific public Greenhouse or Lever posting link.";
      if (action === "search") {
        const cmd = instruction(
          text,
          task?.phase === "location" ? task.role : null,
        );
        if (!["find", "location"].includes(cmd.action))
          return "Which role and location should I search? Try Java jobs in Hyderabad, minimum 6 LPA.";
        return command(text);
      }
      if (!task) return "Tell me a role and location first.";
      if (action === "prepare") {
        if (!remaining().length) return "Search for new jobs first.";
        renderBatch();
        $("batch").scrollIntoView();
        return "Please check the listed employers in Chrome, select an optional resume and approve the batch once.";
      }
      if (action === "save") {
        if (task.phase !== "posting" || task.paused || !target())
          return "Choose a current posting first.";
        running = true;
        try {
          const [job] = await postings(target());
          check();
          if (
            !job ||
            job.url !== target() ||
            (!task.direct && !relevant(task, job)) ||
            !constraints(task, job, await send("assess", { body: job }))
          )
            return "The posting changed. Try the next match.";
          check();
          const saved = await send("capture", { body: job });
          check();
          await select(saved.id);
          $("candidate").hidden = true;
          return await record(
            "Saved and analyzed. Choose Open form to continue.",
            "queue",
          );
        } finally {
          running = false;
        }
      }
      if (["resume", "continue", "retry", "next", "open"].includes(action))
        return command(action);
      throw Error("Unsupported action.");
    },
    async restore(connected) {
      enabled = connected;
      task = connected
        ? (await chrome.storage.local.get("pilotTask")).pilotTask
        : null;
      if (task && !task.completedByWorker)
        task.message = task.paused
          ? "Paused. Resume to recheck."
          : task.phase === "location"
            ? "Which location?"
            : "Task restored. Continue to recheck the current step.";
      render();
    },
    async observe(message, phase) {
      if (enabled && matches() && !task.paused) await record(message, phase);
    },
  };
}
