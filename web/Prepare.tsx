import { useEffect, useState } from "react";
import type { Job, Fit } from "./Jobs";
import "./prepare.css";

type Profile = {
  title: string;
  kind: string;
  status: string;
  private: boolean;
  details: string;
};
type Props = {
  api: (path: string, method?: string, body?: unknown) => Promise<any>;
  go: (place: string, id?: string) => void;
  query: string;
  rows: Profile[];
};
type Choice = [string, Job];
function stage(job: Job) {
  return job.events.at(-1)?.stage || "Saved";
}
function priority(job: Job) {
  return (
    ["Interviewing", "Applied", "Preparing", "Saved"].indexOf(stage(job)) + 1 ||
    9
  );
}
function select(list: Choice[], query: string) {
  const exact = list.find(([id]) => id === query);
  if (exact) return exact[0];
  const matches = list.filter(([, j]) =>
    [j.company, j.role].some((s) => s && query.includes(s.toLowerCase())),
  );
  return matches.length === 1
    ? matches[0][0]
    : list.length === 1
      ? list[0][0]
      : "";
}

export function Prepare({ api, go, query, rows }: Props) {
  const [jobs, setJobs] = useState<Choice[]>();
  const [id, setId] = useState("");
  const [failure, setFailure] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setFailure("");
    api("applications")
      .then((data) => {
        if (!current) return;
        const list = Object.entries(data as Record<string, Job>).sort(
          (a, b) => priority(a[1]) - priority(b[1]),
        );
        setJobs(list);
        setId(select(list, query));
      })
      .catch(() => {
        if (current) setFailure("Could not load your jobs.");
      });
    return () => {
      current = false;
    };
  }, [retry, query]);
  const job = jobs?.find(([key]) => key === id)?.[1];
  return (
    <main>
      <header>
        <strong>Prepare</strong>
        <button className="plain" onClick={() => go("agent")}>
          Back to chat
        </button>
      </header>
      <section className="practice">
        <h1>Interview practice</h1>
        {failure ? (
          <p role="alert">
            {failure} <button onClick={() => setRetry(retry + 1)}>Retry</button>
          </p>
        ) : !jobs ? (
          <p>Loading saved jobs…</p>
        ) : !jobs.length ? (
          <>
            <p>Save a job description to build your first practice session.</p>
            <button onClick={() => go("jobs")}>Open Jobs</button>
          </>
        ) : (
          <>
            <label>
              Choose a role
              <select value={id} onChange={(e) => setId(e.target.value)}>
                <option value="">Choose a saved job</option>
                {jobs.map(([key, j]) => (
                  <option key={key} value={key}>
                    {j.role} · {j.company} · {stage(j)} {j.requisition}
                  </option>
                ))}
              </select>
            </label>
            {job && <Session key={id} {...{ id, job, api, rows, go }} />}
          </>
        )}
      </section>
    </main>
  );
}

