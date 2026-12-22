import { useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import {
  Send,
  Layers,
  BriefcaseBusiness,
  Code2,
  Trophy,
  BookOpen,
  Folder,
  ShieldCheck,
  LockKeyhole,
  Plus,
  Search,
  X,
  ChevronRight,
  LogOut,
  HardDrive,
  FileText,
  Pencil,
  Trash2,
  CheckCircle2,
} from "lucide-react";
import "./style.css";
import { Prepare } from "./Prepare";
import { Agent } from "./Agent";
import { Jobs } from "./Jobs";
import { Pairings } from "./Pairings";
import {
  Compass,
  Bell,
  Settings,
  Puzzle,
  Menu,
  ArrowRight,
  FileUp,
  ListChecks,
} from "lucide-react";
import "./workspace.css";
import { ImportResume } from "./Import";
import { contactPolicy } from "./ContactUse";
import { Setup } from "./Setup";
import { GraduationCap, Contact, Upload } from "lucide-react";

const kinds = [
  "Skill",
  "Experience",
  "Project",
  "Achievement",
  "Story",
  "Education",
  "Contact",
];
const icons = [
  Code2,
  BriefcaseBusiness,
  Folder,
  Trophy,
  BookOpen,
  GraduationCap,
  Contact,
];
const labels = [
  "Skills",
  "Work experience",
  "Projects",
  "Achievements",
  "Career stories",
  "Education",
  "Contacts",
];
const blank = {
  kind: "Skill",
  title: "",
  context: "",
  details: "",
  source: "",
  private: false,
  start: "",
  end: "",
  outcome: "",
  city: "",
};
type Entry = typeof blank;
type Row = Entry & {
  status: string;
  version: number;
  changed: string;
  excerpt?: string;
};
type Session = {
  emailLogin?: boolean;
  setup: boolean;
  logged: boolean;
  csrf: string;
};
let csrf = "";
const setupCode = new URLSearchParams(location.hash.slice(1)).get("setup");
if (setupCode) history.replaceState(null, "", location.pathname);
async function api(
  path: string,
  method = "GET",
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const response = await fetch("/api/v1/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-Pilot": csrf,
      ...headers,
    },
    body: JSON.stringify(body),
  }).catch(() => {
    throw Error(
      "Couldn’t reach ApplyPilot. Keep the launcher open and try again.",
    );
  });
  const value = await response.json().catch(() => null);
  if (
    response.status === 401 &&
    path !== "sessions" &&
    value?.detail?.startsWith("Session expired")
  ) {
    resetWorkspace();
    throw Error("Please sign in again.");
  }
  if (!response.ok)
    throw Error(
      value?.detail || "Request failed. Check the local server and try again.",
    );
  return value;
}
function Brand() {
  return (
    <div className="brand">
      <span>
        <Send size={20} />
      </span>
      ApplyPilot <b>AI</b>
    </div>
  );
}
function Badge({ row }: { row: Row }) {
  return (
    <span className={"badge " + row.status}>
      {row.status === "Verified" && <CheckCircle2 size={14} />}
      {row.status}
    </span>
  );
}
function App() {
  const [view, setView] = useState("agent");
  const [jobTarget, setJobTarget] = useState("");
  const [setupTab, setSetupTab] = useState("Details");
  const [prepQuery, setPrepQuery] = useState("");
  const jobs = view === "jobs";
  function go(place: string, id = "") {
    setMenu(false);
    if (place === "import") {
      setFromSetup(true);
      setSetupTab("Details");
      setPanel("Import resume");
      return;
    }
    if (place === "pair") return pair();
    if (["settings", "setup", "gemini"].includes(place)) {
      setSetupTab(place === "setup" ? "Details" : "Gemini");
      setPanel(place === "settings" ? "Settings" : "Profile setup");
      return;
    }
    if (place === "jobs") {
      setJobTarget(id);
      applications();
      return;
    }
    if (place === "profile") {
      setKind("");
      setFilter("");
      setQuery("");
      void run(reload);
    }
    if (place === "prepare") setPrepQuery(id);
    setView(place);
    window.scrollTo(0, 0);
  }
  const [menu, setMenu] = useState(false);
  const [pairedJob, setPairedJob] = useState("");
  const [workspaceVersion, setWorkspaceVersion] = useState(0);
  const [visited, setVisited] = useState(false);
  const [creating, setCreating] = useState(false);
  function applications(create = false) {
    setMenu(false);
    setVisited(true);
    setView("jobs");
    setCreating(create);
    window.scrollTo(0, 0);
  }
  function pair(job = "") {
    setMenu(false);
    setPairedJob(job);
    setPanel("Browser extension");
  }
  const [session, setSession] = useState<Session>();
  const [mailSent, setMailSent] = useState(false);
  const [address, setAddress] = useState("");
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [kind, setKind] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [panel, setPanel] = useState("");
  const [fromSetup, setFromSetup] = useState(false);
  const [key, setKey] = useState("");
  const [history, setHistory] = useState<Row[]>([]);
  const [draft, setDraft] = useState<Entry>(blank);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [restoring, setRestoring] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const current = history[0];
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please retry.");
    } finally {
      setBusy(false);
    }
  }
  async function reload() {
    setRows(await api("evidence"));
  }
  async function initialize() {
    const info = await api("state");
    csrf = info.csrf;
    setSession(info);
    if (info.logged) {
      await reload();
      if (location.hash === "#import") {
        window.history.replaceState(null, "", location.pathname);
        setPanel("Import resume");
      }
    }
  }
  useEffect(() => {
    void run(initialize);
  }, []);
  useEffect(() => {
    if (panel) {
      dialog.current?.showModal();
      dialog.current?.scrollTo(0, 0);
    } else dialog.current?.close();
  }, [panel]);
  function close() {
    setFromSetup(false);
    setPanel("");
    setError("");
    setHistory([]);
  }
  const alert = error && <p role="alert">{error}</p>;
  if (!session)
    return (
      <main className="gate">
        {error ? (
          <div className="card">
            {alert}
            <button onClick={() => void run(initialize)}>Retry</button>
          </div>
        ) : (
          "Opening ApplyPilot…"
        )}
      </main>
    );
  if (!session.logged && session.emailLogin)
    return (
      <div className="gate">
        <form
          className="card"
          onSubmit={(event) => {
            event.preventDefault();
            const code = new FormData(event.currentTarget).get("otp");
            void run(async () => {
              if (!mailSent) {
                await api("otp/request", "POST", { email: address.trim() });
                setMailSent(true);
              } else {
                await api("otp/verify", "POST", { code });
                await initialize();
                setMailSent(false);
                setAddress("");
              }
            });
          }}
        >
          <Brand />
          <h1>{mailSent ? "Check your email" : "Sign in to ApplyPilot"}</h1>
          {mailSent ? (
            <>
              <p>
                We sent a six-digit code to {address}. Use it in this browser
                within five minutes.
              </p>
              <label>
                Email code
                <input
                  key="otp"
                  name="otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  autoFocus
                />
              </label>
            </>
          ) : (
            <>
              <p>Enter your email to sign in or create your own profile.</p>
              <label>
                Email
                <input
                  key="email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  required
                  maxLength={254}
                />
              </label>
            </>
          )}
          {alert}
          <button disabled={busy}>
            {busy
              ? "Please wait…"
              : mailSent
                ? "Verify and sign in"
                : "Email me a code"}
          </button>
          {mailSent && (
            <button
              className="secondary"
              type="button"
              disabled={busy}
              onClick={() => {
                setMailSent(false);
                setError("");
              }}
            >
              Change email or request another code
            </button>
          )}
        </form>
      </div>
    );
  if (!session.logged)
    return (
      <div className="gate">
        <form
          className="card"
          onSubmit={(event) => {
            event.preventDefault();
            const data = Object.fromEntries(new FormData(event.currentTarget));
            void run(async () => {
              await api(session.setup ? "setup" : "sessions", "POST", data);
              await initialize();
            });
          }}
        >
          <Brand />
          <h1>{session.setup ? "Set up ApplyPilot" : "Welcome back"}</h1>
          <p>
            {session.setup
              ? "Save your experience once, then use it to compare jobs and answer screening questions."
              : "Unlock your jobs and profile on this computer."}
          </p>
          {session.setup && setupCode && !error && (
            <input type="hidden" name="code" value={setupCode} />
          )}
          {session.setup && (!setupCode || error) && (
            <label>
              Setup code shown in the launcher window
              <input required name="code" autoComplete="off" />
            </label>
          )}
          <label>
            Password
            <input
              type="password"
              name="password"
              required
              minLength={12}
              maxLength={256}
              autoComplete={session.setup ? "new-password" : "current-password"}
            />
          </label>
          {session.setup && (
            <small>
              Use at least 12 characters. Keep your password safe. There is no
              email recovery.
            </small>
          )}
          {alert}
          <button disabled={busy}>
            {session.setup ? "Create profile" : "Unlock"}
            <ChevronRight size={17} />
          </button>
        </form>
      </div>
    );
  const all = Object.entries(rows).sort((a, b) =>
    b[1].changed.localeCompare(a[1].changed),
  );
  const visible = all.filter(
    ([, r]) =>
      (!kind || r.kind === kind) &&
      (!filter || r.status === filter) &&
      [r.title, r.details, r.context, r.source, r.outcome]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function create() {
    setKey(crypto.randomUUID());
    setHistory([]);
    setDraft({
      ...blank,
      kind: kind || "Skill",
      private: kind === "Contact" && !contactPolicy(rows).enabled,
    });
    setError("");
    setPanel("Add detail");
  }
  async function open(id: string) {
    const data = await api("evidence/" + id);
    setHistory(data);
    setKey(id);
    setPanel("Profile detail");
  }
  function edit() {
    const values = Object.fromEntries(
      Object.keys(blank).map((field) => [
        field,
        current[field as keyof Entry] ?? blank[field as keyof Entry],
      ]),
    ) as Entry;
    setDraft(values);
    setError("");
    setPanel("Edit detail");
  }
  async function change(action: string) {
    await api(
      "evidence/" + key + (action ? "/" + action : ""),
      action ? "POST" : "DELETE",
      undefined,
      { "If-Match": String(current.version) },
    );
    if (action) await open(key);
    else close();
    await reload();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (current)
        await api("evidence/" + key, "PATCH", draft, {
          "If-Match": String(current.version),
        });
      else await api("evidence", "POST", draft, { "Idempotency-Key": key });
      setKind("");
      setQuery("");
      setFilter("");
      await open(key);
      await reload();
    });
  }
  function field(
    name: Exclude<keyof Entry, "private">,
    label: string,
    required = false,
    multi = false,
    maxLength = 120,
  ) {
    const props = {
      required,
      maxLength,
      value: draft[name],
      onChange: (e: { target: { value: string } }) =>
        setDraft({ ...draft, [name]: e.target.value }),
    };
    return (
      <label>
        {label}
        {required ? " *" : ""}
        {multi ? <textarea rows={4} {...props} /> : <input {...props} />}
      </label>
    );
  }
  const index = kinds.indexOf(draft.kind);
  function backup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const credentials = session?.emailLogin
      ? {}
      : { password: data.get("password") };
    const file = data.get("file") as File | null;
    void run(async () => {
      if (file?.size) {
        let archive;
        try {
          archive = JSON.parse(await file.text());
        } catch {
          throw Error("Choose a valid ApplyPilot JSON backup.");
        }
        const result = await api("restores", "POST", { credentials, archive });
        await reload();
        setWorkspaceVersion((v) => v + 1);
        setNotice("Restored " + result.count + " details.");
      } else {
        const archive = await api("exports", "POST", credentials);
        const link = document.createElement("a");
        link.href = URL.createObjectURL(
          new Blob([JSON.stringify(archive)], { type: "application/json" }),
        );
        link.download =
          "applypilot-" + new Date().toISOString().slice(0, 10) + ".json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      }
      close();
    });
  }
  return (
    <div className="layout">
      <div className="mobileBar">
        <Brand />
        <button aria-expanded={menu} onClick={() => setMenu(!menu)}>
          <Menu size={18} />
          Menu
        </button>
      </div>
      <aside
        className={menu ? "sidebar expanded" : "sidebar"}
        onClick={(event) => {
          if ((event.target as Element).closest("button")) setMenu(false);
        }}
      >
        <Brand />
        <nav>
          <button
            className={view === "agent" ? "active" : ""}
            onClick={() => go("agent")}
          >
            <Compass size={18} />
            My Agent
          </button>
          <button className={jobs ? "active" : ""} onClick={() => go("jobs")}>
            <BriefcaseBusiness size={18} />
            Jobs
          </button>
          <button
            className={view === "needs you" ? "active" : ""}
            onClick={() => go("needs you")}
          >
            <Bell size={18} />
            Needs you
          </button>
          <button
            className={view === "prepare" ? "active" : ""}
            onClick={() => go("prepare")}
          >
            <GraduationCap size={18} />
            Prepare
          </button>
          <button
            className={view === "profile" ? "active" : ""}
            onClick={() => go("profile")}
          >
            <Contact size={18} />
            Profile
          </button>
          <button onClick={() => go("settings")}>
            <Settings size={18} />
            Settings
          </button>
          {view === "profile" && (
            <>
              <small>My details</small>
              <button onClick={() => go("setup")}>Profile setup</button>
              {["", ...kinds].map((item, i) => {
                const Icon = i ? icons[i - 1] : Layers;
                return (
                  <button
                    key={item}
                    className={!jobs && kind === item ? "active" : ""}
                    onClick={() => {
                      window.scrollTo(0, 0);
                      setView("profile");
                      setKind(item);
                      setQuery("");
                      setFilter("");
                    }}
                  >
                    <Icon size={18} />
                    {i ? labels[i - 1] : "All details"}
                    <span>
                      {all.filter(([, r]) => !item || item === r.kind).length}
                    </span>
                  </button>
                );
              })}
            </>
          )}
        </nav>
        <footer>
          <button onClick={() => pair()}>
            <Puzzle size={18} />
            Browser extension
          </button>
          <button
            onClick={() => {
              setError("");
              setRestoring(false);
              setPanel("Backup and restore");
            }}
          >
            <HardDrive size={18} />
            Backup and restore
          </button>
          <button
            onClick={() =>
              void run(async () => {
                await api("sessions/current", "DELETE");
                resetWorkspace();
              })
            }
          >
            <LogOut size={18} />
            Lock
          </button>
        </footer>
      </aside>
      <Agent
        reload={reload}
        sharing={contactPolicy(rows).enabled}
        key={"agent" + workspaceVersion}
        visible={view === "agent" || view === "needs you"}
        needs={view === "needs you"}
        go={go}
        api={api}
        rows={Object.values(rows)}
        notice={notice}
      />
      {view === "prepare" && (
        <Prepare
          key={workspaceVersion}
          query={prepQuery}
          api={api}
          go={go}
          rows={Object.values(rows)}
        />
      )}
      {visited && (
        <Jobs
          key={workspaceVersion}
          api={api}
          practice={(id) => go("prepare", id)}
          target={jobTarget}
          visible={jobs}
          creating={creating}
          onPair={pair}
          records={rows}
        />
      )}
      {view === "profile" && (
        <main>
          <header>
            <span>
              <strong>Profile</strong>
            </span>
            <span>
              <LockKeyhole size={15} />{" "}
              {session.emailLogin
                ? "Stored on your server"
                : "Stored on this computer"}
            </span>
          </header>
          <section>
            <div className="top">
              <div>
                <h1>{kind ? labels[kinds.indexOf(kind)] : "My profile"}</h1>
                {all.length > 0 && (
                  <p>
                    {
                      all.filter(
                        ([, r]) => r.status === "Verified" && !r.private,
                      ).length
                    }{" "}
                    of {all.length} details confirmed for reuse
                  </p>
                )}
              </div>
              {all.length > 0 && (
                <div className="actions">
                  <button
                    className="secondary"
                    onClick={() => setPanel("Import resume")}
                  >
                    <Upload size={18} />
                    Import resume
                  </button>
                  <button onClick={create}>
                    <Plus size={18} />
                    Add detail
                  </button>
                </div>
              )}
            </div>
            {!panel && alert}
            {notice && <p role="status">{notice}</p>}
            {!all.length && !kind ? (
              <div className="welcome">
                <div className="intro">
                  <FileUp size={34} />
                  <h2>Start with your resume</h2>
                  <p>
                    Upload a file or paste your resume. You’ll review each item
                    before it’s saved.
                  </p>
                  <div className="actions">
                    <button onClick={() => setPanel("Import resume")}>
                      <Upload size={17} />
                      Import resume
                    </button>
                    <button className="secondary" onClick={create}>
                      <Plus size={17} />
                      Add detail
                    </button>
                  </div>
                </div>
                <div className="next">
                  <ListChecks size={27} />
                  <h3>How it works</h3>
                  <p>
                    Verify a skill or project to make it available for matching.
                  </p>
                  <p>
                    Paste a job description to see which requirements you can
                    support.
                  </p>
                  <p>
                    Prepare answers, fill the form in Chrome and track your
                    follow-up.
                  </p>
                  <button className="plain" onClick={() => applications(true)}>
                    Start with a job <ArrowRight size={16} />
                  </button>
                </div>
              </div>
            ) : (
              <>
                {all.some(
                  ([, row]) => row.status === "Verified" && !row.private,
                ) &&
                  !visited && (
                    <div className="nextAction">
                      <span>Ready to compare a role with your profile?</span>
                      <button
                        className="plain"
                        onClick={() => applications(true)}
                      >
                        Add a job <ArrowRight size={16} />
                      </button>
                    </div>
                  )}
                <div className="library">
                  <div className="tools">
                    <label className="search">
                      <Search size={18} />
                      <input
                        aria-label="Search profile"
                        placeholder="Search profile or sources"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </label>
                    <select
                      aria-label="Verification status"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    >
                      <option value="">All statuses</option>
                      {["Pending", "Verified", "Withdrawn"].map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  {visible.length ? (
                    <>
                      {visible.map(([id, r]) => {
                        const Icon = icons[kinds.indexOf(r.kind)];
                        return (
                          <button
                            key={id}
                            className="row"
                            onClick={() => void run(() => open(id))}
                          >
                            <span className={"icon " + r.kind}>
                              <Icon />
                            </span>
                            <div>
                              <strong>
                                {r.title}{" "}
                                {r.private && (
                                  <LockKeyhole aria-label="Private" size={14} />
                                )}
                              </strong>
                              <small>
                                {r.kind} {r.context && " · " + r.context}
                              </small>
                            </div>
                            <Badge row={r} />
                            <small>
                              v{r.version} ·{" "}
                              {new Date(r.changed).toLocaleDateString()}
                            </small>
                            <ChevronRight size={17} />
                          </button>
                        );
                      })}
                    </>
                  ) : (
                    <div className="empty">
                      <div className="art">
                        <BookOpen size={44} />
                      </div>
                      <h2>
                        {all.length
                          ? "No matching details"
                          : "Start with one piece of work"}
                      </h2>
                      <p>
                        {all.length
                          ? "Try another category or search term."
                          : "Capture a skill, a project or a result. Add its source, then verify it when you’re ready."}
                      </p>
                      <button
                        className="secondary"
                        onClick={
                          all.length
                            ? () => {
                                setKind("");
                                setFilter("");
                                setQuery("");
                              }
                            : create
                        }
                      >
                        {all.length ? "Clear filters" : "Add your first detail"}
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </main>
      )}
      <dialog
        className={panel === "Import resume" ? "resume" : ""}
        ref={dialog}
        onCancel={(event) => {
          event.preventDefault();
          if (!busy) close();
        }}
      >
        <div className="top">
          <h2>{panel}</h2>
          <button
            aria-label="Close"
            disabled={busy}
            className="plain"
            onClick={close}
          >
            <X />
          </button>
        </div>
        {panel === "Profile setup" || panel === "Settings" ? (
          <Setup
            initialTab={setupTab}
            policy={contactPolicy(rows)}
            api={api}
            rows={Object.values(rows)}
            reload={reload}
            lock={setBusy}
            openImport={() => {
              setFromSetup(true);
              setPanel("Import resume");
            }}
          />
        ) : panel === "Browser extension" ? (
          <Pairings
            hosted={!!session.emailLogin}
            api={api}
            initial={pairedJob}
            contacts={all
              .filter(
                ([, row]) =>
                  row.kind === "Contact" &&
                  row.status === "Verified" &&
                  !row.private,
              )
              .map(([, row]) => row.context)
              .filter(Boolean)}
            onContacts={() => {
              close();
              setKind("Contact");
              setView("profile");
              setFilter("");
              setQuery("");
            }}
          />
        ) : panel === "Import resume" ? (
          <ImportResume
            policy={contactPolicy(rows)}
            existing={Object.values(rows)}
            kinds={kinds}
            csrf={csrf}
            lock={setBusy}
            commit={async (id, selected, contact_use) => {
              const result = await api("imports/commit", "POST", {
                request_id: id,
                selected,
                contact_use,
              });
              await reload();
              setQuery("");
              setFilter("");
              setKind("");
              close();
              if (fromSetup) {
                setSetupTab("Details");
                setPanel("Profile setup");
              }
              setNotice(
                "Imported " +
                  result.added +
                  " · Duplicates skipped " +
                  (selected.length - result.added),
              );
            }}
          />
        ) : panel === "Backup and restore" ? (
          <form onSubmit={backup}>
            <p>
              Exports include private notes and all versions in unencrypted
              JSON. Saved resume files, settings and keys are excluded. Store
              the file securely. Restore only a trusted backup into an empty
              bank.
            </p>
            {session.emailLogin ? (
              <p>
                For your privacy, manage backups within five minutes of signing
                in. Lock and sign in again if needed.
              </p>
            ) : (
              <label>
                Password
                <input type="password" required name="password" />
              </label>
            )}
            <label>
              Backup to restore (optional)
              <input
                name="file"
                type="file"
                accept=".json"
                disabled={all.length > 0}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file && !file.size) e.target.value = "";
                  setRestoring(Boolean(file?.size));
                }}
              />
            </label>
            <button disabled={busy}>
              {restoring ? "Restore backup" : "Export backup"}
            </button>
          </form>
        ) : panel === "Profile detail" && current ? (
          <article>
            <h2>{current.title}</h2>
            <Badge row={current} /> {current.private && "Private"}
            <p>
              {[
                current.kind,
                current.context,
                current.city,
                current.start,
                current.end,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <div className="actions">
              <button
                disabled={busy}
                onClick={() =>
                  void run(() =>
                    change(
                      current.status === "Verified" ? "withdraw" : "confirm",
                    ),
                  )
                }
              >
                <ShieldCheck size={17} />
                {current.status === "Verified"
                  ? "Withdraw verification"
                  : "Confirm detail"}
              </button>
              <button disabled={busy} className="secondary" onClick={edit}>
                <Pencil size={16} />
                Edit
              </button>
              <button
                disabled={busy}
                className="plain danger"
                aria-label="Delete detail"
                onClick={() => {
                  if (
                    confirm(
                      "Delete all bank versions? Copies in application history remain until you delete those applications.",
                    )
                  )
                    void run(() => change(""));
                }}
              >
                <Trash2 size={18} />
              </button>
            </div>
            <p>
              Verification confirms you have checked this detail. Private
              details stay excluded from reuse.
            </p>
            <h3>Version history</h3>
            {history.map((r, i) => (
              <details open={i === 0} key={r.version}>
                <summary>
                  v{r.version} · {r.status} ·{" "}
                  {new Date(r.changed).toLocaleString()}
                </summary>
                <h4>{r.title}</h4>
                <p>
                  {[
                    r.kind,
                    r.context,
                    r.city,
                    r.start,
                    r.end,
                    r.private ? "Private" : "Shareable",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                <div>{r.details}</div>
                {r.outcome && <p>Outcome · {r.outcome}</p>}
                <p>
                  <FileText size={15} /> Source · {r.source}
                </p>
                {r.excerpt && (
                  <blockquote className="quote">{r.excerpt}</blockquote>
                )}
              </details>
            ))}
          </article>
        ) : (
          panel.endsWith("detail") && (
            <form onSubmit={submit}>
              <label>
                Category
                <select
                  value={draft.kind}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      kind: e.target.value,
                      private:
                        e.target.value === "Contact"
                          ? !contactPolicy(rows).enabled
                          : draft.private,
                    })
                  }
                >
                  {kinds.map((k, i) => (
                    <option key={k} value={k}>
                      {labels[i]}
                    </option>
                  ))}
                </select>
              </label>
              {field(
                "title",
                [
                  "Skill name",
                  "Job title",
                  "Project name",
                  "Achievement",
                  "Story title",
                  "Qualification",
                  "Contact value",
                ][index],
                true,
              )}
              {draft.kind === "Contact" ? (
                <>
                  <label>
                    Contact type
                    <input
                      value={draft.context}
                      list="contact-types"
                      maxLength={160}
                      onChange={(e) =>
                        setDraft({ ...draft, context: e.target.value })
                      }
                    />
                  </label>
                  <datalist id="contact-types">
                    {[
                      "First name",
                      "Last name",
                      "Full name",
                      "Email",
                      "Phone",
                      "Country",
                      "City",
                      "Current location",
                      "State",
                      "Postal code",
                      "LinkedIn",
                      "GitHub",
                      "Portfolio",
                      "Website",
                      "Work mode",
                    ].map((type) => (
                      <option key={type} value={type} />
                    ))}
                  </datalist>
                  <small>
                    The extension uses the contact value above. Verify each name
                    part separately for split name fields. Private details are
                    excluded.
                  </small>
                </>
              ) : (
                field(
                  "context",
                  index === 1 ? "Employer" : "Company or context",
                  index === 1,
                  false,
                  160,
                )
              )}
              <div className="dates">
                {field("start", "Start (YYYY or YYYY-MM)")}
                {field("end", "End (date or Present)")}
              </div>
              {field(
                "details",
                [
                  "How you used it",
                  "Your responsibilities",
                  "Your contribution",
                  "What you accomplished",
                  "Situation and your actions",
                  "Education details",
                  "Contact details",
                ][index],
                true,
                true,
                5000,
              )}
              {index === 1 && field("city", "Job city", false, false, 120)}
              {field("outcome", "Outcome or impact", false, false, 1000)}
              {field(
                "source",
                "Source or personal recollection",
                true,
                false,
                500,
              )}
              {draft.kind !== "Contact" ? (
                <label className="check">
                  <input
                    type="checkbox"
                    checked={draft.private}
                    onChange={(e) =>
                      setDraft({ ...draft, private: e.target.checked })
                    }
                  />
                  Private · exclude from reuse
                </label>
              ) : (
                <small>Manage contact sharing in Profile setup.</small>
              )}
              <small>Saving creates a pending version for your review.</small>
              <button disabled={busy}>Save detail</button>
            </form>
          )
        )}
        {alert}
      </dialog>
    </div>
  );
}
const root = createRoot(document.getElementById("root")!);
function resetWorkspace() {
  csrf = "";
  root.render(<App key={crypto.randomUUID()} />);
}
resetWorkspace();
