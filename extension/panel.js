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
  const value = await chrome.runtime.sendMessage({ action, preview, ...extra });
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
}
click("pair", async () => {
  await send("pair", { code: $("code").value.trim() });
  $("code").value = "";
  await state();
});
click("connect", async () => {
  await send("connect");
  await state();
});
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
  });
  editing(false);
  await scan();
});
run(state);
