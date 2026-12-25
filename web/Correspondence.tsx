import { useState, useEffect } from "react";
import type { Job, Fit } from "./Jobs";

export type Fact = {
  kind: string;
  status: string;
  private: boolean;
  version: number;
  title: string;
  details: string;
  context: string;
  start: string;
  end: string;
  outcome: string;
};
type Event = Job["events"][number];
type Props = {
  initialSubject?: string;
  api: (path: string, method?: string) => Promise<any>;
  id: string;
  active: boolean;
  job: Job;
  fit: Fit[];
  records: Record<string, Fact>;
  save: (event: Partial<Event>) => void;
  busy: boolean;
};

const categories = [
  [
    "Rejected",
    /not (?:be )?(?:moving|proceeding|going) forward|not selected|other candidates|regret to inform|unsuccessful/i,
    "Check the decision and consider requesting feedback.",
    "Thank you for letting me know. If you can share any feedback on my application, I would appreciate it.",
  ],
  [
    "Offer",
    /pleased to offer|offer letter|job offer|extend (?:you )?an offer/i,
    "Verify the sender and review all terms before deciding.",
    "Thank you for sharing the offer. Could you confirm the deadline for my decision?",
  ],
  [
    "Interviewing",
    /interview (?:invite|invitation|scheduled|confirmed|availability)|schedule (?:a|an|your) (?:\w+ )?interview|invite you (?:for|to) (?:a|an) (?:\w+ )?interview/i,
    "Check the time zone and add the interview to your calendar.",
    "Thank you for the interview invitation. Could you confirm the time zone, format and expected duration?",
  ],
  [
    "Assessment received",
    /\b(?:assessment|coding test|take.home assignment|coding challenge)\b/i,
    "Check the deadline. Complete the assessment yourself.",
    "Thank you for sharing the assessment. Could you confirm the deadline and permitted tools?",
  ],
  [
    "Acknowledgement",
    /received your application|thank you for applying|application (?:received|submitted)/i,
    "Confirm the exact posting before recording an application.",
    "Thank you for confirming receipt. I look forward to hearing about the next steps.",
  ],
  [
    "Recruiter response",
    /recruiter|reaching out|your availability|discuss (?:the|this) (?:opportunity|position)|schedule a call/i,
    "Verify the contact and share only details needed for this role.",
    "Thank you for reaching out. Could you share the role details and next steps?",
  ],
] as const;
export function Inbox({
  reload,
  jobs,
  api,
  choose,
}: {
  reload: () => Promise<void>;
  jobs: Record<string, Job>;
  api: Props["api"];
  choose: (id: string, subject: string) => void;
}) {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [items, setItems] = useState<
    { subject: string; jobs: string[]; updated?: string }[]
  >([]);
  const [automatic, setAutomatic] = useState(false);
  const [watching, setWatching] = useState(false);
  useEffect(() => {
    let live = true;
    let checked: number | undefined;
    async function refresh() {
      try {
        const info = await api("mail");
        if (!live) return;
        setEnabled(info.enabled);
        setWatching(info.watching);
        if (info.watching) setAutomatic(true);
        if (info.error) setStatus(info.error);
        if (checked && info.checked && checked !== info.checked) await reload();
        checked = info.checked;
      } catch {
        if (live)
          setStatus(
            "Cannot reach ApplyPilot. Check that the launcher is running.",
          );
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 60000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  if (!enabled || !Object.keys(jobs).length) return null;
  async function read(poll = false) {
    setItems([]);
    setBusy(true);
    setStatus(
      poll
        ? "Checking Gmail…"
        : "Authorize metadata access in the Google sign-in window.",
    );
    try {
      const matches = await api(
        "mail" + (automatic ? "?automatic=true&poll=" + poll : ""),
        "POST",
      );
      setWatching(automatic);
      setItems(matches);
      if (matches.some((item: { updated?: string }) => item.updated))
        await reload();
      setStatus(
        matches.length
          ? "Check the sender and verify any status changes in Jobs."
          : "No matching subjects found in this sample.",
      );
    } catch (e) {
      setWatching(false);
      setStatus(e instanceof Error ? e.message : "Unable to read Gmail.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="sheet">
      <summary>Check recruiter updates across jobs</summary>
      <p>
        Read up to 15 Gmail inbox subjects in one sign-in. No message bodies or
        attachments. Review uncertain matches yourself.
      </p>
      <label>
        <input
          type="checkbox"
          checked={automatic}
          disabled={busy}
          onChange={(e) => {
            setAutomatic(e.target.checked);
            if (!e.target.checked) {
              setWatching(false);
              void api("mail", "DELETE").catch(() =>
                setStatus("Could not disconnect. Sign out."),
              );
            }
          }}
        />{" "}
        Check interview and assessment notices every five minutes in the
        background. Keep ApplyPilot running. Sign out or uncheck to disconnect.
      </label>
      <button disabled={busy} onClick={() => void read()}>
        {watching
          ? "Check now"
          : automatic
            ? "Connect and monitor Gmail"
            : "Check Gmail"}
      </button>
      {watching && <p>Background monitoring enabled for this sign-in.</p>}
      <p role="status">{status}</p>
      {items.map((item, i) => {
        const labels = categories.filter((c) => c[1].test(item.subject));
        return (
          <article key={i}>
            <strong>
              {labels.length === 1 ? labels[0][0] : "Check message"}
            </strong>
            <p>{item.subject}</p>
            {item.updated && <strong>Status updated to {item.updated}</strong>}
            {item.jobs.map(
              (key) =>
                jobs[key] && (
                  <button
                    key={key}
                    className="secondary"
                    onClick={() => choose(key, item.subject)}
                  >
                    Review for {jobs[key].role} · {jobs[key].company}
                  </button>
                ),
            )}
          </article>
        );
      })}
    </details>
  );
}
export function Correspondence({
  initialSubject,
  job,
  fit,
  records,
  save,
  busy,
  id,
  api,
  active,
}: Props) {
  const [mail, setMail] = useState(false);
  const [subjects, setSubjects] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (active)
      api("mail")
        .then((r) => setMail(r.enabled))
        .catch(() => setMail(false));
  }, [active]);
  async function read() {
    setReading(true);
    setSubjects([]);
    setMessage("Authorize access in your browser.");
    try {
      const hits = await api("mail/" + id, "POST");
      setSubjects(hits);
      setMessage(
        hits.length
          ? "Check the sender in Gmail before acting."
          : "No matching subjects in this sample.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to check Gmail.");
    } finally {
      setReading(false);
    }
  }
  function inspect(value: string) {
    setText(value);
    setConfirmed(false);
    setAccepted(false);
    setNote("");
    setFollow("");
    const found = categories.filter((c) => c[1].test(value));
    setCategory(found.length === 1 ? found[0][0] : "");
  }
  useEffect(() => {
    if (initialSubject) inspect(initialSubject);
  }, [initialSubject]);
  const [text, setText] = useState("");
  const [kind, setKind] = useState("");
  const [draft, setDraft] = useState("");
  const [follow, setFollow] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [note, setNote] = useState("");
  const [category, setCategory] = useState("");
  const [accepted, setAccepted] = useState(false);
  const last = job.events[job.events.length - 1];
  const sent = job.events.some((e) => e.submitted);
  const supported = Object.entries(records).filter(
    ([, r]) => !r.private && r.status === "Verified" && r.kind !== "Contact",
  );
  const linked = new Set(
    fit.flatMap((m) =>
      m.evidence
        .filter((e) => records[e.id]?.version === e.version)
        .map((e) => e.id),
    ),
  );
  const facts = supported
    .sort(([a], [b]) => Number(linked.has(b)) - Number(linked.has(a)))
    .map(([, r]) => r);
  const skills = facts
    .filter((r) => r.kind === "Skill")
    .map((r) => r.title)
    .slice(0, 10);
  const stories = facts.filter((r) =>
    ["Story", "Project", "Experience", "Achievement"].includes(r.kind),
  );
  const highlight = stories[0];
  const intro = skills.length
    ? "My skills include " + skills.slice(0, 3).join(", ") + "."
    : "";
  const example = highlight
    ? [highlight.title, highlight.details, highlight.outcome]
        .filter(Boolean)
        .join(" · ")
    : "";
  const role = job.role + " at " + job.company;
  const summary = [intro, example].filter(Boolean).join("\n\n");
  const resume = [...new Set(facts.map((f) => f.kind))]
    .filter((k) => k !== "Skill" && k !== "Story")
    .map((k) =>
      [
        k.toUpperCase(),
        ...facts
          .filter((f) => f.kind === k)
          .map((f) =>
            [
              [f.title, f.context, [f.start, f.end].filter(Boolean).join(" – ")]
                .filter(Boolean)
                .join(" · "),
              f.details,
              f.outcome,
            ]
              .filter(Boolean)
              .join("\n"),
          ),
      ].join("\n\n"),
    )
    .join("\n\n");
  const suggestions: Record<string, string> = {
    "Professional summary": summary,
    Resume: [
      "Target role · " + role,
      skills.length ? "SKILLS\n" + skills.join(", ") : "",
      resume,
    ]
      .filter(Boolean)
      .join("\n\n"),
    "Cover letter":
      "Dear hiring team,\n\nI’m applying for " +
      role +
      ".\n\n" +
      summary +
      "\n\nI’d welcome the opportunity to discuss how my experience could contribute to the team. Thank you for considering my application.",
    "Referral request":
      "Hello,\n\nI’m interested in " +
      role +
      ". " +
      summary +
      "\n\nWould you be comfortable referring me, or sharing what the team looks for in candidates?",
    "Recruiter message":
      "Hello,\n\nI’m interested in " +
      role +
      ". " +
      summary +
      "\n\nCould we discuss whether my background fits the team’s needs?",
    "Follow-up":
      "Hello,\n\nI’m following up on my application for " +
      role +
      ". Could you share any updates on the hiring timeline? Thank you for your time.",
  };
  const detected = categories.filter((c) => c[1].test(text));
  const selected = categories.find((c) => c[0] === category);
  const duplicate = job.events.some((e) =>
    e.note.startsWith("Message · " + category + " · " + note.trim() + "\n"),
  );
  const versions = job.events.filter((e) => e.document);
  function edit(name: string, value: string) {
    setKind(name);
    setDraft(value);
  }
  return (
    <>
      <article className="sheet">
        <h2>Application materials</h2>
        <p>
          Editable drafts use verified, shared details with job matches first.
          Check the wording and add your contact details before sharing. The
          original resume is unchanged.
        </p>
        {!summary && (
          <p>
            Verify a skill, project or work example to personalize these drafts.
          </p>
        )}
        <div className="actions">
          {Object.keys(suggestions).map((name) => (
            <button
              key={name}
              className="secondary"
              disabled={name === "Follow-up" ? !sent : !summary}
              onClick={() => edit(name, suggestions[name])}
            >
              {name}
            </button>
          ))}
        </div>
        {kind && (
          <>
            <label>
              {kind}
              <textarea
                rows={10}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            </label>
            {versions.some((e) => e.document?.kind === kind) && (
              <p>
                A version already exists. Check history before contacting anyone
                again.
              </p>
            )}
            <div className="actions">
              <button
                disabled={busy || !draft.trim() || draft.length > 30000}
                onClick={() =>
                  save({
                    stage: last.stage,
                    follow: last.follow,
                    note: "Saved draft · " + kind,
                    document: { kind, text: draft },
                  })
                }
              >
                Save version
              </button>
              <button
                className="secondary"
                disabled={!draft.trim()}
                onClick={() => {
                  const a = document.createElement("a");
                  a.href = URL.createObjectURL(
                    new Blob([draft], { type: "text/plain;charset=utf-8" }),
                  );
                  a.download = kind + ".txt";
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
                }}
              >
                Download text
              </button>
            </div>
            {draft.length > 30000 && (
              <p>Shorten to 30,000 characters to save a version.</p>
            )}
          </>
        )}
        {versions.map((e, i) => (
          <details key={e.at}>
            <summary>
              {e.document!.kind} · {new Date(e.at).toLocaleString()}
            </summary>
            <p style={{ whiteSpace: "pre-wrap" }}>{e.document!.text}</p>
            <button onClick={() => edit(e.document!.kind, e.document!.text)}>
              Edit a copy
            </button>
          </details>
        ))}
      </article>
      <article className="sheet">
        <h2>Review a message</h2>
        {mail && (
          <>
            <p>
              Optional Google sign-in reads up to 15 inbox subject lines using
              metadata access. Matching subjects stay in this session. No
              message bodies or attachments are requested.
            </p>
            <button disabled={reading} onClick={read}>
              Check Gmail subjects
            </button>
            <p role="status">{message}</p>
            {subjects.map((s, i) => (
              <button key={i} className="secondary" onClick={() => inspect(s)}>
                {s}
              </button>
            ))}
          </>
        )}
        <p>
          Paste the latest email only. Analysis runs in this page. Only the
          category, note and follow-up date are saved when you confirm. Nothing
          is sent.
        </p>
        <label>
          Email excerpt
          <textarea
            rows={4}
            value={text}
            maxLength={20000}
            onChange={(e) => inspect(e.target.value)}
          />
        </label>
        {text && (
          <>
            <p>
              {detected.length === 1
                ? "Suggested from wording. Verify the sender and message."
                : "Unclear or overlapping signals. Choose the correct type."}
            </p>
            <label>
              Message type
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setConfirmed(false);
                  setAccepted(false);
                }}
              >
                <option value="">Choose a type</option>
                {categories.map((c) => (
                  <option key={c[0]}>{c[0]}</option>
                ))}
              </select>
            </label>
            {selected && (
              <>
                <p>{selected[2]}</p>
                <button
                  className="secondary"
                  onClick={() =>
                    edit(
                      "Reply",
                      "Hello,\n\n" + selected[3] + "\n\nBest regards",
                    )
                  }
                >
                  Draft reply above
                </button>
                <label>
                  Short note for this job
                  <input
                    maxLength={400}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                  />
                </label>
                <label>
                  Reminder date
                  <input
                    type="date"
                    value={follow}
                    onChange={(e) => setFollow(e.target.value)}
                  />
                </label>
                {duplicate && (
                  <p>Already logged. Add a distinct note for a new message.</p>
                )}
                <label className="check">
                  <input
                    type="checkbox"
                    checked={accepted}
                    onChange={(e) => setAccepted(e.target.checked)}
                  />
                  I checked that this message belongs to {role}
                </label>
                {category === "Acknowledgement" && !sent && (
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    I verified successful submission for this exact job
                  </label>
                )}
                <button
                  disabled={busy || !accepted || duplicate || !note.trim()}
                  onClick={() =>
                    save({
                      stage: confirmed
                        ? "Applied"
                        : ["Acknowledgement", "Recruiter response"].includes(
                              category,
                            )
                          ? last.stage
                          : category,
                      submitted: confirmed,
                      follow: follow || last.follow,
                      note:
                        "Message · " +
                        category +
                        " · " +
                        note.trim() +
                        "\nReviewed against " +
                        role,
                    })
                  }
                >
                  Record {category} in history
                </button>
              </>
            )}
          </>
        )}
      </article>
    </>
  );
}
