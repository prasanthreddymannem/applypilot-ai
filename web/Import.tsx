import { useState } from "react";
import { Upload, FileText } from "lucide-react";
import { extract, type Candidate, type Line } from "./extract";
import "./import.css";

type Item = Candidate & { selected: boolean };
type Existing = Omit<Candidate, "excerpt">;
function signature(r: Existing) {
  return (
    r.kind === "Skill"
      ? [r.kind, r.title]
      : [r.kind, r.title, r.context, r.start, r.end, r.details]
  )
    .join("|")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}
export function ImportResume({
  existing,
  kinds,
  csrf,
  commit,
  lock,
}: {
  existing: Existing[];
  kinds: string[];
  csrf: string;
  commit: (id: string, rows: Candidate[]) => Promise<void>;
  lock: (value: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [file, setFile] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [id, setId] = useState("");
  const [active, setActive] = useState(0);
  const current = items[active];
  const known = new Set(existing.map(signature));
  const matches = items.map((item) => known.has(signature(item)));
  const chosen = items.filter((item, i) => item.selected && !matches[i]);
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
  function review(data: Line[], name: string) {
    if (!data.length) throw Error("Paste readable resume text.");
    if (data.length > 3000) throw Error("Use fewer than 3,000 lines.");
    setFile(name);
    setLines(data);
    setActive(0);
    setId(crypto.randomUUID());
    setItems(extract(data, name).map((item) => ({ ...item, selected: false })));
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
      headers: { "X-Pilot": csrf },
      body: file,
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.detail || "Unable to read file.");
    review(data, file.name);
  }
  function update(change: Partial<Item>) {
    setItems(
      items.map((item, i) => (i === active ? { ...item, ...change } : item)),
    );
  }
  function input(
    name: "title" | "context" | "details" | "start" | "end",
    label: string,
    maxLength: number,
    required = false,
  ) {
    const props = {
      value: current[name],
      required,
      maxLength,
      onChange: (e: { target: { value: string } }) =>
        update({ [name]: e.target.value, selected: false }),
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
          <p>
            Review and correct suggestions before anything enters your bank. The
            original file stays on your machine.
          </p>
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
            <small>
              10 MiB maximum · up to 20 PDF pages · Docker Desktop required for
              files
            </small>
          </label>
          <label>
            Or paste your resume
            <textarea
              maxLength={150000}
              rows={6}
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
          <p>
            Check reading order and missing fields. Columns, images and unusual
            layouts may lose text. Select each item you approve.
          </p>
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
                        ? "· Approved"
                        : ""}
                  </small>
                  {item.title || "Untitled"}
                </button>
              ))}
            </div>
            {current ? (
              <form
                key={active}
                onSubmit={(e) => {
                  e.preventDefault();
                  setError("");
                  if (!current.selected) {
                    const { title, context, details, start, end, kind } =
                      current;
                    const validDate = /^[1-9]\d{3}(-(0[1-9]|1[012]))?$/;
                    if (
                      !title.trim() ||
                      !details.trim() ||
                      (kind === "Experience" && !context.trim()) ||
                      title.length > 120 ||
                      context.length > 160 ||
                      details.length > 5000 ||
                      current.excerpt.length > 5000
                    ) {
                      setError(
                        "Check required fields and lengths. For a long excerpt, add a shorter line from the full text.",
                      );
                      return;
                    }
                    if (
                      (start && !validDate.test(start)) ||
                      (end &&
                        (!start ||
                          (end !== "Present" && !validDate.test(end)) ||
                          end.slice(0, 4) < start.slice(0, 4) ||
                          (end.length === 7 && end < start)))
                    ) {
                      setError(
                        "Check date order. Use YYYY, YYYY-MM or Present for an end date.",
                      );
                      return;
                    }
                  }
                  update({ selected: !current.selected });
                  if (!current.selected && active + 1 < items.length)
                    setActive(active + 1);
                }}
              >
                <div className="quote">
                  <small>{current.source}</small>
                  <div>{current.excerpt}</div>
                </div>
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
                  current.kind === "Experience" ? "Employer" : "Context",
                  160,
                  current.kind === "Experience",
                )}
                {input("details", "Details", 5000, true)}
                <div className="dates">
                  {input("start", "Start (YYYY-MM)", 7)}
                  {input("end", "End or Present", 7)}
                </div>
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
                <button
                  disabled={working || matches[active]}
                  className="secondary"
                >
                  {matches[active]
                    ? "Already saved"
                    : current.selected
                      ? "Undo approval"
                      : "Approve item"}
                </button>
              </form>
            ) : (
              <p>
                No recognized sections. Choose a line from the full text above.
              </p>
            )}
          </div>
          <div className="top commit">
            <small>Only approved items will be saved as verified.</small>
            <button
              disabled={working || !chosen.length}
              onClick={() =>
                void attempt(() =>
                  commit(
                    id,
                    chosen.map(({ selected, ...item }) => item),
                  ),
                )
              }
            >
              Import approved ({chosen.length})
            </button>
          </div>
        </>
      )}
      {working && <p role="status">Processing locally…</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
