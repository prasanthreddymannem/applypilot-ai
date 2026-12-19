import { useEffect, useState, useRef } from "react";
import { Plus, ArrowLeft, Trash2, CalendarDays } from "lucide-react";
import "./jobs.css";
import { Questions } from "./Questions";
type Requirement = {
  text: string;
  priority: string;
  category: string;
  source: string;
};
type Evidence = {
  id: string;
  version: number;
  title: string;
  details: string;
  context: string;
  source: string;
  start: string;
  outcome: string;
  excerpt?: string;
  end: string;
};
type Event = {
  at: string;
  stage: string;
  note: string;
  follow: string | null;
  resume: string;
  answers: string;
  evidence: Evidence[];
  submitted: boolean;
};
type Job = {
  posting: string;
  role: string;
  company: string;
  url: string;
  requisition: string;
  requirements: Requirement[];
  events: Event[];
};
type Fit = { status: string; why: string; evidence: Evidence[] };
const stages = [
  "Saved",
  "Preparing",
  "Applied",
  "Interviewing",
  "Offer",
  "Rejected",
  "Withdrawn",
  "Archived",
];
const initial: Job = {
  posting: "",
  role: "",
  company: "",
  url: "",
  requisition: "",
  requirements: [],
  events: [],
};
const last = (j: Job) => j.events[j.events.length - 1];
export function Jobs({
  api,
}: {
  api: (
    path: string,
    method?: string,
    body?: unknown,
    headers?: Record<string, string>,
  ) => Promise<any>;
}) {
  const [jobs, setJobs] = useState<Record<string, Job>>({});
  const [draft, setDraft] = useState(initial);
  const [id, setId] = useState("");
  const [page, setPage] = useState("Applications");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [fit, setFit] = useState<Fit[]>([]);
  const [semantic, setSemantic] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [stage, setStage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [focus, setFocus] = useState(0);
  const draftId = useRef("");
  const job = jobs[id];
  async function run(fn: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not complete request.");
    } finally {
      setBusy(false);
    }
  }
  async function load() {
    setJobs(await api("applications"));
  }
  useEffect(() => {
    void run(load);
  }, []);
  function list() {
    setPage("Applications");
    setId("");
    void run(load);
  }
  async function open(key: string, current: Job) {
    setPage("Fit");
    setId(key);
    setSelected({});
    setStage(last(current).stage);
    setSubmitted(false);
    setFit([]);
    setFocus(0);
    const result = await api("applications/" + key + "/matches");
    setFit(result.matches);
    setSemantic(result.semantic);
  }
  async function save() {
    const { events, ...payload } = draft;
    const path = "applications?key=" + draftId.current;
    let saved;
    try {
      saved = await api(path, "POST", payload);
    } catch (e) {
      if (!(e instanceof Error && e.message.startsWith("Already saved")))
        throw e;
      if (!confirm(e.message)) return;
      saved = await api(path + "&repeat=true", "POST", payload);
    }
    setJobs({ ...jobs, [draftId.current]: saved });
    await open(draftId.current, saved);
  }
  const current = fit[focus];
  const req = job?.requirements[focus];
  const update = (index: number, patch: Partial<Requirement>) =>
    setDraft({
      ...draft,
      requirements: draft.requirements.map((r, i) =>
        index === i ? { ...r, ...patch } : r,
      ),
    });
  const options = (values: string[]) =>
    values.map((v) => <option key={v}>{v}</option>);
  const results = Object.entries(jobs)
    .filter(
      ([, j]) =>
        (!filter || last(j).stage === filter) &&
        [j.company, j.role, j.requisition]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort(
      ([, a], [, b]) =>
        (last(a).follow || "9999").localeCompare(last(b).follow || "9999") ||
        last(b).at.localeCompare(last(a).at),
    );
  return (
    <main className="jobs">
      <header>
        Workspace / Applications{" "}
        {page !== "Applications" && (
          <button className="plain" disabled={busy} onClick={list}>
            <ArrowLeft size={16} />
            All jobs
          </button>
        )}
      </header>
      <section>
        {error && <p role="alert">{error}</p>}
        {page === "Applications" ? (
          <>
            <div className="top">
              <h1>Applications</h1>
              <button
                disabled={busy}
                onClick={() => {
                  setDraft(initial);
                  setPage("New job");
                  draftId.current = crypto.randomUUID();
                }}
              >
                <Plus size={17} />
                Add job
              </button>
            </div>
            <div className="library">
              <div className="tools">
                <input
                  placeholder="Search company, role or ID"
                  aria-label="Search applications"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
                <select
                  aria-label="Filter by stage"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                >
                  <option value="">All stages</option>
                  {options(stages)}
                </select>
              </div>
              {results.map(([key, j]) => (
                <button
                  disabled={busy}
                  key={key}
                  className="jobrow"
                  onClick={() => void run(() => open(key, j))}
                >
                  <div>
                    <strong>{j.role}</strong>
                    <small>
                      {j.company} {j.requisition}
                    </small>
                  </div>
                  <span className="badge">{last(j).stage}</span>
                  {last(j).follow && (
                    <span>
                      <CalendarDays size={16} /> Follow up {last(j).follow}
                    </span>
                  )}
                </button>
              ))}
              {!results.length && !busy && (
                <div className="empty">
                  <h2>
                    {Object.keys(jobs).length
                      ? "No matching applications"
                      : "Bring your first job description"}
                  </h2>
                  <p>
                    Save the posting, check your evidence and track your next
                    step.
                  </p>
                </div>
              )}
            </div>
          </>
        ) : page === "New job" || page === "Review" ? (
          <form
            className="sheet"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                if (page === "Review") await save();
                else {
                  const result = await api("postings", "POST", {
                    posting: draft.posting,
                  });
                  setDraft({ ...draft, ...result });
                  setPage("Review");
                }
              });
            }}
          >
            <h1>{page}</h1>
            <label>
              Job description
              <textarea
                required
                maxLength={30000}
                rows={page === "Review" ? 5 : 15}
                readOnly={page === "Review"}
                value={draft.posting}
                onChange={(e) =>
                  setDraft({ ...draft, posting: e.target.value })
                }
              />
            </label>
            {page === "Review" && (
              <>
                <div className="dates">
                  {(["company", "role", "url", "requisition"] as const).map(
                    (key, i) => (
                      <label key={key}>
                        {
                          ["Company", "Role", "Posting URL", "Requisition ID"][
                            i
                          ]
                        }
                        <input
                          required={i < 2}
                          type={i === 2 ? "url" : "text"}
                          value={draft[key]}
                          onChange={(e) =>
                            setDraft({ ...draft, [key]: e.target.value })
                          }
                        />
                      </label>
                    ),
                  )}
                </div>
                <h3>Review requirements</h3>
                <p>
                  Correct or remove unrelated text. Keep alternatives together.
                  The posting and reviewed requirements are saved with this
                  attempt.
                </p>
                {draft.requirements.map((r, i) => (
                  <div className="clause" key={i}>
                    <textarea
                      rows={2}
                      required
                      aria-label={"Requirement " + (i + 1)}
                      value={r.text}
                      onChange={(e) => update(i, { text: e.target.value })}
                    />
                    <select
                      aria-label="Priority"
                      value={r.priority}
                      onChange={(e) => update(i, { priority: e.target.value })}
                    >
                      {options(["Required", "Preferred", "Unclear"])}
                    </select>
                    <select
                      aria-label="Category"
                      value={r.category}
                      onChange={(e) => update(i, { category: e.target.value })}
                    >
                      {options([
                        "Skill",
                        "Experience",
                        "Eligibility",
                        "Qualification",
                        "Location",
                        "Other",
                      ])}
                    </select>
                    <button
                      type="button"
                      className="plain"
                      aria-label="Remove requirement"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          requirements: draft.requirements.filter(
                            (_, j) => i !== j,
                          ),
                        })
                      }
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  className="secondary"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      requirements: [
                        ...draft.requirements,
                        {
                          text: "",
                          source: "",
                          category: "Other",
                          priority: "Unclear",
                        },
                      ],
                    })
                  }
                >
                  Add requirement
                </button>
                <button
                  type="button"
                  className="plain"
                  onClick={() => setPage("New job")}
                >
                  Edit original posting
                </button>
              </>
            )}
            <button disabled={busy}>
              {page === "Review" ? "Save and compare" : "Extract requirements"}
            </button>
          </form>
        ) : (
          job && (
            <>
              <p>
                {job.company} · {last(job).stage}
              </p>
              <h1>{job.role}</h1>
              <div className="actions">
                {["Fit", "Questions", "Track", "History", "Posting"].map(
                  (tab) => (
                    <button
                      key={tab}
                      disabled={busy}
                      className={page === tab ? "" : "secondary"}
                      onClick={() => setPage(tab)}
                    >
                      {tab}
                    </button>
                  ),
                )}
              </div>
              <div hidden={page !== "Questions"}>
                <Questions key={id} api={api} id={id} />
              </div>
              {page === "Fit" && (
                <>
                  <div className="top">
                    <small>
                      {busy
                        ? "Checking verified evidence…"
                        : semantic
                          ? "Local MiniLM + exact terms"
                          : "Exact terms and related tools"}{" "}
                      · {Object.keys(selected).length} selected for submission
                    </small>
                    <button
                      disabled={busy}
                      className="plain"
                      onClick={() => void run(() => open(id, job))}
                    >
                      Refresh matches
                    </button>
                  </div>
                  <div className="compare">
                    <div>
                      {fit.map((m, i) => (
                        <button
                          key={i}
                          className={"jobrow " + (i === focus ? "picked" : "")}
                          onClick={() => setFocus(i)}
                        >
                          <div>
                            <small>
                              {job.requirements[i].priority} ·{" "}
                              {job.requirements[i].category}
                            </small>
                            {job.requirements[i].text}
                          </div>
                          <span className={"badge " + m.status}>
                            {m.status}
                          </span>
                        </button>
                      ))}
                    </div>
                    {current && (
                      <article className="sheet">
                        <h3>{req.text}</h3>
                        <p>{current.why}</p>
                        {req.source && <blockquote>{req.source}</blockquote>}
                        {current.evidence.map((r) => (
                          <div className="proof" key={r.id}>
                            <strong>{r.title}</strong>
                            <p>
                              {r.context} {r.end}
                            </p>
                            <p>{r.details}</p>
                            <small>
                              Source · {r.source} · v{r.version}
                            </small>
                            <label className="check">
                              <input
                                type="checkbox"
                                checked={!!selected[r.id]}
                                onChange={() => {
                                  const next = { ...selected };
                                  if (next[r.id]) delete next[r.id];
                                  else next[r.id] = r.version;
                                  setSelected(next);
                                }}
                              />
                              Used in application
                            </label>
                          </div>
                        ))}
                      </article>
                    )}
                  </div>
                  {!fit.length && !busy && <p>No requirements to display.</p>}
                </>
              )}
              <div hidden={page !== "Track"}>
                <form
                  key={job.events.length}
                  className="sheet"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const data = new FormData(e.currentTarget);
                    void run(async () => {
                      const result = await api(
                        "applications/" + id + "/events",
                        "POST",
                        {
                          stage,
                          follow: data.get("follow") || null,
                          note: data.get("note"),
                          submitted,
                          ...(submitted
                            ? {
                                selected,
                                resume: data.get("resume"),
                                answers: data.get("answers"),
                              }
                            : {}),
                        },
                        { "If-Match": String(job.events.length) },
                      );
                      setJobs({ ...jobs, [id]: result });
                      setPage("History");
                      setSubmitted(false);
                      setSelected({});
                    });
                  }}
                >
                  <div className="dates">
                    <label>
                      Stage
                      <select
                        value={stage}
                        onChange={(e) => setStage(e.target.value)}
                      >
                        {options(stages)}
                      </select>
                    </label>
                    <label>
                      Follow-up date
                      <input
                        type="date"
                        name="follow"
                        defaultValue={last(job).follow || ""}
                      />
                    </label>
                  </div>
                  <label>
                    Notes and next action
                    <textarea name="note" rows={3} />
                  </label>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={submitted}
                      required={
                        stage === "Applied" && last(job).stage !== "Applied"
                      }
                      onChange={(e) => {
                        setSubmitted(e.target.checked);
                        if (e.target.checked && stage === "Saved")
                          setStage("Applied");
                      }}
                    />
                    I submitted this application. Save a snapshot.
                  </label>
                  {submitted && (
                    <>
                      <p>
                        {Object.keys(selected).length} selected records will be
                        copied into history, even if later edited or removed
                        from the bank.
                      </p>
                      <label>
                        Resume filename and version
                        <input name="resume" />
                      </label>
                      <label>
                        Final answers
                        <textarea name="answers" rows={5} />
                      </label>
                    </>
                  )}
                  <button disabled={busy}>Save update</button>
                </form>
              </div>
              {page === "History" && (
                <>
                  {[...job.events].reverse().map((event, i) => (
                    <article className="sheet" key={i}>
                      <strong>
                        {event.stage} · {new Date(event.at).toLocaleString()}
                      </strong>
                      {event.follow && <p>Follow up {event.follow}</p>}
                      <p>{event.note}</p>
                      {event.submitted && (
                        <>
                          <h3>Submission record</h3>
                          <p>Resume · {event.resume || "Unknown"}</p>
                          <p>Answers · {event.answers || "Unknown"}</p>
                          {event.evidence.map((r) => (
                            <div className="proof" key={r.id}>
                              <strong>
                                {r.title} · v{r.version}
                              </strong>
                              <p>{r.details}</p>
                              <p>
                                {[r.context, r.start, r.end, r.outcome]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                              <small>{r.source}</small>
                              {r.excerpt && (
                                <blockquote>{r.excerpt}</blockquote>
                              )}
                            </div>
                          ))}
                        </>
                      )}
                    </article>
                  ))}
                </>
              )}
              {page === "Posting" && (
                <article className="sheet">
                  <p>
                    {job.url} {job.requisition}
                  </p>
                  <p>{job.posting}</p>
                  <button
                    className="danger plain"
                    onClick={() => {
                      if (
                        confirm(
                          "Delete this application and its entire history?",
                        )
                      )
                        void run(async () => {
                          await api("applications/" + id, "DELETE", undefined, {
                            "If-Match": String(job.events.length),
                          });
                          list();
                        });
                    }}
                  >
                    Delete application
                  </button>
                </article>
              )}
            </>
          )
        )}
      </section>
    </main>
  );
}