function Session({
  id,
  job,
  api,
  rows,
  go,
}: Omit<Props, "query"> & { id: string; job: Job }) {
  const [matches, setMatches] = useState<Fit[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setFailed(false);
    api("applications/" + id + "/matches")
      .then((data) => {
        if (data.matches.length !== job.requirements.length) throw Error();
        if (current) setMatches(data.matches);
      })
      .catch(() => {
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [retry]);
  if (failed)
    return (
      <p role="alert">
        Could not compare this job with your profile.{" "}
        <button onClick={() => setRetry(retry + 1)}>Retry</button>
      </p>
    );
  if (!matches)
    return <p role="status">Comparing this role with your verified profile…</p>;
  const skills = job.requirements
    .map((req, i) => ({ ...req, ...matches[i] }))
    .filter((r) => r.category === "Skill")
    .sort(
      (a, b) =>
        Number(b.priority === "Required") - Number(a.priority === "Required") ||
        Number(a.status === "Matched") - Number(b.status === "Matched"),
    );
  const projects = rows.filter(
    (r) => r.kind === "Project" && r.status === "Verified" && !r.private,
  );
  const related = skills.flatMap((s) => s.evidence.map((e) => e.title));
  const project =
    projects.find((p) => related.includes(p.title)) || projects[0];
  const prompts = skills.slice(0, 3).map((s) => ({
    title: s.text,
    ask:
      s.status === "Matched"
        ? "How would you use this skill in the role? Describe one trade-off and a failure mode."
        : "How would you approach this requirement? Separate direct experience from what you would need to learn.",
    tip: "Explain the core idea, compare two approaches and describe how you would test your choice.",
  }));
  if (project)
    prompts.push({
      title: project.title,
      ask: "Which decision on this project was yours? What would you change for this role?",
      tip: "Distinguish your contribution from the team's result. Use only outcomes you can support.",
    });
  prompts.push({
    title: job.role,
    ask: "Tell me about a time you had to clarify an ambiguous request. How did you handle it?",
    tip: "Describe the situation, your responsibility, what you did and the result.",
  });
  return (
    <>
      <article>
        <h2>What to revise</h2>
        <p>
          Start with required skills. A missing match means your verified
          profile has no supporting detail yet.
        </p>
        {skills.length === 0 ? (
          <p>
            No structured skills found. Review the posting and add requirements
            in Jobs.
          </p>
        ) : (
          skills.map((s, i) => (
            <details key={i}>
              <summary>
                {s.text} · {s.priority} · {s.status}
              </summary>
              <p>{s.why}</p>
              {s.evidence.map((e) => (
                <p key={e.id}>{e.title}</p>
              ))}
            </details>
          ))
        )}
        <button className="plain" onClick={() => go("jobs", id)}>
          Review job and matches
        </button>
      </article>
      <article>
        <h2>Your study plan</h2>
        <ol>
          <li>
            5 min · Read the posting. Identify the problem{" "}
            {job.company || "the employer"} needs solved and write down one
            question for the team.
          </li>
          {skills.length > 0 && (
            <li>
              15 min · Practice {skills[0].text}. Build a small example and test
              a boundary case. Explain where the approach breaks down.
            </li>
          )}
          <li>
            10 min · Rehearse{" "}
            {project
              ? "your part in " + project.title
              : "a specific example from your experience"}
            . Keep team results separate.
          </li>
        </ol>
        <details>
          <summary>Read the original posting</summary>
          <p style={{ whiteSpace: "pre-wrap" }}>{job.posting}</p>
        </details>
        {project && (
          <details>
            <summary>Review {project.title}</summary>
            <p>{project.details}</p>
          </details>
        )}
      </article>
      <Practice
        prompts={prompts}
        api={api}
        id={id}
        key={JSON.stringify(prompts)}
      />
    </>
  );
}

function Practice({
  prompts,
  api,
  id,
}: {
  api: Props["api"];
  id: string;
  prompts: { title: string; ask: string; tip: string }[];
}) {
  const [scores, setScores] = useState<string[]>([]);
  const [fingerprint, setFingerprint] = useState("");
  const [warning, setWarning] = useState("");
  const [writing, setWriting] = useState(false);
  const index = scores.length;
  const again = prompts
    .filter((_, i) => scores[i] === "repeat")
    .map((p) => p.title);
  const path = "applications/" + id + "/practice";
  useEffect(() => {
    let live = true;
    Promise.all([
      api(path),
      crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(prompts)),
      ),
    ])
      .then(([saved, bytes]) => {
        if (!live) return;
        const hash = Array.from(new Uint8Array(bytes), (n) =>
          n.toString(16).padStart(2, "0"),
        ).join("");
        setFingerprint(hash);
        if (
          saved.fingerprint === hash &&
          saved.results.length <= prompts.length
        )
          setScores(saved.results);
      })
      .catch(() => {
        if (live)
          setWarning("Could not load progress. Reopen this session to retry.");
      });
    return () => {
      live = false;
    };
  }, []);
  const [answer, setAnswer] = useState("");
  const [review, setReview] = useState(false);
  async function move(result: string) {
    const results = result ? [...scores, result] : [];
    setWriting(true);
    try {
      await api(path, "PUT", { fingerprint, results });
    } catch {
      setWarning("Progress could not be saved. Try again.");
      return;
    } finally {
      setWriting(false);
    }
    setWarning("");
    setScores(results);
    setReview(false);
    setAnswer("");
  }
  const prompt = prompts[index];
  const wordCount = answer.trim().split(/\s+/).filter(Boolean).length;
  const feedback = [
    wordCount < 25
      ? "Give a concrete example with enough context for the interviewer."
      : wordCount > 240
        ? "Try a shorter first answer and leave details for follow-up questions."
        : "",
    /\b(we|our team)\b/i.test(answer) && !/\bI\b/.test(answer)
      ? "You mentioned a team. Explain your own contribution separately."
      : "",
    !/\b(because|trade.off|instead|chose|compared|alternative|so that)\b/i.test(
      answer,
    )
      ? "Explain why you chose this approach over another option."
      : "",
    !/\b(test\w*|measur\w*|check\w*|result\w*|verif\w*|impact|outcome)\b/i.test(
      answer,
    )
      ? "Describe how you checked the result. Use numbers only if you can support them."
      : "",
  ].filter(Boolean);
  return (
    <article aria-live="polite">
      <h2>Mock interview</h2>
      <progress
        max={prompts.length}
        value={index}
        aria-label="Questions completed"
      />
      <p>
        {index} of {prompts.length} practiced · Ratings saved per job. Your
        answer stays on this page.
      </p>
      {warning && <p role="alert">{warning}</p>}
      {fingerprint &&
        (prompt ? (
          <>
            <strong>{prompt.title}</strong>
            <p>{prompt.ask}</p>
            <textarea
              aria-label="Practice answer"
              rows={5}
              placeholder="Try your answer here. Drafts clear when you move on or leave."
              value={answer}
              onChange={(e) => {
                setAnswer(e.target.value);
                setReview(false);
              }}
            />
            {review ? (
              <>
                <p>
                  <strong>Self-check</strong> · {prompt.tip}
                </p>
                <small>
                  {wordCount} words · Local wording checks only. Check accuracy
                  yourself.
                </small>
                <ul>
                  {feedback.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <div className="actions">
                  <button
                    disabled={writing || !answer.trim()}
                    onClick={() => move("ready")}
                  >
                    Ready
                  </button>
                  <button
                    className="secondary"
                    disabled={writing}
                    onClick={() => move("repeat")}
                  >
                    Needs work
                  </button>
                </div>
              </>
            ) : (
              <button disabled={!answer.trim()} onClick={() => setReview(true)}>
                Show self-check
              </button>
            )}
          </>
        ) : (
          <>
            <p>
              {again.length
                ? "Revisit these topics next time · " + again.join(", ")
                : "You marked every answer ready."}
            </p>
            <button disabled={writing} onClick={() => move("")}>
              Practice again
            </button>
          </>
        ))}
    </article>
  );
}
