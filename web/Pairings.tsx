import { useState, useEffect } from "react";
type Grant = { id: string; origin?: string; label: string; stage: string };
export function Pairings({
  api,
  hosted,
  initial,
  contacts,
  onContacts,
}: {
  hosted: boolean;
  initial: string;
  contacts: string[];
  onContacts: () => void;
  api: (path: string, method?: string, body?: unknown) => Promise<any>;
}) {
  const [jobs, setJobs] = useState<
    Record<string, { company: string; role: string }>
  >({});
  const [files, setFiles] = useState<
    { id: string; name: string; size: number }[]
  >([]);
  const [scope, setScope] = useState(initial || "queue");
  const [grants, setGrants] = useState<Grant[]>([]);
  const [code, setCode] = useState({ id: "", code: "" });
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  async function refresh() {
    setGrants(await api("pairings"));
  }
  async function act(action: () => Promise<void>) {
    try {
      setError("");
      await action();
      await refresh();
    } catch (e) {
      setError(String(e));
    }
  }
  useEffect(() => {
    void act(async () => {
      setJobs(await api("applications"));
      setFiles(
        (await api("resumes")).filter(
          (r: { size: number }) => r.size > 0 && r.size <= 10485760,
        ),
      );
    }).finally(() => setLoading(false));
    const interval = setInterval(
      () => void refresh().catch((e) => setError(String(e))),
      2500,
    );
    return () => clearInterval(interval);
  }, []);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const application = new FormData(e.currentTarget).get("job");
        const resume = new FormData(e.currentTarget).get("resume") || null;
        setCopied(false);
        void act(async () =>
          setCode(
            await api(
              "pairing-codes",
              "POST",
              application === "profile"
                ? { queue: true, profile: true, resume }
                : application === "queue"
                  ? { queue: true, resume }
                  : { application },
            ),
          ),
        );
      }}
    >
      <details open={!grants.length}>
        <summary>Install in Chrome</summary>
        {hosted && (
          <p>
            <a href="/api/v1/browser.zip" download>
              Download Chrome extension for this site
            </a>
            . Extract the ZIP first. This build shares approved information with{" "}
            {location.origin}. Use your own Chrome profile.
          </p>
        )}
        <ol>
          <li>
            Open <code>chrome://extensions</code> in Chrome and enable Developer
            mode.
          </li>
          <li>
            Click Load unpacked and choose{" "}
            {hosted
              ? "the extracted folder containing manifest.json"
              : "the extension folder inside ApplyPilot"}
            .
          </li>
          <li>
            Pin ApplyPilot, then open it on the employer’s application page.
          </li>
        </ol>
      </details>
      <div className="quote">
        <strong>Contact details</strong>
        <p>
          {contacts.length
            ? contacts.join(" · ")
            : "Choose Yes for contact sharing in Profile setup to use your confirmed details."}
        </p>
        <button type="button" className="plain" onClick={onContacts}>
          Review contacts
        </button>
      </div>
      {!loading && (
        <>
          <p>
            Enter the code in the extension’s side panel. Match its ID to the
            request below before approving.
          </p>
          <label>
            Application
            <select
              name="job"
              required
              key={Object.keys(jobs).length}
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="">Choose a saved job</option>
              {Object.entries(jobs).map(([id, j]) => (
                <option key={id} value={id}>
                  {j.company} · {j.role}
                </option>
              ))}
              <option value="queue">Application queue · all jobs</option>
              <option value="profile">Queue + candidate profile</option>
            </select>
          </label>
          <p>
            My Agent needs queue access to search and open forms in Chrome. It
            lets the extension read your job list and matches, add jobs, switch
            jobs and record confirmations. Choose one job for limited access
            without chat control.
          </p>
          <p>
            Profile access also shares verified non-private contacts,
            preferences, education, roles, skills and reusable question titles.
            Chrome can edit shared contacts and preferences and add verified
            skills, roles and education.
          </p>
          {files.length > 0 && ["queue", "profile"].includes(scope) && (
            <label>
              Resume access for this pairing
              <select name="resume" defaultValue="">
                <option value="">No stored file access</option>
                {files.map((f) => (
                  <option value={f.id} key={f.id}>
                    {f.name} · {Math.ceil(f.size / 1024)} KB
                  </option>
                ))}
              </select>
              <small>
                Choosing a file lets the paired extension read the entire
                original, including private contact details. It will be selected
                for approved batches until you disconnect.
              </small>
            </label>
          )}
          <button>Create pairing code</button>
          <small>
            Paste the code into Chrome, then approve the matching extension
            here. If it expires, create a fresh code.
          </small>
        </>
      )}
      {grants.some((g) => g.id === code.id && g.stage === "code") && (
        <div className="quote">
          Valid for two minutes{" "}
          <strong style={{ userSelect: "all" }} data-testid="pair-code">
            {code.code}
          </strong>
          <button
            type="button"
            className="plain"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(code.code);
                setCopied(true);
              } catch {
                setError("Select and copy the code above.");
              }
            }}
          >
            {copied ? "Copied" : "Copy code"}
          </button>
        </div>
      )}
      <small>
        Pairing allows suggestions from verified, nonprivate records and
        reusable answers. It can save approved answers for this job. Locking
        this workspace disconnects its grants.
      </small>
      {grants.map((g) => (
        <article key={g.id}>
          <strong>{g.label}</strong>
          <p>
            {g.stage} · {g.origin}
          </p>
          <div className="actions">
            {g.stage === "pending" && (
              <button
                type="button"
                onClick={() =>
                  void act(async () =>
                    api("pairings/" + g.id + "/approve", "POST"),
                  )
                }
              >
                Approve extension
              </button>
            )}
            <button
              type="button"
              className="secondary"
              onClick={() =>
                void act(async () => api("pairings/" + g.id, "DELETE"))
              }
            >
              Revoke
            </button>
          </div>
        </article>
      ))}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
