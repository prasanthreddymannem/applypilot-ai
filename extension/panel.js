import { boardLink, postings, monitor, jobUrl, pastedJob } from "./boards.js";
let active;
const $ = (id) => document.getElementById(id);
let preview, index, sources, limit;
let parentAnswer = null;
function message(text, error = false) {
  $("message").textContent = text;
  $("message").className = error ? "error" : "";
}
function node(parent, tag, text, cls = "") {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = cls;
  parent.append(el);
  return el;
}
async function send(action, extra = {}) {
  const value = await chrome.runtime.sendMessage({
    action,
    preview,
    application: active?.id,
    ...extra,
  });
  if (!value || value.error)
    throw Error(value?.error || "Extension unavailable.");
  return value;
}
async function run(fn) {
  message("Working locally…");
  document.querySelector("main").inert = true;
  try {
    await fn();
    if ($("message").textContent === "Working locally…") message("");
  } catch (e) {
    message(e.message, true);
  } finally {
    document.querySelector("main").inert = false;
  }
}
function click(id, fn) {
  $(id).onclick = () => run(fn);
}
async function state() {
  const data = await send("state");
  $("setup").hidden = data.connected;
  $("connected").hidden = !data.connected;
  $("pending").hidden = $("connect").hidden = !data.pending;
  $("identifier").textContent = chrome.runtime.id;
  $("identifier").hidden = !data.pending;
  $("job").textContent = data.label || "";
  $("preview").hidden = true;
  active = null;
  $("queue").hidden = !(data.connected && data.queue);
  $("assist").hidden = false;
  $("pendingReceipt").hidden = $("finish").hidden = true;
  if (!$("queue").hidden) await refreshQueue();
}
let approvalTimer;
async function finishPairing() {
  clearTimeout(approvalTimer);
  await send("connect");
  await state();
}
function awaitApproval(deadline) {
  clearTimeout(approvalTimer);
  approvalTimer = setTimeout(async () => {
    if ($("pending").hidden) return;
    try {
      await finishPairing();
    } catch (error) {
      if (
        error.message.startsWith("Pairing unavailable") &&
        Date.now() < deadline
      )
        awaitApproval(deadline);
      else message(error.message, true);
    }
  }, 3000);
}
click("pair", async () => {
  clearTimeout(approvalTimer);
  await send("pair", { code: $("code").value.trim() });
  $("code").value = "";
  await state();
  awaitApproval(Date.now() + 60000);
});
click("connect", finishPairing);
click("disconnect", async () => {
  try {
    await send("disconnect");
  } finally {
    await state();
  }
});
function choices() {
  return [...document.querySelectorAll("#fields input:checked")].map((el) =>
    Number(el.value),
  );
}
function count() {
  const n = choices().length;
  $("fill").disabled = !n;
  $("fill").textContent = "Fill selected (" + n + ")";
}
async function scan(work = {}) {
  $("preview").hidden = true;
  const data = await send("scan", { work });
  preview = data.preview;
  $("site").textContent = data.site + " · Standard fields only";
  $("fields").replaceChildren();
  const sections = new Set(
    data.controls
      .filter((c) => c.field.startsWith("work."))
      .map((c) => c.section),
  );
  for (const section of sections) {
    const label = node($("fields"), "label", section, "card");
    const select = node(label, "select", "");
    node(select, "option", "Choose verified experience").value = "";
    for (const record of data.work)
      node(select, "option", record.label).value = record.id;
    select.value = work[section] || "";
    select.onchange = () =>
      run(async () => {
        if (select.value) work[section] = select.value;
        else delete work[section];
        await scan(work);
      });
  }
  if (!data.controls.length)
    message("No supported controls found in the main document.");
  const skipped = document.createElement("details");
  const summary = node(skipped, "summary", "");
  let skippedCount = 0;
  data.controls.forEach((field, i) => {
    const inactive = !data.values[i].value && field.field !== "question";
    if (inactive) skippedCount++;
    const card = node(inactive ? skipped : $("fields"), "div", "", "card");
    const row = node(card, "label", "", "choice");
    const { value, reason, source } = data.values[i];
    if (value) {
      const check = node(row, "input", "");
      check.type = "checkbox";
      check.value = i;
      check.onchange = count;
    }
    node(
      row,
      "strong",
      field.section ? field.section + " · " + field.label : field.label,
    );
    if (value) node(card, "div", value, "value");
    node(card, "small", data.reasons[i] || source || reason);
    if (field.field === "question") {
      const button = node(card, "button", "Prepare answer", "link");
      button.onclick = () => run(() => review(i, field, value));
    }
    node(card, "strong", "", "result").id = "result-" + i;
  });
  if (skippedCount) {
    summary.textContent = "Skipped fields (" + skippedCount + ")";
    $("fields").append(skipped);
  }
  $("preview").hidden = false;
  count();
}
click("scan", scan);
click("fill", async () => {
  const { results } = await send("fill", { indices: choices() });
  for (const [i, status] of Object.entries(results))
    $("result-" + i).textContent = status;
  $("fields")
    .querySelectorAll("button,input")
    .forEach((el) => (el.disabled = true));
  $("fill").disabled = true;
  message("Review the form. Scan again for new fields.");
});
click("undo", async () => {
  const r = await send("undo");
  $("preview").hidden = true;
  message("Reverted " + r.undone + " fields.");
});
function editing(value) {
  $("connected").hidden = value;
  $("editor").hidden = !value;
  window.scrollTo(0, 0);
}
function length() {
  const n = $("response").value.length;
  $("length").textContent = n + " / " + limit;
  $("approve").disabled = !$("confirm").checked || !n || n > limit;
}
async function review(i, field, value) {
  const data = await send("review", { index: i });
  index = i;
  sources = value ? data.linked : {};
  parentAnswer = null;
  limit = field.limit;
  editing(true);
  $("question").textContent = field.label;
  $("response").value = value;
  const root = $("support");
  root.replaceChildren();
  if (data.clarification) node(root, "p", data.clarification);
  node(
    root,
    "small",
    "Approve within two minutes of scanning. Use the workspace for longer drafts.",
  );
  if (field.options.length)
    node(root, "p", "Choose one exact option · " + field.options.join(" / "));
  data.context.forEach((c) => node(root, "p", "Role · " + c));
  for (const item of data.previous) {
    const card = node(root, "div", "", "card");
    node(card, "small", "Previous answer · " + item.company);
    node(card, "p", item.text);
    node(card, "button", "Use as draft", "secondary").onclick = () => {
      $("response").value = item.text;
      sources = { ...item.sources };
      parentAnswer = item.id;
      $("response").oninput();
    };
  }
  for (const item of data.evidence) {
    const card = node(root, "div", "", "card");
    node(card, "strong", item.title);
    const text = [item.details, item.outcome].filter(Boolean).join("\n");
    node(card, "p", text);
    node(card, "small", item.source);
    node(card, "button", "Insert evidence excerpt", "secondary").onclick =
      () => {
        $("response").value = [$("response").value, text]
          .filter(Boolean)
          .join("\n");
        sources[item.id] = item.version;
        $("response").oninput();
      };
  }
  $("response").oninput = () => {
    $("confirm").checked = false;
    length();
  };
  $("remember").checked = false;
  $("confirm").onchange = length;
  $("response").oninput();
}
click("back", () => editing(false));
click("approve", async () => {
  await send("approve", {
    index,
    text: $("response").value,
    sources,
    parent: parentAnswer,
    reusable: $("remember").checked,
  });
  editing(false);
  await scan();
});

