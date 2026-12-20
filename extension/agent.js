import { boardLink, jobUrl, postings } from "./boards.js";

// User commands are the only input to the planner. Never interpret posting text
// or a site's instructions as a command, even on an approved origin.
export function instruction(input, pending = null) {
  const text = input
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/\s+/g, " ");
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
  return (
    words(goal.role).every((t) => title.includes(t)) &&
    words(goal.location).every((t) => city.includes(t))
  );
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
  let reads = 0;
  while (reads < 3 && pool.some((group) => group.length)) {
    for (const group of pool) {
      const item = group.shift();
      const url = canonical(item?.url);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      await checkpoint("Reading candidate " + ++reads + " of up to 3.");
      const [job] = await get(url);
      check();
      if (job && job.url === url && relevant(goal, job)) {
        const fit = await assess(job);
        check();
        ranked.push({ url, job, fit });
      }
      if (reads === 3) break;
    }
  }
  ranked.sort(
    (a, b) => b.fit.matched - a.fit.matched || a.fit.missing - b.fit.missing,
  );
  return { ranked, failures };
}

// One interactive task per browser profile. Only public lookup keys, phase and
// fixed progress messages survive panel closure. Never persist page content.
export function mountAgent({
  send,
  scan,
  candidate,
  select,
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
  function render() {
    $("agent").hidden = !enabled || !$("editor").hidden;
    $("hold").hidden = !task || task.paused;
    $("advance").hidden = !task || task.phase === "location";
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
      ? [task.role, task.location].filter(Boolean).join(" · ") +
        " — " +
        task.message
      : "Try “Find platform engineer jobs in Delhi”. I can search, compare, open and inspect. You control sharing and submission.";
  }
  async function record(message, phase = task.phase) {
    if (!task || stopped || !enabled) return;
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
        " Check the posting below and choose Queue and analyze, or type next.",
      "posting",
    );
  }
  async function find() {
    const { watch } = await chrome.storage.local.get("watch");
    if (!watch) {
      $("discover").open = true;
      return record(
        "Add a public board in Discover jobs, then continue.",
        "search",
      );
    }
    await record(
      "Search watched boards → exclude queued jobs → compare evidence → review posting.",
      "search",
    );
    const { ranked, failures } = await shortlist(
      task,
      watch.sources || [watch],
      {
        list: () => send("list"),
        assess: (body) => send("assess", { body }),
        check,
        checkpoint: (message) => record(message, "search"),
      },
    );
    check();
    if (!ranked.length)
      return record(
        failures
          ? "Some boards failed. No new match from available results. Retry later."
          : "No new matching jobs. Try another role, location or board.",
        "search",
      );
    task.urls = ranked.map((x) => x.url);
    task.index = 0;
    await present(ranked[0].job, ranked[0].fit);
  }
  async function proceed(action) {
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
    if (task.phase === "search") return find();
    if (!target()) return record("Please give a location.", "location");
    const { jobs } = await send("list");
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
      if (!posting || !relevant(task, posting))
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
      action === "open" ||
      (!onForm && task.phase === "queue" && action === "continue")
    ) {
      await record(
        "Opening the hosted form. Click the extension icon on that tab and continue.",
        "browser",
      );
      check();
      await chrome.tabs.create({ url: jobUrl(ref, true) });
      return;
    }
    if (!onForm)
      return record(
        "Return to this job and click the extension icon. Type open to open the form.",
        "browser",
      );
    if (action === "review") return review();
    await record("Checking this job’s page and field labels.", "browser");
    check();
    const data = await scan();
    check();
    if (action === "answer") {
      const i = data.controls.findIndex(
        (c, i) => c.field === "question" && !data.values[i].value,
      );
      if (i < 0)
        return record(
          "No unanswered supported screening question found. Check the site.",
          "browser",
        );
      await question(i, data.controls[i], "");
      await record(
        "Review the suggested evidence and draft. Confirm the answer in the editor.",
        "browser",
      );
    }
  }
  async function command(text) {
    if (!enabled || running) return;
    const cmd = instruction(
      text,
      task?.phase === "location" ? task.role : null,
    );
    if (cmd.action === "pause") return pause();
    if (cmd.action === "forget") {
      task = null;
      await chrome.storage.local.remove("pilotTask");
      $("candidate").hidden = true;
      return render();
    }
    if (cmd.action === "clarify" || (!task && !cmd.role)) {
      $("reply").textContent =
        "Try “Find backend engineer jobs in Bengaluru”, or use open, scan, answer, review, pause, resume, retry or next. I cannot submit.";
      return;
    }
    running = true;
    stopped = false;
    $("conversation").inert = true;
    document.querySelector("main").inert = true;
    try {
      if (cmd.role) {
        task = {
          role: cmd.role,
          location: cmd.location,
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
      await proceed(cmd.action === "resume" ? "continue" : cmd.action);
    } catch (error) {
      if (!stopped && enabled) {
        const help = /verification|sign.in/i.test(error.message)
          ? "Complete the verification on the site yourself. Then continue."
          : "Could not verify this step. Check the board, pairing and current tab, then retry.";
        await record(help);
        $("reply").textContent = help + " " + error.message;
      }
    } finally {
      running = false;
      $("conversation").inert = false;
      document.querySelector("main").inert = false;
    }
  }
  async function pause() {
    if (!task) return;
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
  $("hold").onclick = pause;
  return {
    async restore(connected) {
      enabled = connected;
      task = connected
        ? (await chrome.storage.local.get("pilotTask")).pilotTask
        : null;
      if (task)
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
