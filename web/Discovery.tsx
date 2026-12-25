import { useEffect, useState } from "react";
import type { Job } from "./Jobs";

type Goal = {
  boards: string[];
  supervise: boolean;
  role: string;
  city: string;
  link: string;
  minimum: number;
  junior: boolean;
  skill: string;
  mode: string;
  exclude: string;
  no_move: boolean;
  recent: boolean;
  avoid: string;
  repeat: "once" | "hourly" | "morning";
  zone: number;
};
type Hit = {
  savedId?: string;
  job: Job;
  city: string;
  date: string;
  fit: {
    matched: number;
    related: number;
    missing: number;
    checks: string[];
    gaps: string[];
  };
  preferences: string[];
  pay: string;
};
type Search = {
  queued?: string[];
  goal?: Goal;
  hosted: boolean;
  message?: string;
  due?: number | null;
  revision?: string;
  issues?: string[];
  results?: Hit[];
  history?: { at: number; message: string }[];
};
type Api = (path: string, method?: string, body?: unknown) => Promise<any>;
const empty: Goal = {
  boards: [],
  supervise: false,
  role: "",
  city: "",
  link: "",
  minimum: 0,
  junior: false,
  skill: "",
  mode: "",
  exclude: "",
  no_move: false,
  recent: false,
  avoid: "",
  repeat: "once",
  zone: 0,
};
function parseGoal(text: string, previous?: Goal): Goal {
  const goal = { ...empty, zone: new Date().getTimezoneOffset() };
  if (text.startsWith("https://")) {
    const u = new URL(text);
    goal.link = u.origin + u.pathname;
    return goal;
  }
  const min = text.match(
    /(?:minimum|at least|above|over|nothing below)?\s*(\d+(?:\.\d+)?)\s*lpa/i,
  );
  goal.supervise =
    /\b(?:prepare (?:my |the )?applications|autopilot|auto.?queue)\b/i.test(
      text,
    );
  text = text.replace(
    /\b(?:and )?(?:prepare (?:my |the )?applications|autopilot|auto.?queue)\b/gi,
    "",
  );
  goal.minimum = Number(min?.[1] || 0);
  goal.recent = /last 24 hours|past 24 hours|today/i.test(text);
  goal.repeat = /every morning|daily|each morning/i.test(text)
    ? "morning"
    : /every hour|hourly/i.test(text)
      ? "hourly"
      : "once";
  goal.junior = /avoid senior|no senior|exclude senior/i.test(text);
  goal.mode =
    text
      .match(/\b(remote|hybrid|on-?site)\b/i)?.[1]
      .toLowerCase()
      .replace("-", "") || "";
  goal.skill = text.match(/\b(?:with|using)\s+([\w+#.]+)/i)?.[1] || "";
  goal.no_move = /avoid.*relocation|no relocation|without relocation/i.test(
    text,
  );
  const clean = text
    .toLowerCase()
    .replace(/\b(reset filters|start fresh)\b/g, "")
    .replace(min?.[0].toLowerCase() || "", "")
    .replace(
      /\b(?:remote|hybrid|on-?site|(?:with|using)\s+[\w+#.]+|(?:and )?(?:jobs )?requiring relocation|(?:no|without|avoid) relocation)\b/g,
      "",
    )
    .replace(
      /(?:posted )?(?:in the )?(?:last 24 hours|past 24 hours|today|every morning|daily|each morning|every hour|hourly)|(?:avoid|no|exclude) senior(?: positions| roles| jobs)?|suitable for my experience/g,
      "",
    )
    .replace(
      /^(?:please )?(?:find|show me|search for|look for|search|monitor|watch)\s+/,
      "",
    )
    .replace(
      /\b(?:jobs?|openings|positions|roles|relevant|suitable|opportunities|matching)\b/g,
      "",
    )
    .replace(/[,!.?]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
  const [role, city] = clean.split(/\s+in\s+/);
  goal.role = role.replace(/[, ]+$/, "");
  goal.city = (city || "").replace(/[, ]+$/, "");
  if (!goal.role && previous && !previous.link)
    return {
      ...previous,
      repeat: goal.repeat === "once" ? previous.repeat : goal.repeat,
      junior: goal.junior || previous.junior,
      no_move: goal.no_move || previous.no_move,
      mode: goal.mode || previous.mode,
      minimum: goal.minimum || previous.minimum,
      recent: goal.recent || previous.recent,
    };
  if (
    previous &&
    !previous.link &&
    !/\b(reset filters|start fresh)\b/i.test(text)
  ) {
    goal.boards = previous.boards || [];
    goal.avoid = previous.avoid;
    goal.no_move ||= previous.no_move;
    goal.junior ||= previous.junior;
    goal.minimum = min ? goal.minimum : previous.minimum;
    goal.mode ||= previous.mode;
    goal.exclude ||= previous.exclude;
    goal.city ||= previous.city;
  }
  return goal;
}

export function useDiscovery(
  api: Api,
  visible: boolean,
  go: (place: string, id?: string) => void,
  preview?: (ids: string[]) => Promise<void>,
) {
  const [loaded, setLoaded] = useState(false);
  const [task, setTask] = useState<Search>({ hosted: false });
  const [draft, setDraft] = useState<Goal>();
  const [error, setError] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setChosen([]);
  }, [task.revision]);
  const searching = task.due != null && task.due <= Date.now() / 1000;
  useEffect(() => {
    if (!visible) return;
    let current = true;
    const poll = () =>
      api("discovery")
        .then((s) => {
          if (current) {
            setTask(s);
            setLoaded(true);
          }
        })
        .catch(() => {
          if (current) setError("Could not refresh public searches.");
        });
    void poll();
    const timer = setInterval(poll, busy || searching ? 2400 : 30000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [visible, busy, searching]);
  async function perform(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check the search and retry.");
    } finally {
      setBusy(false);
    }
  }
  function control(action: string, until = 0) {
    return (async () => {
      try {
        setTask(
          await api(
            "discovery/" +
              action +
              "?revision=" +
              task.revision +
              "&until=" +
              until,
            "POST",
          ),
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not update search.");
      }
    })();
  }
  function request(text: string, filters?: Partial<Goal>) {
    try {
      const parsed = { ...parseGoal(text, task.goal), ...filters };
      if (
        text &&
        loaded &&
        !task.revision &&
        !parsed.supervise &&
        !busy &&
        parsed.repeat === "once" &&
        (parsed.link || (parsed.role && parsed.city))
      ) {
        setDraft(undefined);
        void perform(async () => {
          setTask(await api("discovery", "POST", parsed));
        });
        return;
      }
      setDraft(parsed);
      setError("");
    } catch {
      setError("Check the posting link.");
    }
  }
  function command(text: string) {
    const previous = draft || task.goal;
    if (previous && !previous.link) {
      const city = text.match(
        /^(?:instead |only |now )?(?:search |look |find jobs )?in ([a-z .-]{2,60}?)(?: instead)?$/i,
      );
      const minimum = text.match(
        /^(?:minimum|at least|nothing below|change (?:my )?minimum to)\s+(\d+(?:\.\d+)?)\s*lpa$/i,
      );
      const company = text.match(
        /^(?:exclude|avoid|skip) (?:employer|company) (.{1,80})$/,
      );
      const preferences =
        /^(avoid senior|exclude senior|no senior|avoid relocation|no relocation|only remote|remote only|hybrid only|no management)/.test(
          text,
        );
      if (city || minimum || company || preferences) {
        const next = { ...previous };
        if (city) next.city = city[1];
        if (minimum) next.minimum = Number(minimum[1]);
        if (company)
          next.avoid = [
            ...new Set([
              ...previous.avoid.split(",").map((s) => s.trim()),
              company[1],
            ]),
          ]
            .filter(Boolean)
            .join(", ");
        if (preferences) {
          if (text.includes("senior")) next.junior = true;
          if (text.includes("relocation")) next.no_move = true;
          if (text.includes("remote")) next.mode = "remote";
          if (text.includes("hybrid")) next.mode = "hybrid";
          if (text.includes("management")) next.exclude = "management";
        }
        setDraft(next);
        setError("");
        return true;
      }
    }
    if (!task.revision) return false;
    const pause = text.match(
      /^pause (?:my )?(?:job )?search until (sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/,
    );
    if (pause) {
      if (task.goal?.repeat === "once") {
        setError("Timed pauses require a recurring search.");
        return true;
      }
      const when = new Date();
      const day = "sunday monday tuesday wednesday thursday friday saturday"
        .split(" ")
        .indexOf(pause[1]);
      when.setDate(when.getDate() + ((day - when.getDay() + 7) % 7 || 7));
      when.setHours(8, 0, 0, 0);
      void control("pause", Math.floor(+when / 1000));
      return true;
    }
    const action = text.match(
      /^(pause|resume|cancel|stop) (?:my )?(?:job )?search$/,
    );
    if (action) {
      void control(action[1] === "stop" ? "cancel" : action[1]);
      return true;
    }
    return false;
  }
  const selections =
    task.results?.filter((hit) => chosen.includes(hit.job.url)) || [];
  async function save(job: Job) {
    const queued = task.results?.find(
      (hit) => hit.job.url === job.url,
    )?.savedId;
    if (queued) return queued;
    if (saved[job.url]) return saved[job.url];
    const id = crypto.randomUUID();
    await api("applications?key=" + id, "POST", job);
    setSaved((old) => ({ ...old, [job.url]: id }));
    return id;
  }
  const card = (
    <>
      {error && <p role="alert">{error}</p>}
      {draft && (
        <form
          className="matchCard"
          onSubmit={(e) => {
            e.preventDefault();
            void perform(async () => {
              setTask(
                await api("discovery", "POST", {
                  ...draft,
                  boards: (draft.boards || [])
                    .map((s) => s.trim())
                    .filter(Boolean),
                }),
              );
              setDraft(undefined);
            });
          }}
        >
          <strong>
            {draft.link ? "Read public posting" : "Search public boards"}
          </strong>
          {draft.link ? (
            <p>{draft.link}</p>
          ) : (
            <>
              <label>
                Role
                <input
                  required
                  maxLength={80}
                  value={draft.role}
                  onChange={(e) => setDraft({ ...draft, role: e.target.value })}
                />
              </label>
              <label>
                Location (optional)
                <input
                  maxLength={80}
                  value={draft.city}
                  onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                />
              </label>
              <label>
                Required keyword
                <input
                  maxLength={60}
                  value={draft.skill || ""}
                  onChange={(e) =>
                    setDraft({ ...draft, skill: e.target.value })
                  }
                />
              </label>
              <label>
                Work mode
                <select
                  value={draft.mode || ""}
                  onChange={(e) => setDraft({ ...draft, mode: e.target.value })}
                >
                  {["", "remote", "hybrid", "onsite"].map((v) => (
                    <option key={v} value={v}>
                      {v || "Any"}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Skip roles
                <select
                  value={draft.exclude || ""}
                  onChange={(e) =>
                    setDraft({ ...draft, exclude: e.target.value })
                  }
                >
                  {["", "junior", "internship", "management"].map((v) => (
                    <option key={v} value={v}>
                      {v || "None"}
                    </option>
                  ))}
                </select>
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!draft.no_move}
                  onChange={(e) =>
                    setDraft({ ...draft, no_move: e.target.checked })
                  }
                />
                Skip explicit relocation requirements
              </label>
              <label>
                Minimum LPA · unknown pay stays in results
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  max="999"
                  value={draft.minimum}
                  onChange={(e) =>
                    setDraft({ ...draft, minimum: Number(e.target.value) })
                  }
                />
              </label>
              <label>
                Skip companies or board names, separated by commas
                <input
                  maxLength={200}
                  value={draft.avoid}
                  onChange={(e) =>
                    setDraft({ ...draft, avoid: e.target.value })
                  }
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={draft.junior}
                  onChange={(e) =>
                    setDraft({ ...draft, junior: e.target.checked })
                  }
                />
                Exclude senior and leadership roles
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={draft.recent}
                  onChange={(e) =>
                    setDraft({ ...draft, recent: e.target.checked })
                  }
                />
                Published within 24 hours · requires a publication date
              </label>
              <label>
                While the server runs
                <select
                  value={draft.repeat}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      repeat: e.target.value as Goal["repeat"],
                    })
                  }
                >
                  <option value="once">Once</option>
                  <option value="hourly">Hourly</option>
                  <option value="morning">
                    Every morning at 8 (current UTC offset)
                  </option>
                </select>
              </label>
              <label>
                Additional public boards (optional)
                <textarea
                  rows={2}
                  placeholder="One Greenhouse, Lever or Ashby board URL per line"
                  value={(draft.boards || []).join("\n")}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      boards: e.target.value.split(/\r?\n/),
                    })
                  }
                />
              </label>
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!draft.supervise}
                  onChange={(e) =>
                    setDraft({ ...draft, supervise: e.target.checked })
                  }
                />
                Supervised Autopilot · shortlist and prepare
              </label>
              {draft.supervise && (
                <p>
                  Save up to three Greenhouse or Lever matches with verified
                  skills and no flagged conflicts. Your paired Chrome panel will
                  preview them when idle. Approve the batch before sharing. You
                  review and submit each form.
                </p>
              )}
              <small>
                Checks Stripe, Veeva (up to 100), Databricks, Grafana Labs,
                Cloudflare, GitLab and Elastic when available. Reviews
                up to 12 listings and shows up to 6 matches.
              </small>
            </>
          )}
          {task.revision && (
            <p>
              Check the filters carried over from your last search. Running this
              replaces its schedule.
            </p>
          )}
          <div className="quickReplies">
            <button disabled={busy}>
              {busy ? "Searching…" : draft.link ? "Read job" : "Run search"}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setDraft(undefined)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {task.goal && (
        <div className="matchCard">
          <strong>
            {task.goal.role || "Linked posting"} {task.goal.city} ·{" "}
            {task.message}
          </strong>
          {!!task.queued?.length && (
            <div className="quickReplies">
              {preview ? (
                <button disabled={busy} onClick={() => preview(task.queued!)}>
                  Review in Chrome
                </button>
              ) : (
                <button className="secondary" onClick={() => go("pair")}>
                  Connect Chrome for preparation
                </button>
              )}
              <button className="plain" onClick={() => go("jobs")}>
                View saved jobs
              </button>
            </div>
          )}
          {!!task.due && (
            <p>Next check {new Date(task.due * 1000).toLocaleString()}</p>
          )}
          {task.goal.link && !searching && !task.results?.length && (
            <button
              className="secondary"
              onClick={() => go("jobs", task.goal!.link)}
            >
              Use this link and paste the posting
            </button>
          )}
          {task.issues?.map((issue) => (
            <p key={issue}>{issue}</p>
          ))}
          <div className="quickReplies">
            {task.goal.repeat !== "once" && (
              <button
                disabled={busy}
                onClick={() => control(task.due == null ? "resume" : "pause")}
              >
                {task.due == null ? "Resume" : "Pause"}
              </button>
            )}
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setDraft(task.goal)}
            >
              Edit search
            </button>
            <button className="plain" onClick={() => control("cancel")}>
              Stop and clear
            </button>
          </div>
          {!!selections.length && (
            <div className="quickReplies">
              <button
                disabled={busy}
                onClick={() =>
                  perform(async () => {
                    const ids = [];
                    for (const hit of selections) ids.push(await save(hit.job));
                    setChosen([]);
                    if (preview) await preview(ids);
                    else go("jobs");
                  })
                }
              >
                {preview
                  ? "Preview selected jobs in Chrome"
                  : "Save selected to Jobs"}{" "}
                ({selections.length})
              </button>
            </div>
          )}
          {task.results?.map(
            ({ job, city, date, fit, pay, preferences, savedId }) => (
              <details key={job.url}>
                <summary>
                  {job.role} · {job.company} · {city}
                </summary>
                {(!preview ||
                  !job.url.startsWith("https://jobs.ashbyhq.com/")) && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={chosen.includes(job.url)}
                      disabled={
                        busy ||
                        (selections.length >= 3 && !chosen.includes(job.url))
                      }
                      onChange={(e) =>
                        setChosen(
                          e.target.checked
                            ? [...selections.map((s) => s.job.url), job.url]
                            : chosen.filter((url) => url !== job.url),
                        )
                      }
                    />
                    Select for batch (up to 3)
                  </label>
                )}
                <p>
                  {date && new Date(date).toLocaleDateString()} {pay}
                </p>
                <p>
                  {fit.matched} matched · {fit.related} related · {fit.missing}{" "}
                  missing
                </p>
                <p>
                  {[...fit.gaps, ...fit.checks, ...preferences].join(" · ")}
                </p>
                <details>
                  <summary>Read posting</summary>
                  <p style={{ whiteSpace: "pre-wrap" }}>{job.posting}</p>
                </details>
                <div className="quickReplies">
                  <button
                    disabled={busy}
                    onClick={() =>
                      perform(async () => {
                        go("jobs", await save(job));
                      })
                    }
                  >
                    {savedId || saved[job.url]
                      ? "Open saved job"
                      : "Save and analyze"}
                  </button>
                  <a href={job.url} target="_blank" rel="noreferrer">
                    View original
                  </a>
                </div>
              </details>
            ),
          )}
          <details>
            <summary>Recent searches</summary>
            {task.history?.map((h) => (
              <p key={h.at}>
                {new Date(h.at * 1000).toLocaleString()} · {h.message}
              </p>
            ))}
          </details>
        </div>
      )}
    </>
  );
  const previous = task.goal;
  const context =
    previous && !previous.link
      ? [
          previous.mode,
          previous.role,
          previous.city && "in " + previous.city,
          previous.skill && "with " + previous.skill,
          previous.junior && "exclude senior",
          previous.exclude && "exclude " + previous.exclude,
          previous.minimum && "minimum " + previous.minimum + " LPA",
        ]
          .filter(Boolean)
          .join(" ")
          .slice(0, 220)
      : "";
  return { card, command, request, draft, context, task, searching, control };
}