function candidate(row = {}) {
  $("candidate").hidden = false;
  $("discover").open = false;
  $("company").value = row.company || "";
  $("role").value = row.role || "";
  $("source").value = row.url || "";
  $("description").value = row.posting || "";
  $("candidate").scrollIntoView();
}
async function readPosting(url) {
  if (!boardLink(url)?.id)
    throw Error("Paste a specific job URL, or watch a board below.");
  const [job] = await postings(url);
  if (!job)
    throw Error("This role is unavailable. Check the posting manually.");
  candidate(job);
}
click("capture", () => readPosting($("url").value));
click("current", async () => {
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  const ref = boardLink(tab?.url || "");
  if (!ref?.id)
    throw Error(
      "Click the extension icon on the hosted job page or paste its public link.",
    );
  await readPosting(jobUrl(ref));
});
click("manual", () => {
  const text = $("pasted").value;
  const job = pastedJob(text);
  candidate(job);
  $("pasted").value = "";
});
click("dismiss", () => {
  $("candidate").hidden = true;
});
async function showResults() {
  const { watch, discovery } = await chrome.storage.local.get([
    "watch",
    "discovery",
  ]);
  $("results").replaceChildren();
  $("stopWatch").hidden = $("refresh").hidden = !watch;
  $("watchStatus").textContent = "";
  if (!watch) return;
  const when = discovery
    ? new Date(discovery.checked).toLocaleString()
    : "checking";
  $("watchStatus").textContent =
    watch.url + " · " + (watch.filter || "all roles") + " · " + when;
  if (discovery?.error)
    node(
      $("results"),
      "p",
      discovery.error + " · check the connection and retry.",
      "error",
    );
  if (!discovery?.results) return;
  node($("results"), "p", discovery.count + " matches · up to 50 shown");
  for (const j of discovery.results) {
    const b = node(
      $("results"),
      "button",
      [j.role, j.location].filter(Boolean).join(" · "),
      "secondary",
    );
    b.onclick = () => run(() => readPosting(j.url));
  }
}
click("watch", async () => {
  const ref = boardLink($("url").value);
  if (!ref) throw Error("Paste a Greenhouse or Lever URL.");
  const url = jobUrl({ ...ref, id: "" }).replace(/\/jobs\/$|\/$/, "");
  await chrome.storage.local.set({
    watch: { url, id: crypto.randomUUID(), filter: $("filter").value.trim() },
    discovery: null,
  });
  await chrome.alarms.create("board", { periodInMinutes: 60 });
  await monitor();
  await showResults();
});
click("stopWatch", async () => {
  await chrome.alarms.clear("board");
  await chrome.storage.local.remove(["watch", "discovery"]);
  await chrome.action.setBadgeText({ text: "" });
  await showResults();
});
click("refresh", async () => {
  await monitor();
  await showResults();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.discovery) showResults();
});
showResults();

