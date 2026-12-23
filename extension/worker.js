import { permittedCompanyPage, boardLink, monitor, jobUrl } from "./boards.js";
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
  const accessibleName = (e) =>
    (e.getAttribute("aria-labelledby") || "")
      .split(/\s+/)
      .slice(0, 6)
      .map((id) => document.getElementById(id)?.textContent?.trim())
      .filter(Boolean)
      .join(" ");
  const label = (e) =>
    (
      accessibleName(e) ||
      e.getAttribute("aria-label") ||
      e.labels?.[0]?.innerText ||
      e.placeholder ||
      e.name ||
      e.id ||
      e.type ||
      "Custom control"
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
  // Include accessible widgets outside form.elements. Their validation state
  // must block navigation even when the browser reports a valid native form.
  const invalid = (e) => {
    if (
      e.getAttribute("aria-invalid") === "true" ||
      e.validity?.valid === false
    )
      return true;
    if (e.getAttribute("aria-required") !== "true") return false;
    if (e.type === "checkbox") return !e.checked;
    if (e.type === "radio")
      return !controls.some(
        (c) => c.type === "radio" && c.name === e.name && c.checked,
      );
    if (e.matches("[role=checkbox],[role=radio]"))
      return e.getAttribute("aria-checked") !== "true";
    if (e.matches("[role=radiogroup]"))
      return !e.querySelector("[aria-checked=true],input:checked");
    if (e.matches("[role=combobox]") && !e.matches("input,select"))
      return !e.getAttribute("aria-valuetext");
    return !(e.value ?? e.textContent ?? "").trim();
  };
  const widgets = [
    ...forms[0].querySelectorAll(
      "[role=checkbox],[role=radio],[role=radiogroup],[role=combobox],[role=textbox],[aria-invalid=true]",
    ),
  ].filter(
    (el) =>
      !controls.includes(el) &&
      visible(el) &&
      !el.closest("[aria-disabled=true]"),
  );
  if (action === "nextStep") {
    // Never press a submit control or infer navigation from page text alone.
    const form = forms[0];
    const buttons = [...form.querySelectorAll('button[type="button"]')].filter(
      (el) =>
        visible(el) &&
        !el.disabled &&
        el.form === form &&
        !el.closest('[aria-disabled="true"]') &&
        [el.innerText, el.getAttribute("aria-label")].filter(Boolean).length &&
        [el.innerText, el.getAttribute("aria-label")]
          .filter(Boolean)
          .every((v) => /^(next|next step|continue)$/i.test(v.trim())),
    );
    function stage() {
      const values = new Set();
      for (const el of form.querySelectorAll(
        '[aria-current="step"],[role="progressbar"],legend,h2,h3,[role=heading]',
      )) {
        if (!visible(el)) continue;
        const label =
          el.getAttribute("aria-valuetext") ||
          el.getAttribute("aria-label") ||
          el.innerText ||
          "";
        const match = label
          .trim()
          .match(/^(?:step|page|section)\s+(\d+)\s*(?:of|\/)\s*(\d+)\b/i);
        if (match) values.add(Number(match[1]) + "/" + Number(match[2]));
        if (
          el.matches('[aria-current="step"]') &&
          el.parentElement?.matches('ol,[role="list"]')
        ) {
          const steps = [...el.parentElement.children].filter(
            (item) => item.matches("li,[role=listitem]") && visible(item),
          );
          if (steps.includes(el) && steps.length > 1)
            values.add(steps.indexOf(el) + 1 + "/" + steps.length);
        }
      }
      return values.size === 1 ? [...values][0].split("/").map(Number) : [0, 0];
    }
    const [step, total] = stage();
    if (
      buttons.length !== 1 ||
      !step ||
      step >= total ||
      total > 20 ||
      controls.some(invalid) ||
      widgets.some(invalid) ||
      form.querySelector('[aria-busy="true"]')
    )
      return { advanced: false };
    if (globalThis.pilotLastStep >= step) return { advanced: false };
    globalThis.pilotLastStep = step;
    buttons[0].click();
    for (let i = 0; i < 16; i++) {
      await new Promise((r) => setTimeout(r, 250));
      if (location.href !== href) break;
      if (!form.isConnected) break;
      const [next, count] = stage();
      if (
        next === step + 1 &&
        count === total &&
        !form.querySelector("[aria-busy=true]")
      )
        return { advanced: true };
    }
    return { error: "Check the next step manually." };
  }
  const submits = [...forms[0].elements].filter(
    (el) => el.type === "submit" && visible(el) && !el.matches(":disabled"),
  );
  const submitter = submits.length === 1 ? submits[0] : null;
  const canSubmit =
    !!submitter &&
    /^(submit application|submit my application|apply now)$/i.test(
      (submitter.innerText || submitter.value || "").trim(),
    ) &&
    !submitter.formNoValidate &&
    !forms[0].noValidate &&
    !submitter.hasAttribute("formaction") &&
    forms[0].method === "post" &&
    new URL(forms[0].action).origin === location.origin &&
    !forms[0].target &&
    !submitter.formTarget;
  if (action === "reviewPage" || action === "submitApproved") {
    const snapshot = () =>
      JSON.stringify(
        [...controls, ...widgets].map((e) => [
          e.getAttribute("aria-checked"),
          e.getAttribute("aria-valuetext"),
          e.getAttribute("aria-invalid"),
          label(e),
          e.name,
          e.type,
          e.value,
          e.checked,
          e.files?.[0]?.name,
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
        prev.action !== forms[0].action ||
        prev.submitter !== submitter ||
        prev.elements.length !== elements.length ||
        elements.some((el, i) => prev.elements[i] !== el) ||
        prev.files.some(([input, file]) => input.files?.[0] !== file) ||
        prev.data !== snapshot() ||
        controls.some((e, i) => prev.controls[i] !== e)
      )
        return { error: "Form changed. Review again." };
      if (action === "submitApproved") {
        if (
          !canSubmit ||
          prev.used ||
          !prev.approved ||
          Date.now() - prev.created > 120000 ||
          [...controls, ...widgets].some(invalid) ||
          !forms[0].matches(":valid")
        )
          return {
            error: "Cannot verify this submission. Check the portal manually.",
          };
        prev.used = true;
        HTMLFormElement.prototype.requestSubmit.call(forms[0], submitter);
        return { attempted: true };
      }
      prev.approved = true;
      const chosen = snapshot();
      globalThis.pilotSent = null;
      forms[0].addEventListener(
        "submit",
        (e) => {
          if (globalThis.pilotReview?.id !== reviewId) return;
          if (
            e.isTrusted &&
            e.submitter &&
            (navigator.userActivation.isActive ||
              (prev.used && e.submitter === prev.submitter)) &&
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
        created: Date.now(),
        elements,
        submitter,
        action: forms[0].action,
        files: elements
          .filter((e) => e.type === "file")
          .map((e) => [e, e.files?.[0]]),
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
  const missing = [...controls, ...widgets]
    .filter(invalid)
    .map((e) => label(e) || "Custom control");
  return {
    missing: [...new Set(missing)],
    receipt: false,
    reviewId: globalThis.pilotReview?.id,
    canSubmit,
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
    attachable:
      uploads.length === 1 && !uploads[0].files.length && !uploads[0].multiple,
    resume: uploads.length === 1 ? uploads[0].files[0]?.name || "" : "",
  };
}
import { discover, executeBatch } from "./tasks.js";
import { taskReport } from "./agent.js";
import { preparePage, formUrl, routine } from "./prepare.js";
import { formEngine } from "./detector.js";

const backend = "http://127.0.0.1:8765/api/v1/extension/";
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

const hosted = backend.startsWith("https://");
async function call(path, body, token, route) {
  const routing = hosted
    ? route || (await chrome.storage.session.get("route")).route
    : "";
  if (hosted && !/^[0-9a-f]{16}$/.test(routing || ""))
    throw Error("Pair with your hosted account first.");
  const response = await fetch(backend + path, {
    signal: AbortSignal.timeout(
      path === "sync"
        ? 6500
        : ["interpret", "compose"].includes(path)
          ? 65000
          : 30000,
    ),
    method: "POST",
    redirect: "error",
    credentials: "omit",
    headers: {
      "Content-Type": "application/json",
      ...(hosted ? { "X-ApplyPilot-Route": routing } : {}),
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
async function handle(msg, internal = false) {
  const storage = chrome.storage.session;
  const { token, handle, label, scan, queue, profile, resumeName } =
    await storage.get(null);
  if (msg.action === "state")
    return {
      connected: !!token,
      pending: !!handle,
      label,
      queue,
      profile,
      resumeName,
    };
  if (msg.action === "pair") {
    if (hosted && !/^[0-9a-f]{32}$/.test(msg.code))
      throw Error("Use the pairing code from this hosted site.");
    const route = hosted ? msg.code.slice(0, 16) : "";
    const data = await call(
      "pair",
      { value: hosted ? msg.code.slice(16) : msg.code },
      undefined,
      route,
    );
    if (hosted) {
      await storage.clear();
      await chrome.storage.local.remove(["pilotTask", "watch", "discovery"]);
      await chrome.alarms.clear("board");
      await chrome.action.setBadgeText({ text: "" });
    }
    await storage.set({ ...data, route });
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
      if (hosted)
        await chrome.storage.local.remove(["pilotTask", "watch", "discovery"]);
    }
    return {};
  }
  if (!token) throw Error("Pair with your workspace first.");
  if (!internal && queue && msg.action === "background")
    return runTask(msg, token);
  if (!internal && currentRun && msg.action === "interrupt") {
    currentRun.interrupt = msg.mode === "stop" ? "stop" : "pause";
    return { ok: true };
  }
  if (!internal && currentRun && msg.action === "sync")
    return { working: currentRun.task.message };
  if (!internal && currentRun)
    throw Error("A background task is running. Pause before editing.");
  if (msg.action === "sync" && queue) return call("sync", msg.body, token);
  if (msg.action === "profile") return call("profile", {}, token);
  if (msg.action === "saveProfile") {
    const result = await call("profile/save", msg.body, token);
    await storage.remove("scan");
    return result;
  }
  if (
    msg.action === "approvedResume" &&
    queue &&
    resumeName &&
    msg.name === resumeName
  )
    return call("resume", {}, token);
  if (msg.action === "list") return call("queue", {}, token);
  if (msg.action === "assess") return call("assess", msg.body, token);
  if (msg.action === "suggest") return call("suggest", msg.body, token);
  if (["choose", "capture", "progress"].includes(msg.action)) {
    await storage.remove(["scan", "companyPage"]);
    if (msg.action === "choose")
      return call("queue/" + msg.application, {}, token);
    return call(msg.action, msg.body, token);
  }
  const [tab] =
    internal && msg.boundTab != null
      ? [await chrome.tabs.get(msg.boundTab)]
      : await chrome.tabs.query({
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
    [
      "authorizeForm",
      "submitApproved",
      "scan",
      "reviewPage",
      "attach",
      "receipt",
      "fill",
      "nextStep",
    ].includes(msg.action)
  ) {
    const data = await call("queue", {}, token);
    const job = data.jobs.find((j) => j.id === data.active);
    if (!job || job.id !== msg.application)
      throw Error("Select the application again.");
    if (
      ["receipt", "submitApproved"].includes(msg.action)
        ? job.state !== "Awaiting receipt"
        : !["Saved", "Preparing"].includes(job.state)
    )
      throw Error("Check the current stage in the queue.");
    const expected = boardLink(job.url),
      actual = boardLink(tab?.url || "");
    if (
      msg.action === "submitApproved" &&
      (internal ||
        !msg.reviewId ||
        !actual?.id ||
        !["greenhouse", "lever"].includes(actual.portal) ||
        job.revision !== msg.revision)
    )
      throw Error("Check submission history before proceeding.");
    let companyPage;
    if (!expected?.id && !internal && permittedCompanyPage(tab?.url, job.url)) {
      if (["nextStep", "receipt"].includes(msg.action))
        throw Error(
          "Handle navigation and confirmation yourself on this site.",
        );
      const signature = Array.from(
        new Uint8Array(
          await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(tab.url),
          ),
        ),
      ).join(".");
      if (msg.action === "authorizeForm") {
        if (msg.expected !== tab.url || msg.boundTab !== tab.id)
          throw Error("The selected page changed.");
        await storage.remove(["scan", "companyPage"]);
        const [check] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: inspectPage,
          args: [tab.url, null, "scan", null],
        });
        if (!check?.documentId || check.result?.error || check.result?.receipt)
          throw Error(check?.result?.error || "Check this form manually.");
        await storage.set({
          companyPage: {
            job: job.id,
            tab: tab.id,
            signature,
            doc: check.documentId,
            expires: Date.now() + 600000,
          },
        });
        return { approved: true };
      }
      companyPage = (await storage.get("companyPage")).companyPage;
      if (
        !companyPage ||
        companyPage.job !== job.id ||
        companyPage.tab !== tab.id ||
        companyPage.signature !== signature ||
        companyPage.expires <= Date.now()
      )
        throw Error(
          "Choose Review this permitted company form again for the current page.",
        );
    } else if (
      msg.action === "authorizeForm" ||
      !expected?.id ||
      !actual?.id ||
      jobUrl(expected) !== jobUrl(actual)
    )
      throw Error(
        "Open this job’s application form and click the extension icon there.",
      );
    if (
      msg.action !== "receipt" &&
      expected?.portal === "lever" &&
      !new URL(tab.url).pathname.match(/\/apply\/?$/)
    )
      throw Error("Open the Lever application form first.");
    const [read] = await chrome.scripting.executeScript({
      target: companyPage
        ? { tabId: tab.id, documentIds: [companyPage.doc] }
        : { tabId: tab.id },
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
      return {
        ...read.result,
        site: actual?.portal || new URL(tab.url).origin,
      };
  }
  if (msg.action === "scan") {
    if (
      msg.mapping &&
      (!scan ||
        scan.tabId !== tab.id ||
        scan.preview !== msg.preview ||
        (queue && scan.documentId !== inspectedDocument))
    )
      throw Error("The preview changed. Scan again.");
    const { documentId, result } = await page(
      tab,
      "scan",
      { expectedUrl: tab.url, mapping: msg.mapping, prior: scan?.nonce },
      msg.mapping ? scan.documentId : inspectedDocument,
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
    return { site, controls, reasons, layout: result.layout, ...data };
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
  if (msg.action === "interpret") {
    const layout = msg.layout;
    if (msg.visual) {
      const current = await chrome.tabs.get(tab.id);
      if (!current.active || current.url !== tab.url)
        throw Error("Return to the scanned tab.");
      const png = await chrome.tabs.captureVisibleTab(tab.windowId, {
        format: "png",
      });
      const image = await createImageBitmap(await (await fetch(png)).blob());
      const ctx = new OffscreenCanvas(100, 100).getContext("2d");
      ctx.drawImage(image, 0, 0, 100, 100);
      image.close();
      // Collapse each field to a single light/dark bit. Never forward page pixels.
      for (const item of layout) {
        const [x, y, r, b] = item.box;
        if (r <= x || b <= y) continue;
        const pixels = ctx.getImageData(x, y, r - x, b - y).data;
        let sum = 0;
        for (let i = 0; i < pixels.length; i += 4)
          sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
        item.dark = sum < pixels.length * 96;
      }
    }
    return call("interpret", { preview, layout, consent: true }, token);
  }
  if (msg.action === "compose")
    return call(
      "compose",
      { preview, index: msg.index, consent: msg.consent === true },
      token,
    );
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
// The service worker owns an approved run. The side panel is only a client.
// Never serialize resume bytes, form values or the pairing token to disk.
let currentRun;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function prepareInTab({ job, file, notice, check }, send, reuseAnswers) {
  const url = formUrl(job.url);
  if (
    !url ||
    !(await chrome.permissions.contains({
      origins: [new URL(url).origin + "/*"],
    }))
  )
    throw Error("Permission required");
  check();
  const tab = await chrome.tabs.create({ url, active: false });
  let ready = false;
  for (let n = 0; n < 60; n++) {
    check();
    const page = await chrome.tabs.get(tab.id);
    if (page.status === "complete" && page.url && page.url !== "about:blank") {
      if (formUrl(page.url) !== url)
        throw Error("Check sign-in or changed page");
      ready = true;
      break;
    }
    await delay(250);
  }
  if (!ready) throw Error("Check sign-in or page loading");
  let preview,
    uploaded = false,
    filled = 0;
  const tool = (action, options = {}) =>
    send(action, {
      application: job.id,
      boundTab: tab.id,
      preview,
      ...options,
    });
  for (let step = 1; step <= 4; step++) {
    check();
    notice("Inspecting application step " + step);
    const scan = async () => {
      for (let pass = 0; ; pass++) {
        try {
          const data = await tool("scan");
          preview = data.preview;
          return data;
        } catch (e) {
          if (
            pass >= 2 ||
            !/No supported form|showing error page/.test(e.message)
          )
            throw e;
          await delay(600);
        }
      }
    };
    const result = await preparePage({
      reuseAnswers,
      check,
      notice,
      scan,
      write: (indices) => tool("fill", { indices }),
      review: () => tool("reviewPage"),
      attach:
        file && !uploaded
          ? async () => {
              if (!(await tool("reviewPage")).attachable) return;
              check();
              await tool("attach", { file });
              uploaded = true;
            }
          : null,
    });
    check();
    filled += result.filled;
    const { missing } = result.report;
    const unresolved = result.remaining.controls.flatMap((control, i) =>
      result.remaining.layout[i].required &&
      routine.has(control.field) &&
      !result.remaining.reasons[i] &&
      !result.remaining.values[i]?.value
        ? [control.field]
        : [],
    );
    const fields = Array.from(
      new Set(
        [...missing, ...unresolved]
          .map((label) => label.toLowerCase().trim())
          .filter((f) => routine.has(f)),
      ),
    ).slice(0, 3);
    const waiting = result.remaining.controls.some(
      (c, i) =>
        c.field === "question" &&
        !result.remaining.values[i]?.value &&
        result.remaining.layout[i].required,
    );
    if (
      missing.length ||
      waiting ||
      unresolved.length ||
      step === 4 ||
      !(await tool("nextStep")).advanced
    )
      return {
        filled,
        missing: Math.max(missing.length, unresolved.length),
        fields,
        waiting,
        unattached: !!file && !uploaded,
      };
    notice("Verified next page. Checking the new fields.");
  }
}

async function runTask(
  { task, kind, file, panel, reuseAnswers = false },
  token,
) {
  if (currentRun || !["discover", "batch"].includes(kind))
    throw Error("Another search is running.");
  const { watch } = await chrome.storage.local.get("watch");
  if (currentRun) throw Error("Another task started.");
  const run = (currentRun = { task, interrupt: "" });
  const boards = watch ? (watch.sources || [watch]).length : 0;
  const check = () => {
    if (run.interrupt) throw Error("Interrupted");
  };
  const send = async (action, extra = {}) => {
    check();
    if ((await chrome.storage.session.get("token")).token !== token)
      throw Error("Pairing changed");
    check();
    return handle({ action, ...extra }, true);
  };
  const record = async (message, phase) => {
    check();
    task.message = message;
    task.phase = phase;
    task.events = [
      ...task.events,
      new Date().toLocaleTimeString() + " · " + message,
    ].slice(-16);
    await chrome.storage.local.set({ pilotTask: task });
  };
  let timer,
    reporting = false,
    done = false;
  let missed = 0;
  async function pulse() {
    if (reporting || done) return;
    reporting = true;
    try {
      const response = await call(
        "sync",
        {
          ...taskReport(task, true),
          panel,
          revision: crypto.randomUUID(),
          boards,
        },
        token,
      );
      missed = 0;
      if (response.standby) run.interrupt = "pause";
      if (["pause", "stop"].includes(response.command?.action))
        run.interrupt = response.command.action;
    } catch {
      if (++missed >= 3) run.interrupt = "pause";
    } finally {
      reporting = false;
      if (!done) timer = setTimeout(pulse, 1400);
    }
  }
  let result = {};
  try {
    task.completedByWorker = false;
    await chrome.storage.local.set({ pilotTask: task });
    await pulse();
    while (missed && !run.interrupt) {
      clearTimeout(timer);
      await new Promise((resolve) => setTimeout(resolve, 800 * missed));
      await pulse();
    }
    check();
    if (kind === "discover")
      result = await discover(task, { send, check, record });
    else
      await executeBatch(task, {
        send,
        file,
        check,
        record,
        prepareBatch: (opts) => prepareInTab(opts, send, reuseAnswers === true),
      });
  } catch {
    if (!run.interrupt) {
      task.phase = "blocked";
      task.message =
        "Could not finish. Check the posting, network and connection before retrying.";
    }
  } finally {
    done = true;
    clearTimeout(timer);
    try {
      if (run.interrupt === "stop")
        await chrome.storage.local.remove("pilotTask");
      else {
        if (run.interrupt) {
          task.paused = true;
          task.message =
            "Paused. Check open forms and approve only remaining jobs.";
        }
        task.completedByWorker = true;
        await chrome.storage.local.set({ pilotTask: task });
      }
      const final = run.interrupt === "stop" ? null : task;
      await call(
        "sync",
        {
          ...taskReport(final, false),
          panel,
          revision: crypto.randomUUID(),
          boards,
        },
        token,
      ).catch(() => {});
    } finally {
      currentRun = null;
    }
  }
  return { ...result, task: run.interrupt === "stop" ? null : task };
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
            ? hosted
              ? "Check your hosted ApplyPilot connection."
              : "Start the local ApplyPilot server and retry."
            : error.message,
      }),
    );
  return true;
});
