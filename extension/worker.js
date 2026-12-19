import { formEngine } from "./detector.js";

const backend = "http://127.0.0.1:8765/api/v1/extension/";
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

async function call(path, body, token) {
  const response = await fetch(backend + path, {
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
  const { token, handle, label, scan } = await storage.get(null);
  if (msg.action === "state")
    return { connected: !!token, pending: !!handle, label };
  if (msg.action === "pair") {
    const data = await call("pair", { value: msg.code });
    await storage.set(data);
    return { label: data.label };
  }
  if (msg.action === "connect") {
    const data = await call("token", { value: handle });
    await storage.remove("handle");
    await storage.set(data);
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
  const [tab] = await chrome.tabs.query({
    active: true,
    lastFocusedWindow: true,
  });
  if (msg.action === "scan") {
    const { documentId, result } = await page(tab, "scan");
    const { site, nonce, controls, reasons } = result;
    const data = await call(
      "previews",
      { site, nonce, controls, work: msg.work || {} },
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
