import { useState, useEffect } from "react";
import "./setup.css";
import { ContactUse, type Policy } from "./ContactUse";

const prompts: Record<string, string> = {
  "full name": "What name should appear on applications?",
  email: "Which email should employers use?",
  phone: "What's your phone number, including country code?",
  city: "Where are you based?",
  country: "Which country do you live in?",
  "street address": "What street address do you use on applications?",
  "postal code": "What's your postal code?",
  "expected salary":
    "What pay are you looking for? Include currency and time period.",
  "notice period": "How much notice do you need to give?",
  relocation: "Where would you be willing to relocate?",
  linkedin: "What's your LinkedIn URL?",
  github: "Do you have a GitHub link?",
  portfolio: "Where can someone see your work?",
  "country authorization":
    "What is your exact work authorization for this country?",
  "skill experience": "How much experience do you have with this skill?",
  "screening question": "How would you answer this common screening question?",
  "diversity preference":
    "How should optional diversity questions be handled? Save a preference only, without sensitive personal details.",
};
const topics: Record<string, string> = {
  "country authorization": "Country of employment",
  "skill experience": "Skill",
  "screening question": "Question",
};
type Resume = { name: string; id: string; size: number; created: string };
type Gemini = {
  saved: boolean | null;
  attempts: number;
  limit: number;
  lite: string;
  flash: string;
};
type Row = { status: string; context: string; title: string; kind: string };
type Props = {
  initialTab?: string;
  policy: Policy;
  api: (
    path: string,
    method?: string,
    body?: unknown,
    headers?: Record<string, string>,
  ) => Promise<any>;
  rows: Row[];
  reload: () => Promise<void>;
  lock: (b: boolean) => void;
  openImport: () => void;
};

