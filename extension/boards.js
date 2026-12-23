// Public posting APIs only. Never forward browser credentials, filters or bank data.
export const hosts = {
  greenhouse: "https://boards-api.greenhouse.io",
  lever: "https://api.lever.co",
};
export function permittedCompanyPage(address, posting = address) {
  try {
    const url = new URL(address),
      job = new URL(posting);
    if (
      url.origin !== job.origin ||
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      job.username ||
      job.password ||
      url.port
    )
      return false;
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    return (
      /\.[a-z]{2,}$/.test(host) &&
      !/\.(local|localhost|internal)$/.test(host) &&
      !/(^|\.)(linkedin\.com|naukri\.com|indeed\.[a-z.]+|wellfound\.com|greenhouse\.io|lever\.co|ashbyhq\.com|myworkdayjobs\.com|workday\.com|workdayjobs\.com|google\.com|microsoftonline\.com|okta\.com|auth0\.com)$/i.test(
        host,
      )
    );
  } catch {
    return false;
  }
}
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

// Parse only text deliberately supplied to the panel. No portal DOM access.
export function pastedJob(text, link = "") {
  const lines = text
    .split(/\r?\n/)
    .map((s) =>
      s
        .trim()
        .replace(
          /^(?:apply(?: now)?|job link|view job|job url)\s*:\s*(?=https:\/\/)/i,
          "",
        ),
    )
    .filter(Boolean);
  const links = [...new Set(lines.filter((s) => /^https:\/\/\S+$/i.test(s)))];
  let url = link.trim() || (links.length === 1 ? links[0] : "");
  if (url) {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password)
      throw Error("Use a public HTTPS job link.");
    if (
      /^(?:www\.)?linkedin\.com$/.test(parsed.hostname) &&
      parsed.pathname.startsWith("/jobs/")
    ) {
      const id =
        parsed.pathname.match(/^\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/)?.[1] ||
        parsed.searchParams.get("currentJobId");
      if (!/^\d+$/.test(id || ""))
        throw Error("Use the specific LinkedIn job link.");
      url = "https://www.linkedin.com/jobs/view/" + id + "/";
    } else url = parsed.origin + parsed.pathname;
  }
  const body = lines.filter(
    (s) =>
      !links.includes(s) && !/^(?:daily |weekly )?job alert[s]?[:!]?$/i.test(s),
  );
  const company = body.find((s) =>
    /^(company|employer|organization)\s*:/i.test(s),
  );
  const role = body.find((s) =>
    /^(job title|role|position|title)\s*:/i.test(s),
  );
  const header = body[0]?.match(/^(.{2,100}?)\s+(?:at|@)\s+(.{2,100})$/i);
  // Only suggest an adjacent company when the first two lines have a
  // recognizable job title and an unambiguous employer name.
  const pair = body.slice(0, 2);
  const titles = pair.filter(
    (line) =>
      line.length <= 100 &&
      /\b(engineer|developer|analyst|architect|designer|manager|consultant|scientist|specialist)\b/i.test(
        line,
      ),
  );
  const firms = pair.filter(
    (line) =>
      line.length <= 100 &&
      /^[\p{L}\d &.'-]+$/u.test(line) &&
      /\b(ltd|limited|llc|inc|labs|systems|technologies|solutions|services)\.?$/i.test(
        line,
      ),
  );
  const distinct =
    titles.length === 1 && firms.length === 1 && titles[0] !== firms[0];
  const value = (line) => line?.replace(/^[^:]+:\s*/, "");
  return {
    url,
    company: value(company) || header?.[2] || (distinct ? firms[0] : ""),
    role: value(role) || value(header?.[1]) || (distinct ? titles[0] : ""),
    posting: body.join("\n"),
  };
}

export async function monitor() {
  const { watch } = await chrome.storage.local.get("watch");
  if (!watch) return;
  const update = { checked: Date.now() };
  const sources = watch.sources || [watch];
  const errors = [];
  update.results = [];
  update.count = 0;
  for (const source of sources) {
    try {
      const list = await postings(source.url);
      const terms = source.filter.toLowerCase().split(/\s+/).filter(Boolean);
      const hits = list.filter((j) =>
        terms.every((t) =>
          (j.role + " " + j.location).toLowerCase().includes(t),
        ),
      );
      update.results.push(...hits.slice(0, 50));
      update.count += hits.length;
    } catch (e) {
      errors.push(source.url + " · " + e.message);
    }
  }
  if (errors.length) update.error = errors.join(" / ");
  if ((await chrome.storage.local.get("watch")).watch?.id === watch.id) {
    await chrome.storage.local.set({ discovery: update });
    await chrome.action.setBadgeText({
      text: update.error ? "!" : update.count ? String(update.count) : "",
    });
  }
}
