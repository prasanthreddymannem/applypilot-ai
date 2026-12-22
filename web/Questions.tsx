import { useState, useEffect, useRef } from "react";
import { CheckCircle, Copy, Search, Plus } from "lucide-react";
import "./questions.css";

type Evidence = {
  id: string;
  title: string;
  details: string;
  context: string;
  outcome: string;
  source: string;
  reason: string;
  version: number;
};
type Answer = {
  question: string;
  text: string;
  origin: string;
  sources: Record<string, number>;
  limit: number;
  approved: boolean;
  reusable: boolean;
  version: number;
  parent: string | null;
  stale?: boolean;
  updated?: string;
};
type Prior = Answer & {
  id: string;
  company: string;
  role: string;
  reason: string;
};
type Review = {
  starter: { text: string; sources: Record<string, number> } | null;
  intent: string;
  clarification: string;
  context: string[];
  evidence: Evidence[];
  previous: Prior[];
  semantic: boolean;
};
type Props = {
  id: string;
  active: boolean;
  onDirty: (value: boolean) => void;
  api: (
    path: string,
    method?: string,
    body?: unknown,
    headers?: Record<string, string>,
  ) => Promise<any>;
};
const empty: Answer = {
  question: "",
  text: "",
  origin: "Written by you",
  sources: {},
  limit: 2000,
  approved: false,
  reusable: false,
  version: 0,
  parent: null,
};
export function Questions({ id, api, active, onDirty }: Props) {
  const path = "applications/" + id + "/questions";
  const [library, setLibrary] = useState<Record<string, Answer>>({});
  const [draft, setDraft] = useState(empty);
  const [key, setKey] = useState(() => crypto.randomUUID() as string);
  const [review, setReview] = useState<Review>();
  const [versions, setVersions] = useState<Answer[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [notice, setNotice] = useState("");
  const editor = useRef<HTMLTextAreaElement>(null);
  const support = useRef<HTMLElement>(null);
  const remaining = draft.limit - Array.from(draft.text).length;
  const linked = review?.evidence.filter((r) => draft.sources[r.id]) ?? [];
  const facts = linked
    .map((r) => [r.details, r.outcome, r.context, r.title].join(" "))
    .join(" ");
  const metrics = (value: string) =>
    new Set(value.match(/\d+(?:[.,]\d+)*%?/g) ?? []);
  const verifiedNumbers = metrics(facts);
  const unmatched = [...metrics(draft.text)].filter(
    (value) => !verifiedNumbers.has(value),
  );
  const attribution =
    /\b(team|we|our)\b/i.test(facts) &&
    /\bI (saved|reduced|increased|cut|delivered|led|owned)\b/i.test(draft.text);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please retry.");
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    const values = await api(path);
    setLibrary(values);
    return values;
  }
  useEffect(() => onDirty(dirty), [dirty, onDirty]);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const sync = async () => {
      try {
        const saved = await api(path);
        if (!live) return;
        setLibrary(saved);
        if (
          saved[key] &&
          (saved[key].version !== draft.version || saved[key].stale) &&
          draft.approved
        ) {
          setDraft((previous) => ({ ...previous, approved: false }));
          setNotice(
            "This answer or its sources changed. Reopen it from Saved questions.",
          );
        }
      } catch (e) {
        if (live)
          setError(
            e instanceof Error ? e.message : "Could not refresh questions.",
          );
      }
    };
    void sync();
    window.addEventListener("focus", sync);
    return () => {
      live = false;
      window.removeEventListener("focus", sync);
    };
  }, [active, path, key, draft.version, draft.approved]);
  function edit(change: Partial<Answer>) {
    setDraft({ ...draft, ...change, approved: false, reusable: false });
    setNotice("");
    setDirty(true);
    setConfirmed(false);
  }
  async function analyze(value: Answer, ident = key) {
    setReview(undefined);
    const result = await api(path + "/review?answer=" + ident, "POST", {
      question: value.question,
      limit: value.limit,
    });
    setReview(result);
  }
  function open(value: Answer, ident: string) {
    if (dirty && !confirm("Discard unsaved edits?")) return;
    setKey(ident);
    setVersions([]);
    setDirty(false);
    setConfirmed(false);
    setReview(undefined);
    setDraft(
      value.stale
        ? {
            ...value,
            sources: {},
            origin: "Written by you",
            approved: false,
            reusable: false,
            parent: null,
          }
        : value,
    );
    void run(async () => {
      if (value.question) {
        await analyze(value, ident);
        setVersions(await api(path + "/" + ident + "/history"));
      }
    });
  }
  function usePrevious(answer: Prior) {
    if (
      draft.text &&
      !confirm("Replace the editor text with this prior answer?")
    )
      return;
    edit({
      text: answer.text,
      sources: answer.sources,
      parent: answer.id,
      origin: "Previous answer",
    });
    editor.current?.focus();
  }
  const [useGemini, setUseGemini] = useState(false);
  function compose(letter: boolean) {
    const question = letter ? "Cover letter" : draft.question.trim();
    if (
      draft.text &&
      !confirm(
        "Replace the current draft? Saved answers will remain in history.",
      )
    )
      return;
    void run(async () => {
      const next = letter ? { ...empty, question, limit: 4000 } : draft;
      const result = await api(path + "/compose", "POST", {
        question,
        limit: next.limit,
        gemini: useGemini,
      });
      if (letter) {
        setKey(crypto.randomUUID());
        setVersions([]);
      }
      setReview({
        evidence: result.evidence,
        starter: null,
        context: [],
        intent: question,
        clarification: "",
        previous: [],
        semantic: false,
      });
      setDraft({
        ...next,
        question,
        text: result.text,
        sources: result.sources,
        origin: "Assembled from evidence",
        parent: null,
        approved: false,
        reusable: false,
      });
      setDirty(true);
      setConfirmed(false);
      setNotice(
        result.provider + ". Check the wording and job fit before approval.",
      );
    });
  }
  async function save(approved: boolean) {
    const { version, stale, updated, ...body } = draft;
    const saved = await api(
      path + "/" + key,
      "PUT",
      { ...body, approved, reusable: approved && draft.reusable },
      { "If-Match": String(version) },
    );
    setDraft(saved);
    setVersions([saved, ...versions]);
    setDirty(false);
    setConfirmed(false);
    setLibrary({ ...library, [key]: saved });
    setNotice(approved ? "Approved for this question." : "Draft saved.");
  }
  return (
    <div className="questions">
      <div className="top">
        <select
          aria-label="Saved questions"
          disabled={busy}
          value={
            library[key] &&
            library[key].version === draft.version &&
            !library[key].stale
              ? key
              : ""
          }
          onChange={(e) => {
            if (e.target.value) open(library[e.target.value], e.target.value);
          }}
        >
          <option value="">
            Saved questions ({Object.keys(library).length})
          </option>
          {Object.entries(library).map(([k, a]) => (
            <option key={k} value={k}>
              {a.stale ? "Review needed" : a.approved ? "Approved" : "Draft"} ·{" "}
              {a.question}
            </option>
          ))}
        </select>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => open(empty, crypto.randomUUID())}
        >
          <Plus size={16} />
          New question
        </button>
      </div>
      {!review && (
        <p>
          Paste a question from the form. You can reuse a previous answer or
          start from verified examples, then edit and approve the wording for
          this role.
        </p>
      )}
      <form
        className="sheet"
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => analyze(draft));
        }}
      >
        <label>
          Screening question
          <textarea
            rows={3}
            required
            minLength={3}
            maxLength={2000}
            disabled={busy}
            value={draft.question}
            placeholder="Tell us about a time you recovered a service after a failed deployment."
            onChange={(e) => {
              edit({ question: e.target.value });
              setReview(undefined);
            }}
          />
        </label>
        <div className="top">
          <label>
            Character limit
            <input
              type="number"
              min="1"
              max="12000"
              required
              disabled={busy}
              value={draft.limit || ""}
              onChange={(e) => edit({ limit: Number(e.target.value) })}
            />
          </label>
          <button disabled={busy}>
            <Search size={16} />
            {busy ? "Checking…" : "Find evidence"}
          </button>
        </div>
        <label>
          <input
            type="checkbox"
            checked={useGemini}
            onChange={(e) => setUseGemini(e.target.checked)}
          />{" "}
          Use Gemini to select examples. Only predefined skill and topic tags
          are sent. Google may retain or review them.
        </label>
        <div className="top">
          <button
            type="button"
            className="secondary"
            disabled={busy || draft.question.trim().length < 3}
            onClick={() => compose(false)}
          >
            Draft from verified examples
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => compose(true)}
          >
            Draft cover letter
          </button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {draft.stale && (
        <p role="alert">
          A linked record changed. Review the old text and link current sources
          before approving.
        </p>
      )}
      {review && (
        <div className="answerGrid">
          <article className="sheet">
            <small>
              {review.intent} · {draft.origin}
            </small>
            <h2>Your answer</h2>
            <button
              type="button"
              className="secondary jump"
              onClick={() => support.current?.scrollIntoView()}
            >
              View evidence and previous answers
            </button>
            {review.starter && !draft.text && (
              <button
                className="secondary"
                onClick={() =>
                  edit({
                    ...review.starter!,
                    origin: "Assembled from evidence",
                    parent: null,
                  })
                }
              >
                Start with verified wording
              </button>
            )}
            {review.clarification && (
              <div className="quote">
                <strong>Check before answering</strong>
                <div>{review.clarification}</div>
              </div>
            )}
            <label>
              Response
              <textarea
                aria-label="Response"
                ref={editor}
                rows={10}
                disabled={busy}
                value={draft.text}
                placeholder="Insert a verified excerpt or write your response here."
                onChange={(e) => edit({ text: e.target.value })}
              />
            </label>
            <small className={remaining < 0 ? "danger" : ""}>
              {remaining} characters remaining ·{" "}
              {Object.keys(draft.sources).length}{" "}
              {Object.keys(draft.sources).length === 1 ? "source" : "sources"}{" "}
              linked
            </small>
            {unmatched.length > 0 && (
              <p className="quote">
                Check these numbers against your records. They do not appear in
                linked evidence: {unmatched.join(", ")}.
              </p>
            )}
            {attribution && (
              <p className="quote">
                Your source mentions team work. Confirm which results you
                personally delivered.
              </p>
            )}
            {draft.parent && (
              <p>
                Check employer names, dates, numbers and the wording of this
                question before reusing the answer.
              </p>
            )}
            <label className="check">
              <input
                type="checkbox"
                disabled={
                  busy ||
                  !Object.keys(draft.sources).length ||
                  review.intent === "Personal terms"
                }
                checked={draft.reusable}
                onChange={(e) => {
                  setDraft({
                    ...draft,
                    reusable: e.target.checked,
                    approved: false,
                  });
                  setDirty(true);
                }}
              />
              Suggest on similar questions after approval
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              I checked the facts, personal contribution and fit for this
              question.
            </label>
            <div className="actions">
              <button
                className="secondary"
                disabled={busy || !draft.text.trim()}
                onClick={() => void run(() => save(false))}
              >
                Save draft
              </button>
              <button
                disabled={
                  busy ||
                  !confirmed ||
                  !draft.text.trim() ||
                  remaining < 0 ||
                  !draft.limit ||
                  draft.limit > 12000
                }
                onClick={() => void run(() => save(true))}
              >
                <CheckCircle size={16} />
                Approve answer
              </button>
              {draft.approved && (
                <button
                  className="plain"
                  onClick={() =>
                    void run(async () => {
                      const current = (await reload())[key];
                      if (
                        current.stale ||
                        current.version !== draft.version ||
                        !current.approved
                      )
                        throw Error("Approval changed. Reopen the question.");
                      await navigator.clipboard.writeText(current.text);
                      setNotice("Copied approved answer.");
                    })
                  }
                >
                  <Copy size={15} />
                  Copy
                </button>
              )}
            </div>
            {notice && <p role="status">{notice}</p>}
            {versions.length > 0 && (
              <details>
                <summary>Answer history ({versions.length})</summary>
                {versions.map((v) => (
                  <div className="proof" key={v.version}>
                    <strong>
                      v{v.version} ·{" "}
                      {v.stale
                        ? "Source changed"
                        : v.approved
                          ? "Approved"
                          : "Draft"}
                    </strong>
                    <small>
                      {v.origin} · {new Date(v.updated!).toLocaleString()}
                    </small>
                    <p>{v.question}</p>
                    <p>{v.text}</p>
                  </div>
                ))}
              </details>
            )}
          </article>
          <aside ref={support} className="sheet">
            <button
              className="secondary jump"
              onClick={() => editor.current?.focus()}
            >
              Back to answer
            </button>
            <h3>Role context</h3>
            {review.context.length ? (
              review.context.map((text, i) => <p key={i}>{text}</p>)
            ) : (
              <small>
                No closely related requirement identified. Check the Posting
                tab.
              </small>
            )}
            <h3>Previous answers</h3>
            {!review.previous.some((a) => a.id !== key) && (
              <small>No reusable answer found.</small>
            )}
            {review.previous
              .filter((a) => a.id !== key)
              .map((a) => (
                <div className="proof" key={a.id}>
                  <small>
                    {a.company} · {a.role} · {a.reason}
                  </small>
                  <strong>{a.question}</strong>
                  <p>{a.text}</p>
                  <button className="secondary" onClick={() => usePrevious(a)}>
                    Use as draft
                  </button>
                </div>
              ))}
            <h3>Verified evidence</h3>
            <small>
              {review.semantic
                ? "Local MiniLM and keyword search"
                : "Keyword and topic search"}
            </small>
            {!review.evidence.length && <p>No supporting example found.</p>}
            {review.evidence.map((r) => (
              <div className="proof" key={r.id}>
                <strong>
                  {r.title} · v{r.version}
                </strong>
                <small>{r.reason}</small>
                <p>{r.details}</p>
                {r.outcome && <p>{r.outcome}</p>}
                <small>Source · {r.source}</small>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    const excerpt = [r.details, r.outcome]
                      .filter(Boolean)
                      .join("\n");
                    edit({
                      text: [draft.text, excerpt].filter(Boolean).join("\n\n"),
                      sources: { ...draft.sources, [r.id]: r.version },
                      origin: draft.parent
                        ? "Previous answer"
                        : "Evidence excerpts",
                    });
                    editor.current?.focus();
                  }}
                >
                  Insert exact excerpt
                </button>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={!!draft.sources[r.id]}
                    onChange={() => {
                      const sources = { ...draft.sources };
                      if (sources[r.id]) delete sources[r.id];
                      else sources[r.id] = r.version;
                      edit({
                        sources,
                        origin: Object.keys(sources).length
                          ? draft.origin
                          : "Written by you",
                      });
                    }}
                  />
                  Linked to response
                </label>
              </div>
            ))}
          </aside>
        </div>
      )}
    </div>
  );
}
