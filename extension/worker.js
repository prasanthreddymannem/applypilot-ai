import { boardLink, monitor, jobUrl } from "./boards.js";
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "board") monitor();
});
chrome.runtime.onStartup.addListener(async () => {
  if (
    (await chrome.storage.local.get("watch")).watch &&
    !(await chrome.alarms.get("board"))
  )
    await chrome.alarms.create("board", { periodInMinutes: 60 });
});
// Runs in the isolated top frame. Never return passwords, codes or hidden controls.
async function inspectPage(href, file, action, reviewId) {
  if (location.href !== href)
    return { error: "Page changed. Review it again." };
  const visible = (e) =>
    e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
    !e.closest("[inert],[hidden],[aria-hidden=true]") &&
    e.getBoundingClientRect().width > 2;
  if (
    [
      ...document.querySelectorAll(
        'input[type=password],input[autocomplete=one-time-code],input[name="otp" i],input[aria-label*="verification code" i],iframe[src*="captcha" i]',
      ),
    ].some(
      (e) =>
        visible(e) &&
        !(e.title === "reCAPTCHA" && e.closest(".grecaptcha-badge")),
    )
  )
    return {
      error: "Complete the verification in your browser, then scan again.",
    };
  let forms = [...document.forms].filter((f) =>
    [...f.elements].some(
      (e) =>
        visible(e) &&
        (e.type === "email" ||
          (e.type === "text" &&
            e.id === "email" &&
            f.querySelector("input[type=file]#resume") &&
            f.querySelector("#first_name")) ||
          e.type === "file" ||
          e.tagName === "TEXTAREA" ||
          e.name === "name"),
    ),
  );
  // Later steps may contain only labelled selects and text inputs.
  if (!forms.length && document.forms.length === 1) {
    const form = document.forms[0];
    if (
      [...form.elements].some(
        (el) =>
          visible(el) &&
          ["select-one", "text", "radio"].includes(el.type) &&
          (el.labels?.length ||
            el.hasAttribute("aria-label") ||
            el.hasAttribute("aria-labelledby") ||
            el.closest(
              "[role=group][aria-labelledby],[role=group][aria-label]",
            )),
      )
    )
      forms = [form];
  }
  const label = (e) =>
    (
      e.getAttribute("aria-label") ||
      e.labels?.[0]?.innerText ||
      e.placeholder ||
      e.name ||
      e.id ||
      e.type
    )
      .trim()
      .slice(0, 120);
  const receipt = [
    ...document.querySelectorAll(
      "h1,h2,[role=status],.application-confirmation",
    ),
  ]
    .filter(visible)
    .some((el) =>
      /^(?:your application (?:has been (?:submitted|received)|was submitted)|application submitted|thank you for applying|application received)[.!]?$/i.test(
        el.innerText.trim(),
      ),
    );
  if (!forms.length) {
    return {
      receipt,
      witnessed: !!reviewId && globalThis.pilotSent === reviewId,
      error: receipt
        ? undefined
        : "No supported form or clear receipt. Check the portal manually.",
    };
  }
  if (receipt)
    return {
      error: "An existing confirmation is visible. Check history first.",
    };
  if (forms.length !== 1)
    return { error: "Multiple forms found. Review the correct one manually." };
  const controls = [...forms[0].elements].filter(
    (e) =>
      !e.disabled &&
      /^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) &&
      !["password", "hidden", "button", "submit", "reset"].includes(e.type) &&
      visible(e),
  );
  const uploads = [...forms[0].elements].filter((e) => {
    if (
      e.type !== "file" ||
      e.disabled ||
      e.closest("[inert],[hidden],[aria-hidden=true]")
    )
      return false;
    const description = [label(e), e.name, e.id]
      .join(" ")
      .replace(/[_-]/g, " ");
    const linked =
      [...e.labels].some(visible) &&
      ["resume", "resume-upload-input"].includes(e.id);
    const wrapper = e.parentElement;
    const button = wrapper?.querySelector(":scope > button[type=button]");
    const styledResume =
      e.id === "resume" &&
      e.classList.contains("visually-hidden") &&
      wrapper.querySelectorAll("input[type=file]").length === 1 &&
      wrapper.querySelector("label[for=resume]") &&
      button &&
      visible(button) &&
      button.innerText.trim() === "Attach";
    return (
      (visible(e) || linked || styledResume) &&
      /\b(resume|cv)\b|résumé/i.test(description) &&
      !/cover|additional|letter/i.test(description)
    );
  });
  if (uploads.length === 1 && !controls.includes(uploads[0]))
    controls.push(uploads[0]);
  if (action === "reviewPage") {
    const snapshot = () =>
      JSON.stringify(
        controls.map((e) => [
          label(e),
          e.name,
          e.type,
          e.value,
          e.checked,
          e.files?.[0]?.size,
          e.files?.[0]?.lastModified,
          e.required,
          e.disabled,
          e.selectedOptions && Array.from(e.selectedOptions, (o) => o.value),
        ]),
      );
    const elements = Array.from(forms[0].elements);
    const unchanged = () =>
      location.href === href &&
      forms[0].elements.length === elements.length &&
      elements.every((el, i) => forms[0].elements[i] === el);
    if (reviewId) {
      const prev = globalThis.pilotReview;
      if (
        !prev ||
        prev.id !== reviewId ||
        prev.form !== forms[0] ||
        prev.data !== snapshot() ||
        controls.some((e, i) => prev.controls[i] !== e)
      )
        return { error: "Form changed. Review again." };
      const chosen = snapshot();
      globalThis.pilotSent = null;
      forms[0].addEventListener(
        "submit",
        (e) => {
          if (globalThis.pilotReview?.id !== reviewId) return;
          if (
            e.isTrusted &&
            e.submitter &&
            navigator.userActivation.isActive &&
            unchanged() &&
            chosen === snapshot()
          )
            globalThis.pilotSent = reviewId;
          delete globalThis.pilotReview;
        },
        { once: true, capture: true },
      );
    } else {
      globalThis.pilotReview = {
        id: crypto.randomUUID(),
        controls,
        form: forms[0],
        data: snapshot(),
      };
    }
  }
  if (file) {
    const target = uploads[0];
    if (uploads.length !== 1 || target.files.length || target.multiple)
      return {
        error:
          "Choose the resume on the website. No unique empty, visible resume input.",
      };
    const transfer = new DataTransfer();
    const bytes = Uint8Array.from(atob(file.data), (v) => v.charCodeAt(0));
    transfer.items.add(new File([bytes], file.name, { type: file.type }));
    target.files = transfer.files;
    for (const name of ["input", "change"])
      target.dispatchEvent(new Event(name, { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 350));
    if (
      !target.isConnected ||
      target.files[0]?.size !== bytes.length ||
      target.files[0]?.name !== file.name ||
      !target.validity.valid
    )
      return {
        error:
          "Attachment could not be verified. Check the page before retrying.",
      };
  }
  const missing = controls
    .filter(
      (e) =>
        !e.validity.valid ||
        e.getAttribute("aria-invalid") === "true" ||
        (e.getAttribute("aria-required") === "true" && !e.value),
    )
    .map(label);
  return {
    missing: [...new Set(missing)],
    receipt: false,
    reviewId: globalThis.pilotReview?.id,
    fields: controls.map(
      (e) =>
        (uploads.includes(e)
          ? "Resume"
          : e.type === "file" && /^cover[_-]letter$/i.test(e.id)
            ? "Cover letter"
            : label(e)) +
        " · " +
        (e.type === "file"
          ? e.files[0]?.name || "empty"
          : /radio|checkbox/.test(e.type)
            ? e.checked
              ? "checked"
              : "unchecked"
            : e.value
              ? "entered"
              : "empty"),
    ),
    resume: uploads.length === 1 ? uploads[0].files[0]?.name || "" : "",
  };
}
import { formEngine } from "./detector.js";

