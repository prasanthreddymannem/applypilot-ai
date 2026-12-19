import { useState, useEffect } from "react";
type Grant = { id: string; origin?: string; label: string; stage: string };
export function Pairings({
  api,
}: {
  api: (path: string, method?: string, body?: unknown) => Promise<any>;
}) {
  const [jobs, setJobs] = useState<
    Record<string, { company: string; role: string }>
  >({});
  const [grants, setGrants] = useState<Grant[]>([]);
  const [code, setCode] = useState({ id: "", code: "" });
  const [error, setError] = useState("");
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
    void act(async () => setJobs(await api("applications")));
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
        void act(async () =>
          setCode(await api("pairing-codes", "POST", { application })),
        );
      }}
    >
      <p>
        Load the extension folder in Chrome. Choose one saved job, then enter
        the code in its side panel. Verify the extension ID before granting
        access.
      </p>
      <label>
        Application
        <select name="job" required>
          <option value="">Choose a saved job</option>
          {Object.entries(jobs).map(([id, j]) => (
            <option key={id} value={id}>
              {j.company} · {j.role}
            </option>
          ))}
        </select>
      </label>
      <button>Create pairing code</button>
      {grants.some((g) => g.id === code.id && g.stage === "code") && (
        <div className="quote">
          Valid for two minutes{" "}
          <strong data-testid="pair-code">{code.code}</strong>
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
