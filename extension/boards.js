// Public posting APIs only. Never forward browser credentials, filters or bank data.
export const hosts = {
  greenhouse: "https://boards-api.greenhouse.io",
  lever: "https://api.lever.co",
};
export function boardLink(value) {
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password)
    return null;
  let match;
  if (
    ["boards.greenhouse.io", "job-boards.greenhouse.io"].includes(url.hostname)
  ) {
    match = url.pathname.match(/^\/([\w-]+)(?:\/jobs\/(\d+))?\/?$/);
    if (match) return { portal: "greenhouse", board: match[1], id: match[2] };
  }
  if (url.hostname === "jobs.lever.co") {
    match = url.pathname.match(
      /^\/([\w-]+)(?:\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(?:\/apply)?)?\/?$/i,
    );
    if (match) return { portal: "lever", board: match[1], id: match[2] };
  }
  return null;
}
export function jobUrl({ portal, board, id }, apply = false) {
  if (portal === "greenhouse")
    return (
      "https://job-boards.greenhouse.io/" +
      board +
      "/jobs/" +
      id +
      (apply ? "#app" : "")
    );
  return "https://jobs.lever.co/" + board + "/" + id + (apply ? "/apply" : "");
}
function plain(raw) {
  const entities = {
    amp: "&",
    lt: "<",
    gt: ">",
    nbsp: " ",
    quot: '"',
    apos: "'",
    ndash: "–",
    mdash: "—",
  };
  const decode = (s) =>
    s.replace(/&(#\d+|#x[\da-f]+|\w+);/gi, (all, key) => {
      if (key.startsWith("#")) {
        const n = Number(key.slice(1).replace(/^x/i, "0x"));
        return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
      }
      return Object.hasOwn(entities, key) ? entities[key] : all;
    });
  // Greenhouse can return entity-escaped HTML. Never mount posting HTML.
  return decode(
    decode(raw || "")
      .replace(/<(?:br|\/(?:p|li|div|h[1-6]))\b[^>]*>/gi, "\n")
      .replace(/<\/?[a-z][^>]*>/gi, " "),
  )
    .split("\n")
    .map((x) => x.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}
export async function postings(source) {
  const ref = boardLink(source);
  if (!ref)
    throw Error("Use a public Greenhouse or Lever board or posting link.");
  const { portal, board, id } = ref,
    gh = portal === "greenhouse";
  const path = gh ? "/v1/boards/" + board + "/jobs" : "/v0/postings/" + board;
  const url =
    hosts[portal] + path + (id ? "/" + id : "") + (gh ? "" : "?mode=json");
  const res = await fetch(url, {
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok)
    throw Error(
      "Board returned " +
        res.status +
        ". Check the link or paste the posting manually.",
    );
  const body = await res.json();
  const jobs = id ? [body] : gh ? body.jobs : body;
  if (!Array.isArray(jobs)) throw Error("Unrecognized board response.");
  return jobs.flatMap((j) => {
    const key = String(j.id);
    const role = gh ? j.title : j.text;
    const location = gh ? j.location?.name : j.categories?.location;
    const canonical = jobUrl({ ...ref, id: key });
    if (
      typeof role !== "string" ||
      !role.trim() ||
      boardLink(canonical)?.id !== key ||
      (id && id !== key)
    )
      return [];
    const result = { url: canonical, role, location: location || "" };
    if (!id) return [result];
    const bodyText = gh
      ? plain(j.content)
      : [
          j.descriptionPlain || plain(j.description),
          ...(j.lists || []).flatMap((l) => [l.text, plain(l.content)]),
          j.additionalPlain || plain(j.additional),
          j.salaryDescriptionPlain,
          j.salaryRange &&
            [
              j.salaryRange.min,
              j.salaryRange.max,
              j.salaryRange.currency,
              j.salaryRange.interval,
            ]
              .filter(Boolean)
              .join(" "),
        ]
          .filter(Boolean)
          .join("\n");
    if (!bodyText)
      throw Error("Description unavailable. Paste the posting manually.");
    const posting = [location && "Location: " + location, bodyText]
      .filter(Boolean)
      .join("\n");
    return [
      {
        ...result,
        company: j.company_name || board,
        posting,
        requisition: [portal, board, id].join("/"),
      },
    ];
  });
}

export async function monitor() {
  const { watch } = await chrome.storage.local.get("watch");
  if (!watch) return;
  const update = { checked: Date.now() };
  try {
    const list = await postings(watch.url);
    const terms = watch.filter.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = list.filter((j) =>
      terms.every((t) => (j.role + " " + j.location).toLowerCase().includes(t)),
    );
    update.results = hits.slice(0, 50);
    update.count = hits.length;
  } catch (e) {
    update.error = e.message;
  }
  if ((await chrome.storage.local.get("watch")).watch?.id === watch.id) {
    await chrome.storage.local.set({ discovery: update });
    await chrome.action.setBadgeText({
      text: update.error ? "!" : update.count ? String(update.count) : "",
    });
  }
}