export function Setup({
  initialTab = "Details",
  policy,
  api,
  rows,
  reload,
  lock,
  openImport,
}: Props) {
  const [files, setFiles] = useState<Resume[]>([]);
  const [settings, setSettings] = useState<Gemini>();
  const [key, setKey] = useState("");
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState("");
  const [topic, setTopic] = useState("");
  const [answer, setAnswer] = useState("");
  const [review, setReview] = useState(false);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [remove, setRemove] = useState("");
  const [tab, setTab] = useState(initialTab);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [confirmBatch, setConfirmBatch] = useState(false);
  const [added, setAdded] = useState<string[]>([]);
  const aliases: Record<string, string> = {
    name: "full name",
    "email address": "email",
    "phone number": "phone",
    mobile: "phone",
    location: "city",
  };
  const known = new Set(
    rows
      .filter((r) => r.kind === "Contact" && r.status !== "Withdrawn")
      .map((r) => aliases[r.context.toLowerCase()] || r.context.toLowerCase()),
  );
  if (known.has("first name") && known.has("last name")) known.add("full name");
  const fields = Object.keys(prompts).filter(
    (f) =>
      !known.has(f) &&
      !rows.some(
        (r) =>
          r.status !== "Withdrawn" && r.kind === "Story" && r.context === f,
      ),
  );
  const [field, setField] = useState(fields[0] || "");
  const privateOnly = !!topics[field] || field === "diversity preference";
  const share = !privateOnly && (choice ?? policy.enabled);
  function choose(f: string) {
    setField(f);
    setTopic("");
    setAnswer("");
    setReview(false);
  }
  function advance() {
    choose(fields[fields.indexOf(field) + 1] || "");
  }
  async function run(action: () => Promise<void>) {
    lock(true);
    setBusy(true);
    setNotice("");
    try {
      await action();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
      lock(false);
    }
  }
  async function loadFiles() {
    setFiles(await api("resumes"));
  }
  async function loadSettings() {
    setSettings(await api("gemini"));
  }
  useEffect(() => {
    void run(initialTab === "Gemini" ? loadSettings : loadFiles);
  }, []);
  async function save() {
    const result = await api("interview", "POST", {
      field,
      topic,
      answer,
      confirmed: true,
      share,
    });
    setUndo(result.id);
    setNotice("Saved " + field + " in your profile.");
    advance();
    await reload();
  }
  return (
    <div className="setup">
      <p>
        Import your resume first. I’ll skip contact details already in your
        profile. You can come back whenever you like.
      </p>
      <fieldset disabled={busy}>
        <button onClick={openImport}>Import resume</button>
        <div className="switch">
          {["Details", "Interview", "Resumes", "Gemini"].map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t);
                setNotice("");
                setKey("");
                setConsent(false);
                if (t === "Gemini") void run(loadSettings);
                if (t === "Resumes") void run(loadFiles);
              }}
            >
              {t}
            </button>
          ))}
        </div>
        {busy && <small>Working…</small>}
        {notice && <p role="status">{notice}</p>}
        {tab === "Details" && (
          <>
            <h3>Fill in the gaps</h3>
            <p>
              Skip anything you prefer. Add another country, skill or question
              later in Interview. Private notes stay out of autofill.
            </p>
            {!confirmBatch && (
              <ContactUse
                policy={policy}
                value={choice}
                change={(v) =>
                  void run(async () => {
                    if (policy.labels.length) {
                      await api("contact-use", "PUT", {
                        enabled: v,
                        versions: policy.versions,
                      });
                      await reload();
                    }
                    setChoice(v);
                  })
                }
              />
            )}
            {fields.map((f) => {
              const topicKey = f + "-topic";
              if (confirmBatch)
                return answers[f]?.trim() ? (
                  <div className="reply" key={f}>
                    <strong>
                      {f} · {answers[topicKey]}
                    </strong>
                    <br />
                    {answers[f]}
                    <br />
                    <small>
                      {topics[f] ||
                      f === "diversity preference" ||
                      !(choice ?? policy.enabled)
                        ? "Private"
                        : "Available for applications"}
                    </small>
                  </div>
                ) : null;
              return (
                <div className="setupQuestion" key={f}>
                  <strong>{prompts[f]}</strong>
                  {topics[f] && (
                    <input
                      aria-label={topics[f]}
                      placeholder={topics[f]}
                      maxLength={120}
                      value={answers[topicKey] || ""}
                      onChange={(e) =>
                        setAnswers({ ...answers, [topicKey]: e.target.value })
                      }
                    />
                  )}
                  <input
                    aria-label={f}
                    placeholder={f}
                    maxLength={topics[f] ? 5000 : 120}
                    value={answers[f] || ""}
                    onChange={(e) =>
                      setAnswers({ ...answers, [f]: e.target.value })
                    }
                  />
                </div>
              );
            })}
            {!confirmBatch ? (
              <button
                disabled={!fields.some((f) => answers[f]?.trim())}
                onClick={() => {
                  const missing = fields.find(
                    (f) =>
                      topics[f] &&
                      answers[f]?.trim() &&
                      !answers[f + "-topic"]?.trim(),
                  );
                  if (missing)
                    return setNotice(
                      "Enter the " + topics[missing].toLowerCase() + " first.",
                    );
                  setNotice("");
                  setConfirmBatch(true);
                }}
              >
                Review answers
              </button>
            ) : (
              <div className="actions">
                <button
                  onClick={() =>
                    void run(async () => {
                      const ids: string[] = [];
                      try {
                        for (const f of fields.filter((f) =>
                          answers[f]?.trim(),
                        )) {
                          const { id } = await api("interview", "POST", {
                            field: f,
                            topic: answers[f + "-topic"] || "",
                            answer: answers[f],
                            confirmed: true,
                            share:
                              !topics[f] &&
                              f !== "diversity preference" &&
                              (choice ?? policy.enabled),
                          });
                          ids.push(id);
                          setAnswers((old) => ({
                            ...old,
                            [f]: "",
                            [f + "-topic"]: "",
                          }));
                        }
                        setNotice(
                          "Details saved. Add Gemini if you like, or close to start your search.",
                        );
                      } catch (e) {
                        throw Error(
                          ids.length +
                            " saved. " +
                            (e instanceof Error
                              ? e.message
                              : "Check the remaining answers."),
                        );
                      } finally {
                        setConfirmBatch(false);
                        setAdded((old) => [...old, ...ids]);
                        await reload();
                      }
                    })
                  }
                >
                  Confirm and save answers
                </button>
                <button
                  className="secondary"
                  onClick={() => setConfirmBatch(false)}
                >
                  Edit
                </button>
              </div>
            )}
            {added.length > 0 && (
              <button
                className="secondary"
                onClick={() =>
                  void run(async () => {
                    await api(
                      "evidence/" + added[added.length - 1],
                      "DELETE",
                      undefined,
                      { "If-Match": "2" },
                    );
                    setAdded(added.slice(0, -1));
                    await reload();
                    setNotice("Last detail removed.");
                  })
                }
              >
                Undo last detail
              </button>
            )}
          </>
        )}
        {tab === "Interview" && (
          <>
            {!review && (
              <ContactUse
                policy={policy}
                value={choice}
                change={(v) =>
                  void run(async () => {
                    if (policy.labels.length) {
                      await api("contact-use", "PUT", {
                        enabled: v,
                        versions: policy.versions,
                      });
                      await reload();
                    }
                    setChoice(v);
                    setNotice(
                      v
                        ? "Contact sharing enabled for applications."
                        : "Contact sharing disabled.",
                    );
                  })
                }
              />
            )}
            <label>
              Interview topic
              <select
                disabled={review}
                value={field}
                onChange={(e) => choose(e.target.value)}
              >
                <option value="">Choose a topic</option>
                {fields.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
            {field ? (
              <>
                <p className="bubble">{prompts[field]}</p>
                {review ? (
                  <>
                    <p className="reply">
                      {topic && topic + " · "}
                      {answer}
                    </p>
                    <p>
                      Save this as verified {field}
                      {share
                        ? " for use in supported applications"
                        : " privately in your profile"}
                      ?
                    </p>
                    <div className="actions">
                      <button onClick={() => void run(save)}>
                        Confirm and save
                      </button>
                      <button
                        className="secondary"
                        onClick={() => setReview(false)}
                      >
                        Edit
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    {topics[field] && (
                      <label>
                        {topics[field]}
                        <input
                          maxLength={120}
                          value={topic}
                          onChange={(e) => setTopic(e.target.value)}
                        />
                      </label>
                    )}
                    <label>
                      Your answer
                      <textarea
                        rows={3}
                        maxLength={privateOnly ? 5000 : 120}
                        value={answer}
                        onChange={(e) => setAnswer(e.target.value)}
                      />
                    </label>
                    {privateOnly && (
                      <small>
                        Private career note. Select this topic again to add
                        another.
                      </small>
                    )}
                    <div className="actions">
                      <button
                        disabled={
                          !answer.trim() || (!!topics[field] && !topic.trim())
                        }
                        onClick={() => setReview(true)}
                      >
                        Review answer
                      </button>
                      <button className="secondary" onClick={advance}>
                        Skip
                      </button>
                    </div>
                  </>
                )}
              </>
            ) : (
              <p>You’re at the end. Pick a topic above to add more.</p>
            )}
            {undo && (
              <button
                className="secondary"
                onClick={() =>
                  void run(async () => {
                    await api("evidence/" + undo, "DELETE", undefined, {
                      "If-Match": "2",
                    });
                    setUndo("");
                    await reload();
                    setNotice("Last interview entry removed.");
                  })
                }
              >
                Undo last save
              </button>
            )}
            <small>
              Edit or delete saved entries in Contacts and Career stories. Your
              bank export includes private entries.
            </small>
          </>
        )}
        {tab === "Resumes" && (
          <>
            <p>
              Enable “Keep the original file” when importing. Files are kept in
              the local database, outside JSON exports. Identical files are
              stored once.
            </p>
            {!files.length && !busy && <small>No saved files yet.</small>}
            {files.map((f) => (
              <div className="savedFile" key={f.id}>
                <a href={"/api/v1/resumes/" + f.id} download>
                  {f.name}
                </a>
                <small>
                  {Math.ceil(f.size / 1024)} KB ·{" "}
                  {new Date(f.created).toLocaleString()}
                </small>
                {remove === f.id ? (
                  <>
                    <p>
                      Delete this original? Reviewed evidence stays in your
                      bank.
                    </p>
                    <div className="actions">
                      <button
                        onClick={() =>
                          void run(async () => {
                            await api("resumes/" + f.id, "DELETE");
                            await loadFiles();
                            setRemove("");
                          })
                        }
                      >
                        Delete file
                      </button>
                      <button
                        className="secondary"
                        onClick={() => setRemove("")}
                      >
                        Cancel
                      </button>
                    </div>
                  </>
                ) : (
                  <button className="secondary" onClick={() => setRemove(f.id)}>
                    Remove
                  </button>
                )}
              </div>
            ))}
          </>
        )}
        {tab === "Gemini" && settings && (
          <>
            <strong>
              Optional · {settings.attempts} of {settings.limit} Gemini
              assistant attempts today
            </strong>
            <p>
              On the free tier Google may use prompts to improve products and
              human reviewers may read them. This test sends a fixed message
              only. Your resume and interview stay on this computer.
            </p>
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
            >
              Get a key in Google AI Studio ↗
            </a>
            {settings.saved === null ? (
              <p>
                Gemini setup unavailable. Run the standard launcher and unlock
                your operating system’s credential store.
              </p>
            ) : (
              <>
                <label>
                  {settings.saved
                    ? "Key saved · leave blank to retest"
                    : "Gemini API key"}
                  <input
                    type="password"
                    autoComplete="off"
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                  />
                </label>
                <details>
                  <summary>Advanced model settings</summary>
                  <label>
                    Flash-Lite model
                    <input
                      value={settings.lite}
                      onChange={(e) =>
                        setSettings({ ...settings, lite: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Flash model for optional draft selection
                    <input
                      value={settings.flash}
                      onChange={(e) =>
                        setSettings({ ...settings, flash: e.target.value })
                      }
                    />
                  </label>
                </details>
                <label className="retain">
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  I understand and want to test Flash-Lite. Save the key in my
                  OS credential store on success.
                </label>
                <button
                  disabled={!consent || (!key.trim() && !settings.saved)}
                  onClick={() =>
                    void run(async () => {
                      try {
                        await api("gemini/test", "POST", {
                          lite: settings.lite,
                          flash: settings.flash,
                          key: key.trim(),
                          consent,
                        });
                        setNotice("Flash-Lite responded. Settings saved.");
                      } finally {
                        setKey("");
                        setConsent(false);
                        await loadSettings();
                      }
                    })
                  }
                >
                  Test and save
                </button>
                {settings.saved && (
                  <button
                    className="secondary"
                    onClick={() =>
                      void run(async () => {
                        await api("gemini", "DELETE");
                        setKey("");
                        await loadSettings();
                        setNotice("Key removed.");
                      })
                    }
                  >
                    Remove saved key
                  </button>
                )}
              </>
            )}
          </>
        )}
      </fieldset>
    </div>
  );
}