function display(job) {
  clearTimeout(receiptTimer);
  active = job;
  $("preview").hidden = $("summary").hidden = true;
  $("received").checked = false;
  $("autoTrack").checked = false;
  $("resume").value = $("sentAnswers").value = $("sentResume").value = "";
  $("job").textContent = job?.label || "Application queue";
  $("progress").textContent = job
    ? job.state
    : "Open Discover jobs to add a posting.";
  const ready = ["Preparing", "Saved"].includes(job?.state);
  const supported = !!boardLink(job?.url || "")?.id;
  $("pause").hidden = !ready && job?.state !== "Paused";
  $("pause").textContent = ready ? "Pause" : "Resume";
  $("openForm").hidden = !ready || !job.url.startsWith("https://");
  $("openForm").textContent = supported
    ? "Open application form"
    : "Open job · manual entry";
  $("finish").hidden = $("assist").hidden = !ready || !supported;
  $("pendingReceipt").hidden = job?.state !== "Awaiting receipt";
  $("activity").replaceChildren();
  for (const event of job?.activity || [])
    node(
      $("activity"),
      "p",
      new Date(event.at).toLocaleString() + " · " + event.step,
    );
  $("matches").replaceChildren();
  $("analysis").hidden = !job;
  if (job && !supported)
    node(
      $("matches"),
      "p",
      "Manual portal. Use Track in the workspace after submission.",
    );
  for (const match of job?.fit || []) {
    const card = node($("matches"), "div", "", "card");
    node(card, "strong", match.status + " · " + match.text);
    node(card, "small", match.why);
    if (match.titles.length)
      node(card, "div", match.titles.join(", "), "value");
  }
  if (job && !job.fit?.length)
    node(
      $("matches"),
      "p",
      "No requirements detected. Review the posting in your workspace.",
    );
}
async function refreshQueue(id) {
  display(null);
  const list = await send("list");
  const jobs = $("jobs");
  jobs.replaceChildren();
  node(jobs, "option", "Select a job").value = "";
  for (const j of list.jobs)
    node(jobs, "option", j.state + " · " + j.label).value = j.id;
  jobs.value = id || list.active || "";
  if (jobs.value) display(await send("choose", { application: jobs.value }));
}
click("reload", () => refreshQueue());
$("jobs").onchange = () => run(() => refreshQueue($("jobs").value));
click("saveJob", async () => {
  if ($("queue").hidden)
    throw Error("Connect using the Application queue option first.");
  if (!$("source").value.trim())
    throw Error("Add the job link to reopen this posting later.");
  const url = new URL(pastedJob("", $("source").value).url);
  if (url.protocol !== "https:" || url.username || url.password)
    throw Error("Use a public HTTPS posting URL.");
  const ref = boardLink(url.href);
  const body = {
    company: $("company").value.trim(),
    role: $("role").value.trim(),
    posting: $("description").value.trim(),
    url: ref?.id ? jobUrl(ref) : url.origin + url.pathname,
    requisition: ref?.id ? [ref.portal, ref.board, ref.id].join("/") : "",
  };
  if (
    !body.company ||
    !body.role ||
    !body.posting ||
    body.posting.length > 30000
  )
    throw Error(
      "Check company, role and description (up to 30,000 characters).",
    );
  const saved = await send("capture", { body });
  $("candidate").hidden = true;
  await refreshQueue(saved.id);
  $("analysis").open = true;
});
click("openForm", async () => {
  const ref = boardLink(active.url);
  await chrome.tabs.create({ url: ref?.id ? jobUrl(ref, true) : active.url });
});
async function progress(action, confirmed = false) {
  const body = {
    application: active.id,
    revision: active.revision,
    action,
    confirmed,
  };
  if (action === "confirm" || action === "receipt")
    Object.assign(body, {
      resume: $("sentResume").value,
      answers: $("sentAnswers").value,
    });
  const job = await send("progress", { body });
  await refreshQueue(job.id);
}
click("pause", () => progress(active.state === "Paused" ? "resume" : "pause"));
click("selectAll", () => {
  $("fields")
    .querySelectorAll("input[type=checkbox]:not(:disabled)")
    .forEach((el) => (el.checked = true));
  count();
});
click("attach", async () => {
  const f = $("resume").files[0];
  if (!f?.size || f.size > 10485760 || !/\.(pdf|docx)$/i.test(f.name))
    throw Error("Choose a PDF or DOCX up to 10 MiB.");
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(Error("Choose the file again."));
    reader.readAsDataURL(f);
  });
  const result = await send("attach", {
    file: { name: f.name, type: f.type, data },
  });
  $("summary").hidden = true;
  message(
    result.resume + " selected on page. Check upload status on the site.",
  );
});
let inspected, receiptTimer;
click("reviewPage", async () => {
  $("summary").hidden = true;
  const data = await send("reviewPage");
  inspected = JSON.stringify(data);
  $("summaryTitle").textContent = active.label + " · " + data.site;
  $("summaryFields").replaceChildren();
  for (const field of data.fields) node($("summaryFields"), "p", field);
  $("reviewed").disabled = !!data.missing.length;
  $("summary").hidden = false;
  if (data.missing.length)
    message(
      "Resolve on the form and review again: " + data.missing.join(", "),
      true,
    );
});
click("reviewed", async () => {
  const auto = $("autoTrack").checked;
  const data = await send("reviewPage", {
    reviewId: JSON.parse(inspected).reviewId,
  });
  if (data.missing.length || JSON.stringify(data) !== inspected)
    throw Error("Page changed. Review again.");
  await progress("review", true);
  $("sentResume").value = data.resume;
  if (auto) {
    const expected = active,
      expires = Date.now() + 120000;
    async function check() {
      if (active !== expected) return;
      if (Date.now() > expires) {
        message("Automatic check ended. Verify the receipt manually.");
        return;
      }
      try {
        const result = await send("receipt", { reviewId: data.reviewId });
        if (active !== expected) return;
        if (result.receipt && result.witnessed) {
          await progress("receipt", true);
          message("Tracked after a submit event and a new site confirmation.");
          return;
        }
        receiptTimer = setTimeout(check, 3000);
      } catch {
        message(
          "Confirmation unavailable. Verify the outcome manually before continuing.",
          true,
        );
      }
    }
    receiptTimer = setTimeout(check, 3000);
  }
});
click("receipt", async () => {
  const result = await send("receipt");
  message(
    result.receipt
      ? "Confirmation heading found. Verify the employer and role before recording."
      : "No clear confirmation. Check the portal. Do not submit again.",
  );
});
click("record", async () => {
  if (!$("received").checked)
    throw Error("Confirm only after seeing a receipt for this job.");
  await progress("confirm", true);
  message("Recorded your confirmation in application history.");
});
click("cancelReview", async () => {
  if (
    confirm(
      "Only reopen if you verified the application was NOT submitted. Continue?",
    )
  )
    await progress("cancel", true);
});

run(state);
