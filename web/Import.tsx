import { useEffect, useState } from "react";
import { Upload, FileText } from "lucide-react";
import {
  skillShape,
  reviewReason,
  extract,
  type Candidate,
  type Line,
} from "./extract";
import "./import.css";
import { ContactUse, type Policy } from "./ContactUse";

type Item = Candidate & { selected: boolean };
function problem(item: Item) {
  const { title, context, details, start, end, kind } = item;
  if (kind === "Skill" && !skillShape(title.trim()))
    return "Enter a skill name without a sentence or URL.";
  if ((item.city || "").length > 120) return "Check the job city.";
  const validDate = /^[1-9]\d{3}(-(0[1-9]|1[012]))?$/;
  if (
    !title.trim() ||
    !details.trim() ||
    (kind === "Experience" && !context.trim()) ||
    title.length > 120 ||
    context.length > 160 ||
    details.length > 5000 ||
    item.excerpt.length > 5000 ||
    item.source.length > 500 ||
    !item.excerpt.trim()
  )
    return "Check required fields and lengths. For a long excerpt, add a shorter line from the full text.";
  if (
    (start && !validDate.test(start)) ||
    (end &&
      (!start ||
        (end !== "Present" && !validDate.test(end)) ||
        end.slice(0, 4) < start.slice(0, 4) ||
        (end.length === 7 && end < start)))
  )
    return "Check date order. Use YYYY, YYYY-MM or Present for an end date.";
  return "";
}
type Existing = Omit<Candidate, "excerpt">;
function signature(r: Existing) {
  return (
    r.kind === "Skill"
      ? [r.kind, r.title]
      : [r.kind, r.title, r.context, r.city || "", r.start, r.end, r.details]
  )
    .join("|")
    .toLowerCase()
    .replace(/[–—]/g, "-")
    .trim()
    .replace(/\s+/g, " ");
}
export function ImportResume({
  policy,
  existing,
  kinds,
  csrf,
  commit,
  lock,
}: {
  policy: Policy;
  existing: Existing[];
  kinds: string[];
  csrf: string;
  commit: (
    id: string,
    rows: Candidate[],
    contact_use?: { enabled: boolean; versions: Record<string, number> },
  ) => Promise<void>;
  lock: (value: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [parser, setParser] = useState("checking");
  async function checkFiles() {
    const response = await fetch("/api/v1/imports/status", {
      method: "GET",
      headers: { "X-Pilot": csrf },
    });
    const result = await response.json();
    if (!response.ok)
      throw Error(result.detail || "Check that ApplyPilot is running.");
    setParser(result.status);
  }
  useEffect(() => {
    void checkFiles().catch(() => setParser("unavailable"));
  }, []);
  const [lines, setLines] = useState<Line[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [file, setFile] = useState("");
  const [retain, setRetain] = useState(false);
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [id, setId] = useState("");
  const [active, setActive] = useState(0);
  const [undoGroup, setUndoGroup] = useState<Item[]>();
  const current = items[active];
  const known = new Set(existing.map(signature));
  const matches = items.map((item) => known.has(signature(item)));
  const chosen = items.filter(
    (item, i) => item.selected && !matches[i] && !problem(item),
  );
  async function attempt(action: () => Promise<void>) {
    lock(true);
    setWorking(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import failed.");
    } finally {
      lock(false);
      setWorking(false);
    }
  }
  const [choice, setChoice] = useState<boolean | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const fresh = items.filter((_, i) => !matches[i]);
  const covered = new Set(items.flatMap((r) => r.excerpt.split("\n")));
  const extra = lines
    .map((line, i) => ({ line, i }))
    .filter(({ line }) => !covered.has(line.text));
  function approve(rows: Item[]) {
    const use = choice ?? policy.enabled;
    return commit(
      id,
      rows.map(({ selected, ...r }) =>
        r.kind === "Contact" ? { ...r, private: !use } : r,
      ),
      choice === null ? undefined : { enabled: use, versions: policy.versions },
    );
  }
  async function review(data: Line[], name: string) {
    setUndoGroup(undefined);
    if (!data.length) throw Error("Paste readable resume text.");
    if (data.length > 3000) throw Error("Use fewer than 3,000 lines.");
    const alerts = [...(data[0].warnings || [])];
    try {
      const response = await fetch("/api/v1/imports/analyze", {
        method: "POST",
        headers: { "X-Pilot": csrf, "Content-Type": "application/json" },
        body: JSON.stringify({ lines: data.map((l) => l.text) }),
      });
      if (!response.ok) throw Error();
      const hints = await response.json();
      alerts.push(...hints.warnings);
      data = data.map((line, i) => ({
        ...line,
        heading: hints.headings[i],
        entities: hints.entities[i],
      }));
    } catch {
      alerts.push("Local language analysis unavailable. Review all sections.");
    }
    setWarnings(alerts);
    setChoice(null);
    setFile(name);
    setLines(data);
    setActive(0);
    setId(crypto.randomUUID());
    setItems(
      extract(data, name).map((item) => ({
        ...item,
        selected: !reviewReason(item) && !problem({ ...item, selected: false }),
      })),
    );
  }
  async function read(file: File) {
    const kind = file.name.split(".").pop()?.toLowerCase();
    if (
      !kind ||
      !["pdf", "docx"].includes(kind) ||
      !file.size ||
      file.size > 10485760
    )
      throw Error("Select a nonempty PDF or DOCX up to 10 MiB.");
    const response = await fetch("/api/v1/imports/" + kind + "/extract", {
      method: "POST",
      headers: {
        "X-Pilot": csrf,
        ...(retain ? { "X-Save-Resume": encodeURIComponent(file.name) } : {}),
      },
      body: file,
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.detail || "Unable to read file.");
    await review(data, file.name);
  }
  function update(change: Partial<Item>) {
    setItems(
      items.map((item, i) => (i === active ? { ...item, ...change } : item)),
    );
  }
  function input(
    name: "title" | "city" | "context" | "details" | "start" | "end",
    label: string,
    maxLength: number,
    required = false,
  ) {
    const props = {
      value: current[name] ?? "",
      required,
      maxLength,
      onChange: (e: { target: { value: string } }) =>
        update({
          [name]: e.target.value,
          selected:
            current.selected &&
            !reviewReason({ ...current, [name]: e.target.value }),
        }),
    };
    return (
      <label>
        {label}
        {required ? " *" : ""}
        {name === "details" ? (
          <textarea rows={3} {...props} />
        ) : (
          <input {...props} />
        )}
      </label>
    );
  }
  function manual(line: Line, i: number) {
    setItems([
      ...items,
      {
        kind: "Achievement",
        title: "",
        context: "",
        start: "",
        end: "",
        details: line.text,
        excerpt: line.text,
        source: file + " · " + line.where + " · line " + (i + 1),
        private: false,
        selected: false,
      },
    ]);
    setActive(items.length);
  }
  return (
    <div className="importer">
      {!file ? (
        <>
          <p>Review your details before saving them to your profile.</p>
          <label className="retain">
            <input
              type="checkbox"
              checked={retain}
              disabled={working}
              onChange={(e) => setRetain(e.target.checked)}
            />
            Keep the original file in my local resume library as soon as it
            opens, even if I cancel review.
          </label>
          {parser !== "ready" && parser !== "checking" && (
            <div className="quote">
              <strong>Paste text below to start immediately</strong>
              <p>
                Restart with the ApplyPilot launcher to install the local file
                reader.
              </p>
              <button
                disabled={working}
                onClick={() => void attempt(checkFiles)}
              >
                Check again
              </button>
            </div>
          )}
          {(parser === "ready" || parser === "checking") && (
            <label className="drop">
              <Upload />
              Choose a PDF or DOCX
              <input
                type="file"
                accept=".pdf,.docx"
                disabled={working}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void attempt(() => read(f));
                }}
              />
              <small>Up to 10 MiB · 20 PDF pages · text-based documents</small>
            </label>
          )}
          <label>
            Paste your resume
            <textarea
              maxLength={150000}
              rows={8}
              placeholder="Copy your resume here, keeping section headings and line breaks."
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <button
            disabled={working || !text.trim()}
            onClick={() =>
              void attempt(async () =>
                review(
                  text
                    .split(/\r?\n/)
                    .filter((l) => l.trim())
                    .map((line, i) => ({
                      text: line,
                      where: "Text " + (i + 1),
                    })),
                  "Pasted resume",
                ),
              )
            }
          >
            Review text
          </button>
        </>
      ) : (
        <>
          <div className="top">
            <strong>
              <FileText size={16} /> {file}
            </strong>
            {retain && file !== "Pasted resume" && (
              <small>Saved in Profile setup</small>
            )}
            <button
              disabled={working}
              className="secondary"
              onClick={() => {
                setFile("");
                setError("");
              }}
            >
              Start over
            </button>
          </div>
          <strong>Review your profile</strong>
          <div className="totals">
            {[
              "Experience",
              "Education",
              "Skill",
              "Project",
              "Contact",
              "Achievement",
            ].map((k) => (
              <span key={k}>
                {k} · {items.filter((r) => r.kind === k).length}
              </span>
            ))}
          </div>
          <small>
            Check the original for missing text, images, columns and dates.
            Scanned images aren't read. Existing matches are skipped.
          </small>
          {warnings.map((w) => (
            <p key={w} role="alert">
              {w}
            </p>
          ))}
          {["Experience", "Education"]
            .filter((k) => !items.some((r) => r.kind === k))
            .map((k) => (
              <p role="alert" key={k}>
                No {k.toLowerCase()} found. Check the text below or start over
                and paste the missing section with its heading.
              </p>
            ))}
          {extra.length > 0 && (
            <details open className="unassigned">
              <summary>
                {extra.length} lines outside suggestions, including headings ·
                not saved as profile details
              </summary>
              <div className="original">
                {extra.map(({ line, i }) => (
                  <button
                    key={i}
                    disabled={working}
                    onClick={() => {
                      manual(line, i);
                      document.querySelector(".review")?.scrollIntoView();
                    }}
                  >
                    + {line.text}
                  </button>
                ))}
              </div>
            </details>
          )}
          {items.some((r) => r.kind === "Contact") && (
            <ContactUse policy={policy} value={choice} change={setChoice} />
          )}
          {fresh.length > 0 && (
            <section className="batch">
              <strong>All new details</strong>
              <button
                type="button"
                className="secondary"
                disabled={working}
                onClick={() =>
                  setItems(items.map((r) => ({ ...r, selected: false })))
                }
              >
                Clear selection
              </button>
              {items.map((item, i) =>
                matches[i] ? null : (
                  <article key={i}>
                    <button
                      className="plain"
                      disabled={working}
                      onClick={(e) => {
                        setActive(i);
                        document.querySelector(".review")?.scrollIntoView();
                      }}
                    >
                      {item.kind} · {item.title} · Edit
                    </button>
                    <div>
                      {[item.context, item.city, item.start, item.end]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                    {item.details !== item.title && <p>{item.details}</p>}
                    <small>{item.source}</small>
                    {item.kind !== "Contact" && item.private && (
                      <small>Private</small>
                    )}
                    {(problem(item) || reviewReason(item)) && (
                      <p role="alert">
                        {problem(item) || reviewReason(item)}{" "}
                        {item.selected && !problem(item)
                          ? "Confirmed."
                          : "Excluded until reviewed."}
                      </p>
                    )}
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={item.selected && !problem(item)}
                        disabled={working || !!problem(item)}
                        onChange={(e) =>
                          setItems(
                            items.map((r, j) =>
                              i === j
                                ? { ...r, selected: e.target.checked }
                                : r,
                            ),
                          )
                        }
                      />
                      Include {item.kind} · {item.title}
                    </label>
                  </article>
                ),
              )}
            </section>
          )}
          <details>
            <summary>Full extracted text · add a missed item</summary>
            <div className="original">
              {lines.map((line, i) => (
                <button
                  disabled={working}
                  className="plain"
                  key={i}
                  onClick={() => manual(line, i)}
                >
                  + {line.text}
                </button>
              ))}
            </div>
          </details>
          <div className="review">
            <div className="suggestions">
              {items.map((item, i) => (
                <button
                  disabled={working}
                  key={i}
                  className={active === i ? "chosen" : ""}
                  onClick={() => setActive(i)}
                >
                  <small>
                    {item.kind}{" "}
                    {matches[i]
                      ? "· Already saved"
                      : item.selected
                        ? "· Included"
                        : ""}
                  </small>
                  {item.title || "Untitled"}
                </button>
              ))}
            </div>
            {current ? (
              <form key={active} onSubmit={(e) => e.preventDefault()}>
                <div className="quote">
                  <small>{current.source}</small>
                  <div style={{ whiteSpace: "pre-wrap" }}>
                    {current.excerpt}
                  </div>
                </div>
                {active > 0 &&
                  items[active - 1].kind === current.kind &&
                  ["Experience", "Education", "Project"].includes(
                    current.kind,
                  ) && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => {
                        const prev = items[active - 1];
                        const merged = {
                          ...prev,
                          selected: false,
                          private: prev.private || current.private,
                          details: prev.details + "\n" + current.details,
                          excerpt: prev.excerpt + "\n" + current.excerpt,
                          source: prev.source + " · " + current.source,
                        };
                        if (
                          merged.details.length > 5000 ||
                          merged.excerpt.length > 5000 ||
                          merged.source.length > 500
                        ) {
                          setError(
                            "Too long to combine safely. Keep separate entries.",
                          );
                          return;
                        }
                        setUndoGroup(items);
                        setItems([
                          ...items.slice(0, active - 1),
                          merged,
                          ...items.slice(active + 1),
                        ]);
                        setActive(active - 1);
                      }}
                    >
                      Combine with previous · {items[active - 1].title}
                    </button>
                  )}
                {undoGroup && (
                  <button
                    type="button"
                    className="plain"
                    onClick={() => {
                      setItems(undoGroup);
                      setUndoGroup(undefined);
                      setActive(0);
                    }}
                  >
                    Restore list before merge (discards later edits)
                  </button>
                )}
                {existing.some(
                  (r) =>
                    r.kind === current.kind &&
                    r.title.toLowerCase() === current.title.toLowerCase(),
                ) &&
                  !matches[active] && (
                    <p>
                      Similar title in your bank. Approval adds a separate
                      record.
                    </p>
                  )}
                <label>
                  Category
                  <select
                    value={current.kind}
                    onChange={(e) =>
                      update({
                        kind: e.target.value,
                        private:
                          current.private || e.target.value === "Contact",
                        selected: false,
                      })
                    }
                  >
                    {kinds.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                </label>
                {input("title", "Title or value", 120, true)}
                {input(
                  "context",
                  current.kind === "Experience"
                    ? "Employer"
                    : current.kind === "Contact"
                      ? "Contact type (e.g. Email or First name)"
                      : "Context",
                  160,
                  current.kind === "Experience",
                )}
                {current.kind === "Experience" &&
                  input("city", "Job city", 120)}
                {input("details", "Details", 5000, true)}
                <div className="dates">
                  {input("start", "Start (YYYY-MM)", 7)}
                  {input("end", "End or Present", 7)}
                </div>
                {current.kind !== "Contact" && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={current.private}
                      onChange={(e) =>
                        update({ private: e.target.checked, selected: false })
                      }
                    />
                    Private · exclude from reuse
                  </label>
                )}
                {problem(current) && <p role="alert">{problem(current)}</p>}
                {matches[active] ? (
                  <small>Already saved</small>
                ) : (
                  <label className="check">
                    <input
                      type="checkbox"
                      disabled={working || !!problem(current)}
                      checked={current.selected && !problem(current)}
                      onChange={(e) => update({ selected: e.target.checked })}
                    />
                    Include this item
                  </label>
                )}
              </form>
            ) : (
              <p>
                No recognized sections. Choose a line from the full text above.
              </p>
            )}
          </div>
          <div className="top commit">
            <small>
              {chosen.length} included · {fresh.length - chosen.length} left out
              · {items.length - fresh.length} already saved.{" "}
              {chosen.length > 250 ? "Choose up to 250." : ""}
            </small>
            <button
              disabled={working || !chosen.length || chosen.length > 250}
              onClick={() => void attempt(() => approve(chosen))}
            >
              Approve and save all ({chosen.length})
            </button>
          </div>
        </>
      )}
      {working && <p role="status">Processing locally…</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
