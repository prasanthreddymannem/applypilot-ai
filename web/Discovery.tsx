import { useEffect, useState } from "react";
import type { Job } from "./Jobs";

type Goal = {
  role: string;
  city: string;
  link: string;
  minimum: number;
  junior: boolean;
  recent: boolean;
  avoid: string;
  repeat: "once" | "hourly" | "morning";
  zone: number;
};
type Hit = {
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
  role: "",
  city: "",
  link: "",
  minimum: 0,
  junior: false,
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
  goal.minimum = Number(min?.[1] || 0);
  goal.recent = /last 24 hours|past 24 hours|today/i.test(text);
  goal.repeat = /every morning|daily|each morning/i.test(text)
    ? "morning"
    : /every hour|hourly/i.test(text)
      ? "hourly"
      : "once";
  goal.junior = /avoid senior|no senior|exclude senior/i.test(text);
  const clean = text
    .toLowerCase()
    .replace(min?.[0] || "", "")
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
      repeat: goal.repeat,
      recent: goal.recent || previous.recent,
    };
  return goal;
}

export function useDiscovery(
  api: Api,
  visible: boolean,
  go: (place: string, id?: string) => void,
) {
  const [task, setTask] = useState<Search>({ hosted: false });
  const [draft, setDraft] = useState<Goal>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    let current = true;
    const poll = () =>
      api("discovery")
        .then((s) => {
          if (current) setTask(s);
        })
        .catch(() => {
          if (current) setError("Could not refresh public searches.");
        });
    void poll();
    const timer = setInterval(poll, busy ? 2400 : 30000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [visible, busy]);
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
  function request(text: string) {
    try {
      setDraft(parseGoal(text, task.goal));
      setError("");
    } catch {
      setError("Check the posting link.");
    }
  }
  function command(text: string) {
    if (!task.revision) return false;
    const pause = text.match(
      /^pause (?:my )?(?:job )?search until (sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/,
    );
    if (pause) {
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
  const card = (
    <>
      {error && <p role="alert">{error}</p>}
      {draft && (
        <form
          className="matchCard"
          onSubmit={(e) => {
            e.preventDefault();
            void perform(async () => {
              setTask(await api("discovery", "POST", draft));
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
              {!task.hosted && (
                <label>
                  While the local server runs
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
              )}
              <small>
                Checks Stripe, Veeva (first 100), Databricks and Grafana Labs.
                Reviews up to 12 listings and shows up to 6 matches.
              </small>
            </>
          )}
          {task.revision && (
            <p>This replaces your existing public search and schedule.</p>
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
          {!!task.due && (
            <p>Next check {new Date(task.due * 1000).toLocaleString()}</p>
          )}
          {task.issues?.map((issue) => (
            <p key={issue}>{issue}</p>
          ))}
          <div className="quickReplies">
            {!task.hosted && task.goal.repeat !== "once" && (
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
          {task.results?.map(({ job, city, date, fit, pay, preferences }) => (
            <details key={job.url}>
              <summary>
                {job.role} · {job.company} · {city}
              </summary>
              <p>
                {date && new Date(date).toLocaleDateString()} {pay}
              </p>
              <p>
                {fit.matched} matched · {fit.related} related · {fit.missing}{" "}
                missing
              </p>
              <p>{[...fit.gaps, ...fit.checks, ...preferences].join(" · ")}</p>
              <details>
                <summary>Read posting</summary>
                <p style={{ whiteSpace: "pre-wrap" }}>{job.posting}</p>
              </details>
              <div className="quickReplies">
                <button
                  disabled={busy}
                  onClick={() =>
                    perform(async () => {
                      const id = crypto.randomUUID();
                      await api("applications?key=" + id, "POST", job);
                      go("jobs", id);
                    })
                  }
                >
                  Save and analyze
                </button>
                <a href={job.url} target="_blank" rel="noreferrer">
                  View original
                </a>
              </div>
            </details>
          ))}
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
  return { card, command, request, draft };
}