const backend = "http://127.0.0.1:8765/api/v1/extension/";
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

async function call(path, body, token) {
  const response = await fetch(backend + path, {
    ...(path === "assess" ? { signal: AbortSignal.timeout(30000) } : {}),
    method: "POST",
    redirect: "error",
    credentials: "omit",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.detail || "Request failed");
  return data;
}
async function page(tab, command, payload, documentId) {
  if (
    !tab?.id ||
    !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/)/.test(tab.url || "")
  )
    throw Error("Open an HTTPS form and click the extension icon again.");
  const [injection] = await chrome.scripting.executeScript({
    target: documentId
      ? { tabId: tab.id, documentIds: [documentId] }
      : { tabId: tab.id },
    func: formEngine,
    args: [command, payload || {}],
    world: "ISOLATED",
  });
  if (!injection?.result || injection.result.error)
    throw Error(injection?.result?.error || "Unable to inspect this form.");
  return injection;
}
async function handle(msg) {
  const storage = chrome.storage.session;
  const { token, handle, label, scan, queue, profile } =
    await storage.get(null);
  if (msg.action === "state")
    return { connected: !!token, pending: !!handle, label, queue, profile };
  if (msg.action === "pair") {
    const data = await call("pair", { value: msg.code });
    await storage.set(data);
    return { label: data.label };
  }
  if (msg.action === "connect") {
    if (token) return { label, queue };
    const data = await call("token", { value: handle });
    await storage.set(data);
    await storage.remove("handle");
    return { label: data.label };
  }
  if (msg.action === "disconnect") {
    try {
      if (token) await call("disconnect", {}, token);
    } finally {
      await storage.clear();
    }
    return {};
  }
  if (!token) throw Error("Pair with your workspace first.");
  if (msg.action === "sync" && queue) return call("sync", msg.body, token);
  if (msg.action === "profile") return call("profile", {}, token);
  if (msg.action === "saveProfile") {
    const result = await call("profile/save", msg.body, token);
    await storage.remove("scan");
    return result;
  }
  if (msg.action === "list") return call("queue", {}, token);
  if (msg.action === "assess") return call("assess", msg.body, token);
  if (msg.action === "suggest") return call("suggest", msg.body, token);
  if (["choose", "capture", "progress"].includes(msg.action)) {
    await storage.remove("scan");
    if (msg.action === "choose")
      return call("queue/" + msg.application, {}, token);
    return call(msg.action, msg.body, token);
  }
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  if (msg.boundTab != null && (!queue || tab?.id !== msg.boundTab))
    throw Error("You switched tabs. Return to the application to continue.");
  if (
    tab?.url &&
    /(^|\.)(linkedin|naukri)\.com$/i.test(new URL(tab.url).hostname)
  )
    throw Error(
      "Use Discover jobs to paste an alert. Complete this portal’s form directly.",
    );
  let inspectedDocument;
  if (
    queue &&
    ["scan", "reviewPage", "attach", "receipt", "fill"].includes(msg.action)
  ) {
    const data = await call("queue", {}, token);
    const job = data.jobs.find((j) => j.id === data.active);
    if (!job || job.id !== msg.application)
      throw Error("Select the application again.");
    if (
      msg.action === "receipt"
        ? job.state !== "Awaiting receipt"
        : !["Saved", "Preparing"].includes(job.state)
    )
      throw Error("Check the current stage in the queue.");
    const expected = boardLink(job.url),
      actual = boardLink(tab?.url || "");
    if (!expected?.id || !actual?.id || jobUrl(expected) !== jobUrl(actual))
      throw Error(
        "Open this job’s hosted form and click the extension icon there. For other sites use manual entry.",
      );
    if (
      msg.action !== "receipt" &&
      expected.portal === "lever" &&
      !new URL(tab.url).pathname.match(/\/apply\/?$/)
    )
      throw Error("Open the Lever application form first.");
    const [read] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: inspectPage,
      args: [
        tab.url,
        msg.action === "attach" ? msg.file : null,
        msg.action,
        msg.reviewId || null,
      ],
    });
    if (!read?.result || read.result.error)
      throw Error(read?.result?.error || "Page changed. Reopen the form.");
    inspectedDocument = read.documentId;
    if (msg.action !== "receipt" && read.result.receipt)
      throw Error("Check for an existing submission before proceeding.");
    if (!["scan", "fill"].includes(msg.action))
      return { ...read.result, site: actual.portal };
  }
  if (msg.action === "scan") {
    const { documentId, result } = await page(
      tab,
      "scan",
      { expectedUrl: tab.url },
      inspectedDocument,
    );
    const { site, nonce, controls, reasons } = result;
    const data = await call(
      "previews",
      {
        site,
        nonce,
        controls,
        work: msg.work || {},
        application: msg.application,
      },
      token,
    );
    await storage.set({
      scan: { tabId: tab.id, documentId, site, nonce, preview: data.preview },
    });
    return { site, controls, reasons, ...data };
  }
  if (msg.action === "undo") return (await page(tab, "undo")).result;
  if (
    !scan ||
    scan.tabId !== tab.id ||
    msg.preview !== scan.preview ||
    new URL(tab.url).origin !== scan.site
  )
    throw Error("Tab changed. Scan again.");
  const { nonce, site, preview, documentId } = scan;
  if (msg.action === "review")
    return call("questions", { preview, index: msg.index }, token);
  if (msg.action === "approve")
    return call(
      "approvals",
      {
        preview,
        index: msg.index,
        text: msg.text,
        sources: msg.sources,
        parent: msg.parent,
        reusable: msg.reusable,
      },
      token,
    );
  if (msg.action === "fill") {
    const values = await call(
      "fills",
      { nonce, site, preview, indices: msg.indices },
      token,
    );
    await storage.remove("scan");
    return (await page(tab, "fill", { nonce, values }, documentId)).result;
  }
  throw Error("Unsupported request.");
}
chrome.runtime.onMessage.addListener((msg, sender, send) => {
  if (
    sender.id !== chrome.runtime.id ||
    sender.url !== chrome.runtime.getURL("panel.html")
  )
    return false;
  handle(msg)
    .then(send)
    .catch((error) =>
      send({
        error:
          error.message === "Failed to fetch"
            ? "Start the local ApplyPilot server and retry."
            : error.message,
      }),
    );
  return true;
});
