import {
  permittedCompanyPage,
  boardLink,
  postings,
  monitor,
  jobUrl,
  pastedJob,
} from "./boards.js";
import { defaults } from "./tasks.js";
import { mountAgent } from "./agent.js";
import { registry } from "./tools.js";
import { routine, preparePage, formUrl, routineFields } from "./prepare.js";
let boundTab,
  cancelled = false,
  prepared = null;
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
  if (boundTab != null && cancelled)
    throw Error("Stopped. Check any fields already shared.");
  const value = await chrome.runtime.sendMessage({
    boundTab,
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
  message("Working…");
  $("agent").inert = true;
  document.querySelector("main").inert = true;
  try {
    await fn();
    if ($("message").textContent === "Working…") message("");
  } catch (e) {
    message(e.message, true);
  } finally {
    $("agent").inert = false;
    document.querySelector("main").inert = false;
  }
}
function click(id, fn) {
  $(id).onclick = () => run(fn);
}
let storedName = "";
async function state() {
  const data = await send("state");
  const approved = data.connected && data.queue ? data.resumeName || "" : "";
  for (const key of ["Single", "Batch"]) {
    const label = $("stored" + key);
    label.hidden = !approved;
    label.querySelector("span").textContent =
      "Attach " +
      approved +
      (key === "Batch" ? " unless another file is selected" : "");
    if (approved !== storedName) $("use" + key + "Resume").checked = !!approved;
  }
  storedName = approved;
  $("setup").hidden = data.connected;
  $("connected").hidden = !data.connected;
  $("pending").hidden = $("connect").hidden = !data.pending;
  $("identifier").textContent = chrome.runtime.id;
  $("identifier").hidden = !data.pending;
  $("job").textContent = data.label || "";
  $("preview").hidden = true;
  active = null;
  clearProfile();
  clearCareer();
  $("profile").hidden = !(data.connected && data.profile);
  $("profile").open = false;
  $("queue").hidden = !(data.connected && data.queue);
  $("assist").hidden = false;
  $("pendingReceipt").hidden = $("finish").hidden = true;
  await assistant.restore(!$("queue").hidden);
  if (!$("queue").hidden) await refreshQueue();
}
let profileData;
function clearProfile() {
  profileData = null;
  $("detail").replaceChildren();
  $("career").replaceChildren();
  $("detailValue").value =
    $("savedDetail").textContent =
    $("detailHint").textContent =
      "";
  $("saveDetail").disabled = true;
}
function clearCareer() {
  for (const id of [
    "careerTitle",
    "careerContext",
    "careerStart",
    "careerEnd",
    "careerDetails",
  ])
    $(id).value = "";
  $("newEvidence").open = false;
}
$("kind").onchange = () => {
  $("careerDates").hidden = $("kind").value === "Skill";
};
click("addCareer", async () => {
  const field = $("kind").value;
  const body = {
    field,
    version: 0,
    value: $("careerTitle").value,
    details: $("careerDetails").value,
    confirmed: true,
  };
  if (field !== "Skill")
    Object.assign(body, {
      context: $("careerContext").value,
      start: $("careerStart").value,
      end: $("careerEnd").value,
    });
  await send("saveProfile", { body });
  clearCareer();
  $("preview").hidden = $("summary").hidden = true;
  await loadProfile();
  if (active) await refreshQueue(active.id);
  message("Added verified evidence. Scan again for updated suggestions.");
});
function showDetail() {
  if (requestedFill?.field !== $("detail").value) requestedFill = null;
  $("saveDetail").textContent = requestedFill
    ? "Verify, save and fill on this application"
    : "Verify and save to shared bank";
  if (!profileData) return;
  const field = $("detail").value;
  const matches = profileData.contacts.filter((c) => c.field === field);
  $("savedDetail").textContent = "";
  $("detailValue").value = matches.length === 1 ? matches[0].value : "";
  $("detailValue").disabled = $("saveDetail").disabled = matches.length > 1;
  const hints = {
    "expected salary":
      "Include currency and pay period. Check each offer separately.",
    "work authorization":
      "Include the country and status. Country-specific eligibility and sponsorship questions stay manual.",
    "notice period": "Include units, for example 30 days.",
    relocation: "Give a general preference only. Check each destination.",
  };
  $("detailHint").textContent =
    matches.length > 1
      ? "Multiple values. Resolve them in your bank."
      : hints[field] ||
        "Saved as a verified, non-private contact. You choose when to share it.";
}
async function loadProfile(selected) {
  clearProfile();
  const data = await send("profile");
  if (!$("profile").open) return;
  profileData = data;
  for (const name of data.fields) {
    const saved = data.contacts.some((c) => c.field === name);
    node(
      $("detail"),
      "option",
      (saved ? "✓ " : "") + name[0].toUpperCase() + name.slice(1),
    ).value = name;
  }
  if (data.fields.includes(selected)) $("detail").value = selected;
  for (const kind of ["Experience", "Education", "Skill"]) {
    const records = data.career.filter((r) => r.kind === kind);
    const group = node($("career"), "details", "");
    node(group, "summary", kind + " · " + records.length);
    for (const item of records)
      node(
        group,
        "p",
        [item.title, item.context, item.start, item.end]
          .filter(Boolean)
          .join(" · "),
      );
    if (!records.length)
      node(group, "small", "Import and approve this evidence to include it.");
  }
  const questions = node($("career"), "details", "");
  node(questions, "summary", "Reusable answers · " + data.questions.length);
  for (const title of data.questions) node(questions, "p", title);
  if (!data.questions.length)
    node(
      questions,
      "small",
      "Use Prepare answer on a question, link evidence and opt into reuse.",
    );
  showDetail();
}
let requestedField, requestedFill;
$("profile").ontoggle = () => {
  if (!$("profile").open) return clearProfile();
  const field = requestedField;
  requestedField = null;
  run(() => loadProfile(field));
};
$("detail").onchange = showDetail;
click("refreshProfile", () => loadProfile($("detail").value));
click("importResume", () =>
  chrome.windows.create({
    type: "popup",
    url: "http://127.0.0.1:8765/#import",
    width: 980,
    height: 780,
  }),
);
click("saveDetail", async () => {
  const field = $("detail").value;
  const prior = profileData.contacts.find((c) => c.field === field);
  const value = $("detailValue").value.trim();
  if (!value) throw Error("Enter a value before saving.");
  await send("saveProfile", {
    body: {
      field,
      value,
      id: prior?.id,
      version: prior?.version || 0,
      confirmed: true,
    },
  });
  const rescan = !$("preview").hidden;
  $("preview").hidden = $("summary").hidden = true;
  await loadProfile(field);
  $("savedDetail").textContent = "Verified and saved.";
  const share =
    requestedFill?.scope === prepared && requestedFill?.field === field;
  requestedFill = null;
  $("saveDetail").textContent = "Verify and save to shared bank";
  if (
    share &&
    rescan &&
    prepared?.job === active?.id &&
    prepared &&
    prepared.expires > Date.now()
  ) {
    boundTab = prepared.tab;
    try {
      const data = await scan();
      const indices = routineFields(data, new Set()).filter(
        (i) => data.controls[i].field === field,
      );
      if (indices.length === 1) {
        const { results } = await interaction("fill", { indices }, indices);
        if (results[indices[0]] !== "Filled")
          throw Error("Saved. The form changed. Check the field manually.");
        await scan();
        const report = await reviewPage();
        $("progress").textContent =
          field +
          " verified. " +
          (report.missing.length
            ? "Needs you: " + report.missing.join(", ")
            : "Review the completed form.");
        $("savedDetail").textContent =
          "Saved and verified on this application.";
      }
    } finally {
      boundTab = undefined;
    }
  } else if (rescan) await scan();
});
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
async function scan(work = {}, mapping) {
  $("preview").hidden = true;
  const data = await send("scan", { work, mapping });
  preview = data.preview;
  $("site").textContent = data.site;
  const hints = $("interpretation");
  hints.replaceChildren();
  const unknown = data.layout
    .flatMap((row, index) =>
      row.assignable && !row.mapped && row.kind !== "month"
        ? [
            {
              index,
              box: row.box,
              kind: row.kind,
              required: row.required,
              accessible: row.accessible,
            },
          ]
        : [],
    )
    .slice(0, 60);
  hints.hidden = !unknown.length;
  if (unknown.length) {
    const picks = new Map();
    node(hints, "summary", "Review unfamiliar fields (" + unknown.length + ")");
    node(
      hints,
      "small",
      "Choose meanings yourself or request suggestions. Confirm each mapping before selecting values.",
    );
    const visual = node(
      hints,
      "label",
      "Include layout image from active tab",
      "choice",
    );
    const box = node(visual, "input", "");
    box.type = "checkbox";
    const ask = node(
      hints,
      "button",
      "Suggest meanings with Gemini",
      "secondary",
    );
    for (const item of unknown) {
      const label = node(hints, "label", data.controls[item.index].label);
      const pick = node(label, "select", "");
      node(pick, "option", "Leave unchanged").value = "";
      for (const name of [
        "first name",
        "last name",
        "full name",
        "city",
        "country",
        "email",
        "phone",
        "linkedin",
        "github",
        "portfolio",
        "website",
        "degree",
        "school",
        "question",
      ])
        node(pick, "option", name).value = name;
      picks.set(item.index, pick);
    }
    ask.onclick = () =>
      run(async () => {
        if (
          !confirm(
            "Send filtered label keywords, control types, accessibility flags and positions to Gemini? Google may retain them and human reviewers may see them. " +
              (box.checked
                ? "Chrome captures this tab locally. Only a diagram of field shapes and light or dark fills leaves the computer."
                : "No screenshot will be taken."),
          )
        )
          return;
        message("Requesting field suggestions from Gemini…");
        const result = await send("interpret", {
          layout: unknown,
          visual: box.checked,
        });
        for (const hint of result.suggestions) {
          const pick = picks.get(hint.index);
          if (pick && !pick.value) pick.value = hint.field;
        }
        message(
          result.suggestions.length
            ? "Check the suggested meanings before confirming."
            : "No confident suggestions. Choose manually.",
        );
      });
    node(hints, "button", "Confirm meanings and refresh preview").onclick =
      () =>
        run(async () => {
          const chosen = Object.fromEntries(
            [...picks].filter(([, s]) => s.value).map(([i, s]) => [i, s.value]),
          );
          if (!Object.keys(chosen).length)
            throw Error("Choose a meaning first.");
          await scan(work, chosen);
        });
  }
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
    const inactive =
      !data.values[i].value &&
      field.field !== "question" &&
      (!field.field || $("profile").hidden);
    if (inactive) skippedCount++;
    const card = node(inactive ? skipped : $("fields"), "div", "", "card");
    const row = node(card, "label", "", "choice");
    const { value, reason, source } = data.values[i];
    if (value) {
      const check = node(row, "input", "");
      check.type = "checkbox";
      check.value = i;
      if (data.layout[i].mapped || data.layout[i].kind === "combobox") {
        check.dataset.individual = "true";
        node(
          card,
          "small",
          data.layout[i].mapped
            ? "Confirmed interpretation. Select individually."
            : "Custom dropdown. Check the selection on site. Undo manually.",
        );
      }
      if (
        [
          "notice period",
          "expected salary",
          "relocation",
          "work authorization",
          "street address",
          "address line 2",
        ].includes(field.field)
      ) {
        check.dataset.individual = "true";
        node(
          card,
          "small",
          "Check this detail for this job and select it individually.",
        );
      }
      check.onchange = count;
    }
    node(
      row,
      "strong",
      field.section ? field.section + " · " + field.label : field.label,
    );
    if (value) node(card, "div", value, "value");
    node(card, "small", data.reasons[i] || source || reason);
    if (
      !value &&
      field.field &&
      field.field !== "question" &&
      !$("profile").hidden &&
      reason === "No verified value" &&
      !field.field.startsWith("work.") &&
      ![
        "school",
        "degree",
        "skills",
        "current employer",
        "current title",
        "start date",
      ].includes(field.field)
    ) {
      const edit = node(card, "button", "Add to profile", "link");
      edit.onclick = () => {
        requestedFill =
          prepared && routine.has(field.field)
            ? { scope: prepared, field: field.field }
            : null;
        if ($("profile").open) run(() => loadProfile(field.field));
        else {
          requestedField = field.field;
          $("profile").open = true;
        }
        $("profile").scrollIntoView();
      };
    }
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
  const ready = data.values.filter((v) => v.value).length;
  const questions = data.controls.filter(
    (c, i) => c.field === "question" && !data.values[i].value,
  ).length;
  const gaps = data.controls.filter(
    (c, i) => c.field && c.field !== "question" && !data.values[i].value,
  ).length;
  await assistant.observe(
    ready +
      " suggestions, " +
      gaps +
      " unresolved fields, " +
      questions +
      " screening questions. " +
      (ready
        ? "Check and fill selected values below."
        : questions
          ? "Type answer or choose Prepare answer below."
          : "Check the page manually or type review."),
    "browser",
  );
  return data;
}
click("scan", scan);
const interaction = registry({
  fill: ({ indices }) => send("fill", { indices }),
});
click("fill", async () => {
  const { results } = await interaction(
    "fill",
    { indices: choices() },
    choices(),
  );
  for (const [i, status] of Object.entries(results))
    $("result-" + i).textContent = status;
  $("fields")
    .querySelectorAll("button,input")
    .forEach((el) => (el.disabled = true));
  $("fill").disabled = true;
  message("Review the form. Scan again for new fields.");
  const confirmed = Object.values(results).filter((x) => x === "Filled").length;
  const selectedCount = choices().length;
  if (active && confirmed !== selectedCount) {
    // Refresh the preview once. Never replay a rejected write or preselect its replacement.
    await scan();
    const note =
      confirmed +
      " of " +
      selectedCount +
      " verified. Form changed or rejected a value. Refreshed suggestions. Review again.";
    message(note, true);
    await assistant.observe(note, "browser");
    return;
  }
  await assistant.observe(
    confirmed +
      " of " +
      choices().length +
      " selected fields verified. " +
      (confirmed === choices().length
        ? "Continue on the next step or type review."
        : "Check skipped fields and rescan. No automatic retry."),
    "browser",
  );
});
click("undo", async () => {
  const r = await send("undo");
  $("preview").hidden = true;
  message("Reverted " + r.undone + " fields.");
});
function editing(value) {
  $("agent").hidden = value || $("queue").hidden;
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
  if (!field.options.length && data.intent !== "Personal terms") {
    for (const consent of [false, true]) {
      node(
        root,
        "button",
        consent
          ? "Let Gemini select verified examples"
          : "Draft from verified examples",
        "secondary",
      ).onclick = () =>
        run(async () => {
          if ($("response").value && !confirm("Replace the current text?"))
            return;
          if (
            consent &&
            !confirm(
              "Send predefined skill and topic tags to Gemini? Google may retain them and human reviewers may read them. Your original text stays local.",
            )
          )
            return;
          const draft = await send("compose", { index: i, consent });
          sources = draft.sources;
          parentAnswer = null;
          $("response").value = draft.text;
          $("response").oninput();
          node(
            root,
            "p",
            draft.provider +
              " · " +
              draft.evidence.map((x) => x.title).join(", "),
          );
        });
    }
  }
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
  updateDestination();
  $("description").value = row.posting || "";
  $("candidate").scrollIntoView();
}
function updateDestination() {
  $("quickFile").value = "";
  const destination = formUrl($("source").value);
  $("quick").hidden = !destination || $("queue").hidden;
  $("destination").textContent = destination ? "Share with " + destination : "";
}
$("source").oninput = updateDestination;
async function readPosting(url) {
  if (!boardLink(url)?.id)
    throw Error("Paste a specific job URL, or watch a board below.");
  const [job] = await postings(url);
  if (!job)
    throw Error("This role is unavailable. Check the posting manually.");
  candidate(job);
}
click("capture", () => readPosting($("url").value));
// Isolated, read-only extraction after the user grants activeTab. No page
// scripts, arbitrary navigations or HTML are ever sent to the model.
function readJobDocument(expected) {
  if (
    location.href !== expected ||
    location.protocol !== "https:" ||
    /(^|\.)(linkedin|naukri)\.com$/i.test(location.hostname) ||
    document.querySelector(
      'input[type=password],input[autocomplete=one-time-code],iframe[src*="captcha" i]',
    )
  )
    return null;
  const visible = (e) =>
    e?.getClientRects().length &&
    !e.closest("[hidden],[inert],[aria-hidden=true]");
  const text = (selector) =>
    [...document.querySelectorAll(selector)].find(visible)?.innerText?.trim() ||
    "";
  const entries = [];
  for (const s of [
    ...document.querySelectorAll('script[type="application/ld+json"]'),
  ].slice(0, 20)) {
    if (s.textContent.length > 500000) continue;
    try {
      for (const item of [JSON.parse(s.textContent)].flat()) {
        for (const node of [
          item,
          ...(Array.isArray(item?.["@graph"]) ? item["@graph"] : []),
        ]) {
          if ([node?.["@type"]].flat().includes("JobPosting"))
            entries.push(node);
        }
      }
    } catch {}
  }
  if (entries.length > 1) return null;
  const row = entries[0] || {};
  const role =
    typeof row.title === "string"
      ? row.title
      : text('[itemprop="title"],main h1,[role=main] h1,article h1');
  const company =
    typeof row.hiringOrganization?.name === "string"
      ? row.hiringOrganization.name
      : text("[itemprop=hiringOrganization],[data-testid=company-name]");
  const places = [row.jobLocation]
    .flat()
    .map((x) => x?.address)
    .filter(Boolean)
    .map((a) =>
      [
        a.addressLocality,
        a.addressRegion,
        a.addressCountry?.name || a.addressCountry,
      ]
        .filter((v) => typeof v === "string")
        .join(", "),
    )
    .filter(Boolean);
  const city =
    places.join(" / ") ||
    text("[itemprop=jobLocation],[data-testid=job-location]");
  const plain = (s) =>
    typeof s === "string"
      ? s
          .replace(/<[^>]*>/g, " ")
          .replace(/&amp;/g, "&")
          .trim()
      : "";
  const description =
    plain(row.description) ||
    text(
      "[itemprop=description],#job-description,[data-testid=job-description],article",
    );
  if (!role || !description || (!entries.length && !company)) return null;
  const posting = [
    city && "Location: " + city,
    description,
    plain(row.qualifications),
    plain(row.skills),
    plain(row.responsibilities),
  ]
    .filter(Boolean)
    .join("\n");
  if (posting.length > 30000) return null;
  const links = [
    ...new Set(
      [...document.querySelectorAll("a[href]")]
        .filter(
          (e) =>
            visible(e) &&
            /^(apply|apply now|apply for this (job|position|role))$/i.test(
              (e.getAttribute("aria-label") || e.innerText || "").trim(),
            ),
        )
        .map((e) => e.href),
    ),
  ];
  return {
    role,
    company,
    posting,
    url: location.origin + location.pathname,
    apply: links.length === 1 ? links[0] : "",
  };
}
click("current", async () => {
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  const ref = boardLink(tab?.url || "");
  if (ref?.id) return readPosting(jobUrl(ref));
  if (
    !tab?.url?.startsWith("https://") ||
    /(^|\.)(linkedin|naukri)\.com$/i.test(new URL(tab.url).hostname)
  )
    throw Error(
      "Use pasted job alerts for restricted sites. For permitted sites click the extension icon on the job first.",
    );
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: readJobDocument,
    args: [tab.url],
  });
  if (!result)
    throw Error(
      "No single readable posting. Check for verification or paste the job manually.",
    );
  const apply = boardLink(result.apply);
  if (apply?.id) {
    await readPosting(jobUrl(apply));
    message(
      "Read the linked employer application. Check the employer and role before sharing.",
    );
  } else {
    candidate(result);
    message(
      "Check the extracted details. Apply manually on the original site.",
    );
  }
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
  const sources = watch.sources || [watch];
  $("watchStatus").textContent = when;
  for (const item of sources) {
    node(
      $("watchStatus"),
      "p",
      item.url + " · " + (item.filter || "all roles"),
    );
    if (sources.length > 1)
      node($("watchStatus"), "button", "Forget this board", "link").onclick =
        () => run(() => watchBoards(sources.filter((s) => s.url !== item.url)));
  }
  if (discovery?.error)
    node(
      $("results"),
      "p",
      discovery.error + " · check the connection and retry.",
      "error",
    );
  if (!discovery?.results) return;
  node($("results"), "p", discovery.count + " matches · up to 50 per board");
  for (const j of discovery.results) {
    const b = node(
      $("results"),
      "button",
      [j.role, j.location, boardLink(j.url)?.board].filter(Boolean).join(" · "),
      "secondary",
    );
    b.onclick = () => run(() => readPosting(j.url));
  }
}
click("watch", async () => {
  return watchAddress($("url").value, $("filter").value.trim());
});
async function watchAddress(address, filter) {
  const ref = boardLink(address);
  if (!ref) throw Error("Paste a Greenhouse or Lever URL.");
  const url = jobUrl({ ...ref, id: "" }).replace(/\/jobs\/$|\/$/, "");
  const { watch } = await chrome.storage.local.get("watch");
  const sources = (watch?.sources || (watch ? [watch] : [])).filter(
    (s) => s.url !== url,
  );
  if (sources.length >= 5) throw Error("Forget a board before adding another.");
  await watchBoards([...sources, { url, filter }]);
}
async function watchBoards(sources) {
  await chrome.storage.local.set({
    watch: { sources, id: crypto.randomUUID() },
    discovery: null,
  });
  await chrome.alarms.create("board", { periodInMinutes: 60 });
  await monitor();
  await showResults();
}
// User-selected careers page. Retain board identifiers only, never page text,
// session parameters, cookies or browsing history.
click("searchPage", async () => {
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  if (
    !tab?.url?.startsWith("https://") ||
    /(^|\.)(linkedin|naukri)\.com$/i.test(new URL(tab.url).hostname)
  )
    throw Error(
      "Click the extension icon on a permitted careers page. Use pasted links for restricted portals.",
    );
  const [{ result: links }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [tab.url],
    func: (expected) => {
      if (
        location.href !== expected ||
        document.querySelector(
          'input[type=password],input[autocomplete=one-time-code],iframe[src*="captcha" i]',
        )
      )
        return [];
      const links = [location.href];
      for (const link of [
        ...document.querySelectorAll("a[href],iframe[src]"),
      ].slice(0, 1500)) {
        if (
          !link.getClientRects().length ||
          link.closest("[hidden],[aria-hidden=true]")
        )
          continue;
        const value = link.href || link.src;
        if (
          /^https:\/\/(?:(?:job-)?boards\.greenhouse\.io|jobs\.lever\.co)\//i.test(
            value,
          )
        )
          links.push(value.split(/[?#]/)[0]);
      }
      return links;
    },
  });
  const feeds = new Set();
  for (const link of links) {
    const ref = boardLink(link);
    if (ref)
      feeds.add(new URL(jobUrl({ ...ref, id: "" })).origin + "/" + ref.board);
    if (feeds.size === 5) break;
  }
  if (!feeds.size)
    throw Error(
      "No supported employer feed found. Use a posting link or paste the description.",
    );
  await assistant.searchSources([...feeds].map((url) => ({ url })));
});
click("followGoal", async () => {
  const { pilotTask: goal, watch } = await chrome.storage.local.get([
    "pilotTask",
    "watch",
  ]);
  if (!goal?.location || goal.direct)
    throw Error("Run a search for a role and location first.");
  const filter = goal.role + " " + goal.location;
  if (
    watch &&
    !confirm("Replace the hourly board filters with " + filter + "?")
  )
    return;
  await watchBoards(
    (goal.sources || watch?.sources || (watch ? [watch] : defaults)).map(
      ({ url }) => ({
        url,
        filter,
      }),
    ),
  );
  message(
    "Monitoring title and location hourly. Review new listings under Discover jobs.",
  );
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
  prepared = null;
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
  $("savedQuick").hidden = !ready || !supported;
  $("autoTrack").closest("label").hidden = !supported;
  $("companyAssist").hidden =
    !ready || supported || !permittedCompanyPage(job?.url);
  $("prepareSaved").textContent = "Prepare for " + (job?.label || "this job");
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
  $("nextJob").hidden = true;
  const list = await send("list");
  $("suggest").hidden = !list.planner;
  $("suggest").dataset.endpoint = list.planner || "";
  const jobs = $("jobs");
  jobs.replaceChildren();
  node(jobs, "option", "Select a job").value = "";
  for (const j of list.jobs)
    node(jobs, "option", j.state + " · " + j.label).value = j.id;
  jobs.value =
    id ||
    list.active ||
    list.jobs.find((j) => j.state === "Awaiting receipt")?.id ||
    "";
  if (jobs.value) display(await send("choose", { application: jobs.value }));
  const ready = list.jobs.filter(
    (j) =>
      ["Saved", "Preparing"].includes(j.state) &&
      j.id !== jobs.value &&
      boardLink(j.url)?.id,
  );
  $("nextJob").hidden = !ready.length;
  $("nextJob").textContent = "Next ready job · " + ready.length + " available";
  $("nextJob").onclick = () => run(() => refreshQueue(ready[0].id));
}
click("reload", () => refreshQueue());
$("jobs").onchange = () => run(() => refreshQueue($("jobs").value));
async function saveJob() {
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
  await assistant.observe(
    "Queued and analyzed. Continue to open the application form.",
    "queue",
  );
}
click("saveJob", saveJob);
$("stopPrep").onclick = () => {
  if (assistant.snapshot().busy) void assistant.dispatch("pause", "");
  cancelled = true;
  message("Stopping after the current operation…");
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function prepare(fromPosting, batch = null) {
  const destination = formUrl(fromPosting ? $("source").value : active?.url);
  if (!destination) throw Error("Choose a hosted Greenhouse or Lever posting.");
  let file = fromPosting ? $("quickFile").files[0] : batch?.file;
  if (file) validateResume(file);
  const access = { origins: [new URL(destination).origin + "/*"] };
  if (
    !(await (batch
      ? chrome.permissions.contains(access)
      : chrome.permissions.request(access)))
  )
    throw Error(
      "Site access declined. You can still open and preview the form manually.",
    );
  if (
    !file &&
    !fromPosting &&
    !batch &&
    storedName &&
    $("useSingleResume").checked
  ) {
    const original = await send("approvedResume", { name: storedName });
    file = new File(
      [Uint8Array.from(atob(original.data), (c) => c.charCodeAt(0))],
      original.name,
      { type: original.type },
    );
    validateResume(file);
  }
  if (fromPosting) await saveJob();
  if (formUrl(active?.url) !== destination)
    throw Error("Job changed. Recheck the destination.");
  const job = active.id;
  cancelled = false;
  prepared = null;
  $("stopPrep").hidden = false;
  $("stopPrep").scrollIntoView();
  const check = () => {
    batch?.check();
    if (cancelled || job !== active?.id)
      throw Error("Stopped. Check any fields already shared.");
  };
  try {
    message("Opening the application…");
    const [current] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    check();
    const tab =
      current?.url?.split("#")[0] === destination.split("#")[0]
        ? current
        : await chrome.tabs.create({ url: destination });
    boundTab = tab.id;
    let ready = false;
    for (let i = 0; i < 60; i++) {
      check();
      const page = await chrome.tabs.get(tab.id);
      if (
        page.status === "complete" &&
        page.url &&
        page.url !== "about:blank"
      ) {
        if (formUrl(page.url) !== destination)
          throw Error(
            "Unexpected destination. Complete sign-in or verify the page yourself.",
          );
        ready = true;
        break;
      }
      await wait(250);
    }
    if (!ready)
      throw Error("Page still loading. Wait for it and choose Prepare again.");
    const result = await preparePage({
      scan: async () => {
        for (let i = 0; ; i++) {
          try {
            return await scan();
          } catch (error) {
            // Chrome can still be swapping the initial frame after tabs.get
            // reports complete. Retry observation only, never a write.
            const loading = error.message.includes("is showing error page");
            if (i >= 2 && loading)
              throw Error(
                "Chrome could not load this form. Check the page and retry from the saved job.",
              );
            if (
              i >= 2 ||
              (!loading && !error.message.includes("No supported form"))
            )
              throw error;
            await wait(600);
          }
        }
      },
      write: (indices) => interaction("fill", { indices }, indices),
      attach: file ? () => shareResume(file) : null,
      review: reviewPage,
      notice: (text) => {
        message(text);
        batch?.notice(text);
      },
      check,
    });
    check();
    prepared = { job, tab: boundTab, expires: Date.now() + 120000 };
    const { filled, remaining, report } = result;
    const count = remaining.controls.filter((c) => c.field).length;
    const note =
      filled +
      " routine fields verified. " +
      (file ? "Check the file upload. " : "") +
      (report.missing.length
        ? "Needs you: " + report.missing.join(", ")
        : "Check the completed form before submitting.");
    $("progress").textContent = note;
    message(note);
    $("analysis").open = false;
    $("preview").hidden = !count;
    $(count ? "preview" : "summary").scrollIntoView();
    await assistant.observe(
      filled +
        " routine fields verified. " +
        report.missing.length +
        " require attention.",
      "browser",
    );
    // Only known categories go back to chat. Never relay raw form prompts.
    const fields = [
      ...new Set(
        report.missing
          .map((label) => label.toLowerCase().trim())
          .filter((field) => routine.has(field)),
      ),
    ].slice(0, 3);
    return { filled, missing: report.missing.length, fields };
  } finally {
    boundTab = undefined;
    $("stopPrep").hidden = true;
    $("quickFile").value = "";
  }
}
click("prepare", () => prepare(true));
click("prepareSaved", () => prepare(false));
click("companyAssist", async () => {
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  if (!permittedCompanyPage(tab?.url, active?.url))
    throw Error(
      "Open the employer form on the saved site, then click the toolbar icon. For a different site, use manual entry.",
    );
  if (
    !confirm(
      "Only proceed if the employer permits assistance. Inspect the current form on " +
        new URL(tab.url).origin +
        " for " +
        active.label +
        "? You select which fields to share.",
    )
  )
    return;
  await send("authorizeForm", { boundTab: tab.id, expected: tab.url });
  $("finish").hidden = $("assist").hidden = false;
  $("autoTrack").checked = false;
  await scan();
  $("preview").scrollIntoView();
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
  if (job.state === "Applied")
    await assistant.observe(
      "Submission confirmation recorded. Type next for another posting.",
      "done",
    );
  else if (job.state === "Awaiting receipt")
    await assistant.observe(
      "Awaiting confirmation. Check the site before taking any further action.",
      "receipt",
    );
}
click("pause", () => progress(active.state === "Paused" ? "resume" : "pause"));
click("selectAll", () => {
  $("fields")
    .querySelectorAll(
      "input[type=checkbox]:not(:disabled):not([data-individual])",
    )
    .forEach((el) => (el.checked = true));
  count();
});
function validateResume(f) {
  if (!f?.size || f.size > 10485760 || !/\.(pdf|docx)$/i.test(f.name))
    throw Error("Choose a PDF or DOCX up to 10 MiB.");
}
async function encodeResume(f) {
  validateResume(f);
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(Error("Choose the file again."));
    reader.readAsDataURL(f);
  });
  return { name: f.name, type: f.type, data };
}
async function shareResume(f) {
  const result = await send("attach", { file: await encodeResume(f) });
  $("summary").hidden = true;
  message(
    result.resume + " selected on page. Check upload status on the site.",
  );
  await assistant.observe(
    "File selection verified. Check upload status on site before review.",
    "browser",
  );
}
click("attach", () => shareResume($("resume").files[0]));
let inspected, receiptTimer;
async function reviewPage() {
  $("summary").hidden = true;
  const data = await send("reviewPage");
  inspected = JSON.stringify(data);
  $("summaryTitle").textContent = active.label + " · " + data.site;
  $("summaryFields").replaceChildren();
  for (const field of data.fields) node($("summaryFields"), "p", field);
  $("reviewed").disabled = !!data.missing.length;
  $("submitApproved").hidden =
    !data.canSubmit ||
    !!data.missing.length ||
    !["greenhouse", "lever"].includes(data.site);
  $("summary").hidden = false;
  await assistant.observe(
    data.missing.length
      ? data.missing.length +
          " fields need attention. Correct them on site and type review."
      : "Check the actual form, then explicitly approve review below. Only you can submit.",
    "browser",
  );
  if (data.missing.length)
    message(
      "Resolve on the form and review again: " + data.missing.join(", "),
      true,
    );
  return data;
}
click("reviewPage", reviewPage);
click("reviewed", () => finishReview(false));
click("submitApproved", () => finishReview(true));
async function finishReview(submit) {
  const auto = submit || $("autoTrack").checked;
  const job = active;
  if (
    submit &&
    ($("submitApproved").hidden ||
      !confirm(
        "Submit this application now to " +
          job.label +
          "? This sends your information to the employer.",
      ))
  )
    return;
  const data = await send("reviewPage", {
    reviewId: JSON.parse(inspected).reviewId,
  });
  if (data.missing.length || JSON.stringify(data) !== inspected)
    throw Error("Page changed. Review again.");
  if (active !== job || (submit && !data.canSubmit))
    throw Error("Review this job again.");
  // Reserve the attempt durably before any site write. No retries on ambiguity.
  await progress("review", true);
  $("sentResume").value = data.resume;
  if (submit) {
    if (active?.id !== job.id || active.state !== "Awaiting receipt")
      throw Error("Check history first.");
    try {
      const attempt = await send("submitApproved", {
        reviewId: data.reviewId,
        revision: active.revision,
      });
      if (!attempt.attempted) throw Error();
      message("Waiting for site confirmation. Do not submit again.");
    } catch {
      throw Error(
        "Submission outcome unknown. Check the portal before taking any action.",
      );
    }
  }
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
}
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

const assistant = mountAgent({
  send,
  scan,
  candidate,
  select: refreshQueue,
  backgroundRequest: async (kind, task, file) => {
    const encoded = file
      ? await encodeResume(file)
      : kind === "batch" && storedName && $("useBatchResume").checked
        ? await send("approvedResume", { name: storedName })
        : undefined;
    const reuseAnswers = kind === "batch" && $("reuseBatch").checked;
    $("reuseBatch").checked = false;
    const result = await send("background", {
      reuseAnswers,
      kind,
      task,
      file: encoded,
      panel: panelId,
    });
    if (kind === "batch") await refreshQueue().catch(() => {});
    return result;
  },
  validateResume,
  review: reviewPage,
  question: review,
  current: () => active,
});
run(state);

// Send only bounded task summaries, never form values, files or raw DOM.
// Retain the panel identity on reload, but issue a new revision so an old
// dashboard command can never resume automatically.
const panelId = sessionStorage.getItem("pilotPanel") || crypto.randomUUID();
sessionStorage.setItem("pilotPanel", panelId);
let delivery = "";
let previous = "",
  revision = crypto.randomUUID(),
  feedback = "",
  lastTask = "",
  dispatching = false,
  followingWorker = false;
async function inspectSaved(id) {
  const job = (await send("list")).jobs.find((j) => j.id === id);
  if (
    !job ||
    !["Saved", "Preparing"].includes(job.state) ||
    !boardLink(job.url)?.id ||
    !formUrl(job.url)
  )
    return "Check the saved job and its status in Jobs.";
  const tabs = (await chrome.tabs.query({ currentWindow: true })).filter(
    (tab) => formUrl(tab.url) === formUrl(job.url),
  );
  if (tabs.length !== 1)
    return "I need exactly one matching form open in this Chrome window. Check the tabs and try again.";
  await refreshQueue(job.id);
  await chrome.tabs.update(tabs[0].id, { active: true });
  boundTab = tabs[0].id;
  cancelled = false;
  try {
    const result = await reviewPage();
    $("summary").scrollIntoView();
    return result.missing.length
      ? "Please check " +
          result.missing.length +
          " missing fields in the panel. Review the form again after editing."
      : "Please review the form in Chrome and approve it there. You submit personally.";
  } catch {
    return "Please check the open form for sign-in, verification or unsupported fields. Review again in Chrome.";
  } finally {
    boundTab = undefined;
  }
}
async function syncPanel() {
  let delay = 1400;
  try {
    if ($("queue").hidden) return;
    const { watch } = await chrome.storage.local.get("watch");
    const task = assistant.snapshot();
    const identity = JSON.stringify(task);
    if (identity !== lastTask) {
      feedback = "";
      lastTask = identity;
    }
    const busy =
      dispatching ||
      task.busy ||
      document.querySelector("main").inert ||
      !$("editor").hidden;
    const report = {
      ...task,
      panel: panelId,
      busy,
      boards: watch ? (watch.sources || [watch]).length : 0,
      message: (feedback || task.message).slice(0, 800),
    };
    const signature = JSON.stringify(report);
    if (previous !== signature) {
      previous = signature;
      revision = crypto.randomUUID();
    }
    const response = await chrome.runtime.sendMessage({
      action: "sync",
      body: { ...report, revision, delivery },
    });
    if (response?.working !== undefined) {
      $("reply").textContent = response.working;
      if (!task.busy) {
        followingWorker = true;
        $("agent").inert = document.querySelector("main").inert = true;
      }
      return;
    }
    if (followingWorker) {
      followingWorker = false;
      $("agent").inert = document.querySelector("main").inert = false;
      await assistant.restore(true);
      await refreshQueue();
      return;
    }
    if (!response || response.error || response.standby) {
      delay = 4500;
      return;
    }
    if (!response.command) return;
    if (response.delivery) {
      if (delivery === response.delivery) return;
      delivery = response.delivery;
    }
    const { action, text } = response.command;
    if (["pause", "stop"].includes(action)) {
      if (boundTab != null) cancelled = true;
      feedback = (await assistant.dispatch(action, "")) || "";
      lastTask = JSON.stringify(assistant.snapshot());
      delay = 100;
      return;
    }
    if (
      busy ||
      JSON.stringify(assistant.snapshot()) !== identity ||
      document.querySelector("main").inert
    ) {
      feedback = "The active step changed. Check the panel and try again.";
      lastTask = JSON.stringify(assistant.snapshot());
      return;
    }
    dispatching = true;
    delay = 150;
    void (async () => {
      try {
        feedback = "";
        if (action === "inspect") {
          document.querySelector("main").inert = $("agent").inert = true;
          try {
            feedback = await inspectSaved(text);
          } finally {
            document.querySelector("main").inert = $("agent").inert = false;
          }
        } else if (action === "board") {
          await watchAddress(text, "");
          feedback =
            "Board added for hourly checks. Start your search when ready.";
        } else feedback = (await assistant.dispatch(action, text)) || "";
      } catch {
        feedback =
          action === "board"
            ? "Use a public Greenhouse or Lever board URL. Check the five-board limit."
            : "Could not finish. Check Jobs and the Chrome panel before retrying.";
      } finally {
        lastTask = JSON.stringify(assistant.snapshot());
        dispatching = false;
      }
    })();
  } catch {
    delay = 4500;
  } finally {
    setTimeout(syncPanel, delay);
  }
}
setTimeout(syncPanel, 1000);
