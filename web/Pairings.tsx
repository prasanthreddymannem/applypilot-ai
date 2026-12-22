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
    void act(async () => setJobs(await api("applications"))).finally(() =>
      setLoading(false),
    );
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
        setCopied(false);
        void act(async () =>
          setCode(
            await api(
              "pairing-codes",
              "POST",
              application === "profile"
                ? { queue: true, profile: true }
                : application === "queue"
                  ? { queue: true }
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
              defaultValue={initial || "queue"}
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
          <button>Create pairing code</button>
        </>
      )}
      {grants.some((g) => g.id === code.id && g.stage === "code") && (
        <div className="quote">
          Valid for two minutes{" "}
          <strong data-testid="pair-code">{code.code}</strong>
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
