import { useEffect, useState, useRef } from "react";
import {
  ArrowUp,
  Compass,
  Pause,
  Play,
  Square,
  Paperclip,
  CheckCircle2,
  ChevronRight,
  Radio,
} from "lucide-react";
import "./agent.css";
import { useDiscovery } from "./Discovery";

type Panel = {
  phase: string;
  revision: string;
  label: string;
  message: string;
  busy: boolean;
  paused: boolean;
  count: number;
  boards: number;
  candidates: number;
  reviews: { id: string; label: string; step: string }[];
  goal: string;
  events: string[];
};
type PendingQuestion = { label: string; limit: number };
type Job = {
  id: string;
  label: string;
  state: string;
  latest?: string;
  follow?: string | null;
  review?: string;
  questions?: PendingQuestion[];
};
type Status = {
  panel: Panel | null;
  jobs: Job[];
  feedback: string;
  pending: boolean;
};
type Row = { kind: string; title: string; context: string; status: string };
type Props = {
  api: (
    path: string,
    method?: string,
    body?: unknown,
    headers?: Record<string, string>,
  ) => Promise<any>;
  reload: () => Promise<void>;
  sharing: boolean;
  rows: Row[];
  visible: boolean;
  needs: boolean;
  go: (place: string, id?: string) => void;
  notice: string;
};
const steps: Record<string, string> = {
  idle: "Ready",
  location: "Waiting for a location",
  search: "Searching boards",
  posting: "Review a match",
  queue: "Saved to Jobs",
  browser: "Application form",
  receipt: "Verify submission",
  done: "Search complete",
  blocked: "Check the job",
};
function AnswerHere({
  job,
  question,
  api,
}: {
  job: Job;
  question: PendingQuestion;
  api: Props["api"];
}) {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState(false);
  const [key] = useState(() => crypto.randomUUID());
  const [sources, setSources] = useState<Record<string, number>>({});
  type Prior = {
    id: string;
    question: string;
    company: string;
    text: string;
    sources: Record<string, number>;
  };
  const [prior, setPrior] = useState<Prior[]>([]);
  const [parent, setParent] = useState<string | null>(null);
  const [support, setSupport] = useState<
    { id: string; title: string; version: number }[]
  >([]);
  const [reuse, setReuse] = useState(false);
  const path = "applications/" + job.id + "/questions/";
  async function perform(save: boolean) {
    setBusy(true);
    try {
      const body = { question: question.label, limit: question.limit };
      if (save) {
        if (/password|api.?key|AIza|one.time code/i.test(text))
          throw Error("Keep credentials out of answers.");
        await api(
          path + key,
          "PUT",
          {
            ...body,
            text,
            sources,
            approved: true,
            reusable: reuse,
            parent,
            origin: parent
              ? "Previous answer"
              : Object.keys(sources).length
                ? "Assembled from evidence"
                : "Written by you",
          },
          { "If-Match": "0" },
        );
        setStatus("Approved. Rescan the open form to preview your answer.");
      } else {
        const matches = await api(path + "review", "POST", body);
        setPrior(matches.previous);
        setSupport(matches.evidence);
        setParent(null);
        setSources({});
        if (matches.previous.length || matches.clarification) {
          setStatus(
            matches.clarification ||
              "Choose an earlier answer to check and adapt, or write your own.",
          );
          return;
        }
        const draft = await api(path + "compose", "POST", body);
        setSources(draft.sources);
        setText(draft.text);
        setStatus(
          "Check these verified examples · " +
            draft.evidence
              .map((item: { title: string }) => item.title)
              .join(", "),
        );
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <label>
        Required question from the employer
        <strong>{question.label}</strong>
        <textarea
          value={text}
          disabled={busy}
          maxLength={question.limit}
          onChange={(e) => {
            setText(e.target.value);
            setReview(false);
            setReuse(false);
          }}
        />
      </label>
      {status && <small role="status">{status}</small>}
      {prior.map((p) => (
        <details key={p.id}>
          <summary>
            {p.company} · {p.question}
          </summary>
          <p>{p.text}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setText(p.text);
              setSources(p.sources);
              setParent(p.id);
              setReuse(false);
              setReview(false);
              setStatus("Check employer names and relevance before approving.");
            }}
          >
            Use as a starting point
          </button>
        </details>
      ))}
      {support.length > 0 && (
        <details>
          <summary>Supporting profile details</summary>
          {support.map((item) => (
            <label key={item.id}>
              <input
                type="checkbox"
                disabled={!!parent || busy}
                checked={!!sources[item.id]}
                onChange={(e) => {
                  const selected = { ...sources };
                  if (e.target.checked) selected[item.id] = item.version;
                  else delete selected[item.id];
                  setSources(selected);
                  setReview(false);
                  setReuse(false);
                }}
              />
              {item.title} · v{item.version}
            </label>
          ))}
        </details>
      )}
      {text.length > question.limit && (
        <p>Shorten this answer by {text.length - question.limit} characters.</p>
      )}
      {!text && (
        <button
          className="secondary"
          disabled={busy}
          onClick={() => perform(false)}
        >
          Find approved answers and verified examples
        </button>
      )}
      {text.trim() && (
        <>
          {Object.keys(sources).length > 0 && (
            <label>
              <input
                type="checkbox"
                checked={reuse}
                onChange={(e) => setReuse(e.target.checked)}
              />{" "}
              Suggest on similar questions
            </label>
          )}
          <button
            disabled={busy || text.length > question.limit}
            onClick={() => (review ? perform(true) : setReview(true))}
          >
            {review
              ? "I checked the facts. Approve for this job"
              : "Review answer"}
          </button>
        </>
      )}
    </div>
  );
}

export function Agent({
  api,
  rows,
  visible,
  needs,
  go,
  notice,
  reload,
  sharing,
}: Props) {
  const [fact, setFact] = useState<{ field: string; answer: string } | null>(
    null,
  );
  const [reminder, setReminder] = useState<{
    id: string;
    date: string;
    purpose: string;
  } | null>(null);
  async function saveReminder() {
    if (!reminder || !reminder.id || sending) return;
    setSending(true);
    try {
      const current = (await api("applications"))[reminder.id];
      if (!current) throw Error("This job is no longer available.");
      const latest = current.events[current.events.length - 1];
      if (
        latest.follow &&
        latest.follow !== reminder.date &&
        !confirm("Replace the existing reminder for " + latest.follow + "?")
      )
        return;
      if (latest.follow !== reminder.date) {
        await api(
          "applications/" + reminder.id + "/events",
          "POST",
          {
            stage: latest.stage,
            follow: reminder.date,
            note: reminder.purpose + " reminder set in My Agent",
          },
          { "If-Match": String(current.events.length) },
        );
      }
      say(
        "Reminder saved for " +
          current.company +
          " on " +
          reminder.date +
          ". It will appear in Needs you on that date.",
      );
      setReminder(null);
    } catch (e) {
      say(e instanceof Error ? e.message : "Could not save your reminder.");
    } finally {
      setSending(false);
    }
  }
  const [requested, setRequested] = useState("");
  const [undo, setUndo] = useState("");
  async function confirmFact(remove = false) {
    if (sending) return;
    setSending(true);
    try {
      if (remove && undo) {
        await api("evidence/" + undo, "DELETE", undefined, { "If-Match": "2" });
        setUndo("");
        say("Removed the last detail I saved.");
      } else if (fact && !remove) {
        const result = await api("interview", "POST", {
          ...fact,
          share: sharing,
          confirmed: true,
        });
        setUndo(result.id);
        setFact(null);
        say("Saved your " + fact.field + " in Profile.");
      }
      await reload();
    } catch (e) {
      say(
        e instanceof Error ? e.message : "Check your profile before retrying.",
      );
    } finally {
      setSending(false);
    }
  }
  const [state, setState] = useState<Status>();
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<{ mine: boolean; text: string }[]>(
    [],
  );
  const chat = useRef<HTMLDivElement>(null);
  const seen = useRef("");
  const [gemini, setGemini] = useState(false);
  const [memoryError, setMemoryError] = useState("");
  const writes = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    writes.current = api("conversation")
      .then((lines) => {
        if (active) setMessages((old) => [...lines, ...old].slice(-40));
      })
      .catch(() => {
        if (active) setMemoryError("Chat history unavailable.");
      });
    return () => {
      active = false;
    };
  }, []);
  function persist(method: string, body?: unknown) {
    writes.current = writes.current
      .then(() => api("conversation", method, body))
      .catch(() => setMemoryError("Chat history could not be updated."));
  }
  function say(text: string, mine = false) {
    persist("POST", { mine, text: text.slice(0, 1000) });
    setMessages((old) => [...old.slice(-39), { mine, text }]);
  }
  useEffect(() => {
    if (!visible) return;
    let closed = false,
      timer: number;
    async function refresh() {
      try {
        const result: Status = await api("agent");
        if (closed) return;
        setState(result);
        setError("");
        const report = result.panel;
        if (report?.message && report.message !== seen.current) {
          seen.current = report.message;
          say(
            report.message
              .replace(
                "Check the posting below and choose Queue and analyze, or type next.",
                "Choose Save job or Next match.",
              )
              .replaceAll("workspace", "profile"),
          );
        }
      } catch {
        if (!closed) {
          setError("Connection lost. Keep ApplyPilot running. Reconnecting…");
          setState(undefined);
        }
      }
      if (!closed) timer = window.setTimeout(refresh, 1800);
    }
    void refresh();
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [visible]);
  const p = state?.panel;
  const jobs = state?.jobs || [];
  const waiting = jobs.filter(
    (j) =>
      j.review ||
      !!j.questions?.length ||
      [
        "Paused",
        "Awaiting receipt",
        "Needs assistance",
        "Ready for approval",
        "Submission failed",
        "Submission outcome unknown",
      ].includes(j.state) ||
      (!!j.follow && new Date(j.follow + "T00:00:00") <= new Date()),
  );
  const active = jobs.filter((j) => j.state === "Preparing");
  const blocked =
    !!p &&
    !p.reviews?.length &&
    !p.paused &&
    !p.busy &&
    ["location", "blocked", "browser"].includes(p.phase);
  const saved = jobs.filter((j) => j.state === "Saved");
  const applied = jobs.filter((j) => j.state === "Applied");
  const countText = state ? String(waiting.length + (blocked ? 1 : 0)) : "—";
  const ready = !!p && !p.busy && !state?.pending && !sending;
  const discovery = useDiscovery(
    api,
    visible,
    go,
    ready ? (ids) => act("savedbatch", ids.join(",")) : undefined,
  );
  useEffect(() => {
    if (chat.current) chat.current.scrollTop = chat.current.scrollHeight;
  }, [
    messages,
    notice,
    needs,
    !!reminder,
    !!discovery.draft,
    discovery.task.revision,
  ]);
  async function act(action: string, text = "") {
    if (!p) {
      say(
        "Connect the Chrome side panel with queue access, then send your goal again.",
      );
      return;
    }
    if (sending) return;
    setSending(true);
    try {
      await api("agent", "POST", { revision: p.revision, action, text });
      setState((s) => (s ? { ...s, pending: true } : s));
      if (text && action !== "inspect") setDraft("");
    } catch (e) {
      say(e instanceof Error ? e.message : "Check your Chrome connection.");
    } finally {
      setSending(false);
    }
  }
  async function submit() {
    const value = draft.trim();
    if (!value || sending) return;
    if (
      /^https:\/\/(?:jobs\.ashbyhq\.com|job-boards\.greenhouse\.io|boards\.greenhouse\.io|jobs\.lever\.co)\//i.test(
        value,
      ) &&
      (!p || /ashbyhq\.com/i.test(value))
    ) {
      setDraft("");
      say("Read a public posting", true);
      return discovery.request(value);
    }
    if (requested) {
      if (/AIza|api key|password|one.time code/i.test(value)) {
        setDraft("");
        say("Keep passwords and codes out of chat.");
        return;
      }
      setFact({ field: requested, answer: value });
      setRequested("");
      setDraft("");
      return;
    }
    if (
      /^https:\/\/(?:job-boards\.greenhouse\.io|boards\.greenhouse\.io|jobs\.lever\.co)\//i.test(
        value,
      )
    ) {
      try {
        const url = new URL(value);
        if (!p) return say("Connect the Chrome panel to read a posting.");
        say("Read this posting", true);
        return act("posting", url.origin + url.pathname);
      } catch {
        return say("Please check the job link.");
      }
    }
    if (/^https:\/\//i.test(value)) {
      setDraft("");
      try {
        const url = new URL(value);
        if (
          url.protocol !== "https:" ||
          url.username ||
          url.password ||
          url.port ||
          url.pathname === "/" ||
          url.pathname.length > 1200
        )
          return say("Use a public link to one specific job.");
        let publicPath = url.origin + url.pathname;
        if (/(^|\.)linkedin\.com$/i.test(url.hostname)) {
          const key =
            url.pathname.match(/\/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/)?.[1] ||
            url.searchParams.get("currentJobId");
          if (!key || !/^\d+$/.test(key))
            return say("Open the specific LinkedIn job and copy its job link.");
          publicPath = "https://www.linkedin.com/jobs/view/" + key + "/";
        }
        say(
          "I’ll carry the public link into Jobs. Paste the description there for comparison. Use the employer’s site to apply.",
        );
        return go("jobs", publicPath);
      } catch {
        return say("Please check that job link.");
      }
    }
    const q = value.toLowerCase().replace(/[?!.]+$/, "");
    if (/AIza|api key|password|@|(?:\d[ -]?){9}/i.test(value)) {
      setDraft("");
      say("Keep private details in Profile and API keys in Settings.");
      return;
    }
    say(/^https?:\/\//i.test(value) ? "Read a job link" : value, true);
    setDraft("");
    if (
      /^(?:check|open|review|show)(?: my)? (?:gmail|inbox|recruiter emails?)\b/.test(
        q,
      )
    ) {
      say(
        "Open Jobs to review recruiter updates. Gmail requires a connected desktop client and your permission.",
      );
      return go("jobs");
    }
    const memory = value.match(
      /^(?:remember (?:that )?)?my (city|notice period|expected salary|work mode|country) (?:is|:)\s*(.{1,120})$/i,
    );
    if (memory) {
      setFact({ field: memory[1].toLowerCase(), answer: memory[2].trim() });
      return;
    }
    if (
      !/remind me|set (?:a )?reminder/.test(q) &&
      (q === "practice" ||
        /\b(?:mock interview|interview (?:prep\w*|practice|questions)|study plan|topics to revise)\b|\b(?:prepare|prep|practice|help|coach)\b.*\binterviews?\b/.test(
          q,
        ))
    ) {
      say(
        "Opening interview practice with your saved jobs and verified profile.",
      );
      return go("prepare", q);
    }
    if (
      /\b(remind me|set (?:a )?reminder|schedule (?:a )?follow[- ]?up)\b/.test(
        q,
      )
    ) {
      if (!jobs.length)
        return say("Save the job first so I can attach the reminder to it.");
      const matched = jobs.filter((j) =>
        q.includes(j.label.split(" · ")[0].toLowerCase()),
      );
      const delay = q.match(
        /\b(?:in|after)\s+(\d{1,3}|one|two|three|seven|a)\s+(day|week)s?\b/,
      );
      const when = new Date();
      const counts: Record<string, number> = {
        a: 1,
        one: 1,
        two: 2,
        three: 3,
        seven: 7,
      };
      const days = delay
        ? (counts[delay[1]] ?? Number(delay[1])) * (delay[2] === "week" ? 7 : 1)
        : q.includes("tomorrow")
          ? 1
          : q.includes("today")
            ? 0
            : null;
      if (days !== null) when.setDate(when.getDate() + days);
      setReminder({
        id:
          matched.length === 1
            ? matched[0].id
            : jobs.length === 1
              ? jobs[0].id
              : "",
        date:
          days === null
            ? ""
            : [
                when.getFullYear(),
                String(when.getMonth() + 1).padStart(2, "0"),
                String(when.getDate()).padStart(2, "0"),
              ].join("-"),
        purpose: q.includes("assessment")
          ? "Assessment"
          : q.includes("interview")
            ? "Interview"
            : "Follow-up",
      });
      return;
    }
    if (
      /previous applications|application history|what happened to|follow.up|reminders|assessment|recruiter|referral|cover letter|email response/.test(
        q,
      )
    ) {
      const due = jobs
        .filter((j) => j.follow)
        .sort((a, b) => a.follow!.localeCompare(b.follow!));
      if (/follow.up|reminders/.test(q))
        return say(
          due.length
            ? due
                .slice(0, 6)
                .map((j) => j.label + " · " + j.follow)
                .join(" / ")
            : "No follow-ups scheduled. Choose Track on a saved job to add a reminder.",
        );
      if (/recruiter|referral|cover letter|email response/.test(q)) {
        say(
          "Choose the job, then open Materials & email to review or draft a message.",
        );
        return go("jobs");
      }
      return say(
        jobs.length
          ? jobs
              .slice(0, 8)
              .map((j) => j.label + " · " + (j.latest || j.state))
              .join(" / ")
          : "I don't see any saved jobs yet.",
      );
    }
    if (q === "undo" && undo) return confirmFact(true);
    if (/^(?:my )?(?:profile|settings|jobs|needs you)$/.test(q))
      return go(q.replace(/^my /, ""));
    if (/upload|import.*resum/.test(q)) return go("import");
    if (/\b(?:status|progress|how many|where are we)\b/.test(q))
      return say(
        state
          ? saved.length +
              " saved, " +
              active.length +
              " in preparation and " +
              applied.length +
              " confirmed applications. " +
              countText +
              " need attention."
          : "I couldn't read your jobs. Please reconnect.",
      );
    if (
      /\b(my skills|skills do i have|what skills)\b/.test(q) ||
      /^(what|show|tell|remind).*my (city|notice period|expected salary|work mode|country|phone|email|name|location)\b/.test(
        q,
      )
    ) {
      let verified: Row[];
      try {
        verified = (Object.values(await api("evidence")) as Row[]).filter(
          (r) => r.status === "Verified",
        );
      } catch {
        return say("I couldn’t read your profile. Reconnect and try again.");
      }
      const skills = verified.filter((r) => r.kind === "Skill");
      if (/\b(my skills|skills do i have|what skills)\b/.test(q))
        return say(
          skills.length
            ? "Confirmed skills · " + skills.map((r) => r.title).join(", ")
            : "No confirmed skills yet. Import your resume to get started.",
        );
      const field = verified.find(
        (r) =>
          r.kind === "Contact" &&
          r.context &&
          q.includes("my " + r.context.toLowerCase()),
      );
      if (field && /^(what|show|tell|remind)/.test(q)) {
        const options = verified.filter(
          (r) => r.kind === "Contact" && r.context === field.context,
        );
        return say(
          options.length === 1
            ? field.context + " · " + field.title
            : "I found multiple values. Check Profile before using one.",
        );
      }
      return say(
        "I don’t have a confirmed answer for that. You can add it in Complete profile.",
      );
    }
    if (/\b(submit|bypass|send it)\b/.test(q))
      return say("You control submission. I can search and open a saved form.");
    if (discovery.command(q)) return;
    if (
      /every morning|daily|hourly|every hour|last 24 hours|past 24 hours|autopilot|auto.?queue|find .*prepare .*applications/.test(
        q,
      ) ||
      (!p && !gemini && /\b(find|search|jobs|roles|openings|monitor)\b/.test(q))
    ) {
      say(
        "I’ll compare public postings with your profile here. You can adjust the filters in the search card.",
      );
      return discovery.request(value);
    }
    if (
      !p &&
      ["pause", "stop", "resume"].includes(q) &&
      discovery.command(q + " search")
    )
      return;
    const commands: Record<string, string> = {
      pause: "pause",
      stop: "stop",
      resume: "resume",
      continue: "continue",
      retry: "retry",
      next: "next",
      "next match": "next",
      "skip this one": "next",
      "save job": "save",
      "save this job": "save",
      "open form": "open",
      "open application": "open",
    };
    if (Object.hasOwn(commands, q)) return void act(commands[q]);
    if (/^watch https:\/\//i.test(value))
      return void act("board", value.slice(6));

    if (/^http:\/\//i.test(value))
      return say(
        "Open the posting and read the current tab from the panel where permitted. For LinkedIn and Naukri paste the alert in the panel and apply manually.",
      );
    if (/^prepare (?:my )?saved (?:jobs|applications)$/.test(q))
      return act("savedbatch");
    const prepare = () =>
      p?.candidates
        ? act("prepare")
        : saved.length
          ? act("savedbatch")
          : say(
              "Save a Greenhouse or Lever job or search for matching roles first.",
            );
    const inspect = () => {
      const reviews = waiting.filter((j) => j.review);
      return reviews.length === 1
        ? act("inspect", reviews[0].id)
        : say(
            reviews.length
              ? "Which job? Choose Review open form on its card."
              : "No prepared forms are waiting for review.",
          );
    };
    if (/^review( open)? form$/.test(q)) return inspect();
    if (/^prepare( all| these| my applications| the shortlist)?$/.test(q))
      return prepare();
    if (gemini && p?.phase !== "location") {
      setSending(true);
      let plan;
      try {
        plan = await api("agent/plan", "POST", {
          consent: true,
          text: value,
          goal: p?.goal || discovery.context,
          phase: p?.phase || "idle",
          paused: !!p?.paused,
          candidates: p?.candidates || 0,
          review_count: p?.reviews.length || 0,
          verification_needed: !!p?.reviews.some((r) =>
            /sign-in|verification/i.test(r.step),
          ),
        });
      } catch {
        plan = { tool: "local" };
      } finally {
        setSending(false);
      }
      switch (plan.tool) {
        case "discover":
          say(
            "Gemini search plan · " +
              plan.goal +
              ". I’ll rank the matches locally. Check these filters before approving preparation.",
          );
          if (!p) return discovery.request(value, plan.filters);
          return act("search", plan.goal);
        case "practice":
          return go("prepare", q);
        case "materials":
          say(
            "Choose your job and open Materials & email. Nothing will be sent.",
          );
          return go("jobs");
        case "reminders":
          return go("needs you");
        case "history":
          return go("jobs");
        case "pause":
        case "next":
          return act(plan.tool);
        case "status":
          return say(
            saved.length +
              " saved, " +
              active.length +
              " in preparation, " +
              applied.length +
              " applied.",
          );
        case "prepare":
          return prepare();
        case "inspect":
          return inspect();
        case "local":
          say(
            "Gemini unavailable. Trying local search. Check Settings for your key and usage.",
          );
          break;
        default:
          return say(
            "Which role and city should I search for? I can also filter by work mode, one required skill and minimum LPA.",
          );
      }
    }
    if (!p) {
      if (/\b(find|search|jobs|roles|openings|monitor|opportunities)\b/.test(q))
        return discovery.request(value);
      return say(
        "I can search for roles, review applications or help with interview practice. For browser actions, open the paired Chrome panel.",
      );
    }
    void act("search", value);
  }
  function jobList(list: Job[]) {
    return list.map((job) => (
      <button
        className="plain taskLink"
        key={job.id}
        onClick={() => go("jobs", job.id)}
      >
        <span>
          {job.label}
          <small>
            {job.review || job.latest || job.state}
            {job.follow && " · Follow up " + job.follow}
          </small>
        </span>
        <ChevronRight size={16} />
      </button>
    ));
  }
  if (!visible) return null;
  return (
    <main className="agentHome" hidden={!visible}>
      <header>
        <strong>{needs ? "Needs you" : "My Agent"}</strong>
        <span className={p ? "online" : ""}>
          <Radio size={16} />
          {p ? "Chrome connected" : "Local mode"}
        </span>
      </header>
      {needs ? (
        <div className="needsPage">
          <h1>Needs you</h1>
          {blocked && (
            <button className="secondary" onClick={() => go("agent")}>
              {p?.label || "Current search"} · {p?.message}
            </button>
          )}
          {!blocked && !waiting.length && state && (
            <p>No paused jobs or outstanding receipts.</p>
          )}
          {jobList(waiting)}
          {error && <p role="alert">{error}</p>}
        </div>
      ) : (
        <div className="agentGrid">
          <div className="thread">
            <div className="transcript" ref={chat} aria-live="polite">
              <div className="compass">
                <Compass size={26} />
              </div>
              <h1>
                {rows.length
                  ? "What kind of job are you looking for?"
                  : "Start with your resume"}
              </h1>
              <p>
                {rows.length
                  ? "I can search public job feeds, compare jobs with your profile and open application forms."
                  : "Upload a resume and check what I found. You can add missing details together on the next screen."}
              </p>
              <div className="quickReplies">
                {!rows.length && (
                  <button onClick={() => go("import")}>Import resume</button>
                )}
                <button className="secondary" onClick={() => go("setup")}>
                  Complete profile
                </button>
                <button
                  className="secondary"
                  onClick={() => discovery.request("")}
                >
                  Search or schedule
                </button>
                <button className="secondary" onClick={() => go("gemini")}>
                  Gemini setup · optional
                </button>
              </div>
              {notice && <p className="agentLine">{notice}</p>}
              {messages.map((m, i) => (
                <div key={i} className={m.mine ? "userLine" : "agentLine"}>
                  {m.text}
                </div>
              ))}
              {reminder && (
                <div className="matchCard">
                  <strong>{reminder.purpose} reminder</strong>
                  <label>
                    Application
                    <select
                      value={reminder.id}
                      onChange={(e) =>
                        setReminder({ ...reminder, id: e.target.value })
                      }
                    >
                      <option value="">Choose a job</option>
                      {jobs.map((job) => (
                        <option key={job.id} value={job.id}>
                          {job.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Date
                    <input
                      type="date"
                      value={reminder.date}
                      onChange={(e) =>
                        setReminder({ ...reminder, date: e.target.value })
                      }
                    />
                  </label>
                  <p>
                    One reminder per job. Appears in Needs you when you open
                    ApplyPilot.
                  </p>
                  <div className="quickReplies">
                    <button
                      disabled={sending || !reminder.id || !reminder.date}
                      onClick={saveReminder}
                    >
                      Save reminder
                    </button>
                    <button
                      className="secondary"
                      disabled={sending}
                      onClick={() => setReminder(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
              {discovery.card}
              {fact ? (
                <div className="matchCard">
                  Remember your {fact.field} as “{fact.answer}”?{" "}
                  {sharing
                    ? "Available for applications."
                    : "Private in your profile."}
                  <div className="quickReplies">
                    <button disabled={sending} onClick={() => confirmFact()}>
                      Confirm and save
                    </button>
                    <button
                      className="secondary"
                      disabled={sending}
                      onClick={() => setFact(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : undo ? (
                <button
                  className="plain"
                  disabled={sending}
                  onClick={() => confirmFact(true)}
                >
                  Undo last save
                </button>
              ) : null}
              {!!p?.candidates && !p.busy && (
                <div className="matchCard">
                  <strong>
                    {p.candidates} applications available to prepare
                  </strong>
                  <p>
                    In the Chrome panel, review the employers, choose an
                    optional resume and approve once. I’ll leave each form open
                    for your review.
                  </p>
                </div>
              )}
              {waiting
                .filter((j) => j.review || j.questions?.length)
                .map((j) => (
                  <div key={j.id} className="matchCard">
                    <strong>{j.label}</strong>
                    <p>{j.review}</p>
                    {j.questions?.map((q) => (
                      <AnswerHere
                        key={j.id + ":" + q.label}
                        question={q}
                        job={j}
                        api={api}
                      />
                    ))}
                    {!!j.questions?.length && (
                      <small>
                        After approval, rescan the form in Chrome to preview
                        your answer.
                      </small>
                    )}
                    {(j.review?.split("Check ")[1] || "")
                      .replace(/\.$/, "")
                      .split(", ")
                      .filter(
                        (field) =>
                          [
                            "first name",
                            "last name",
                            "full name",
                            "city",
                            "state",
                            "country",
                            "email",
                            "phone",
                            "postal code",
                            "github",
                            "linkedin",
                            "website",
                            "portfolio",
                          ].includes(field) &&
                          !rows.some(
                            (r) =>
                              r.kind === "Contact" &&
                              r.context.toLowerCase() === field,
                          ),
                      )
                      .map((field) => (
                        <button
                          key={field}
                          disabled={sending || !!fact || !!requested}
                          className="secondary"
                          onClick={() => {
                            setRequested(field);
                            setDraft("");
                          }}
                        >
                          Answer here · {field}
                        </button>
                      ))}
                    <div className="quickReplies">
                      <button
                        disabled={!ready}
                        onClick={() => act("inspect", j.id)}
                      >
                        Review open form
                      </button>
                      <button
                        className="secondary"
                        onClick={() => go("jobs", j.id)}
                      >
                        View job
                      </button>
                    </div>
                  </div>
                ))}
              {p?.phase === "posting" && p.label && (
                <div className="matchCard">
                  <strong>{p.label}</strong>
                  <div className="quickReplies">
                    <button
                      disabled={!ready || p.paused}
                      onClick={() => act("save")}
                    >
                      Save job
                    </button>
                    <button
                      className="secondary"
                      disabled={!ready || p.paused}
                      onClick={() => act("next")}
                    >
                      Next match
                    </button>
                  </div>
                </div>
              )}
              {p?.phase === "queue" && (
                <button
                  disabled={!ready || p.paused}
                  onClick={() => act("open")}
                >
                  Open form
                </button>
              )}
              {p?.phase === "browser" && (
                <p>
                  Continue in Chrome on the employer’s tab. Review what will be
                  shared before using Prepare.
                </p>
              )}
              {state?.feedback && <p role="alert">{state.feedback}</p>}
              {error && <p role="alert">{error}</p>}
            </div>
            {requested && (
              <div>
                What is your {requested}? Your answer stays out of the
                transcript. Review before saving, then rescan the form.
                <button
                  className="plain"
                  onClick={() => {
                    setRequested("");
                    setDraft("");
                  }}
                >
                  Cancel
                </button>
              </div>
            )}
            <form
              className="compose"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <button
                type="button"
                aria-label="Upload resume"
                className="plain"
                onClick={() => go("import")}
              >
                <Paperclip size={19} />
              </button>
              <textarea
                rows={2}
                aria-label="Message My Agent"
                value={draft}
                maxLength={180}
                placeholder={
                  p?.phase === "location"
                    ? "Type a city or remote"
                    : "Java jobs in Hyderabad, minimum 6 LPA"
                }
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />
              <button
                aria-label="Send message"
                disabled={!draft.trim() || sending}
              >
                <ArrowUp size={20} />
              </button>
            </form>
            <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input
                type="checkbox"
                style={{ width: "auto" }}
                checked={gemini}
                onChange={(e) => setGemini(e.target.checked)}
              />
              Use Gemini for planning this session
            </label>
            <small>
              Google may retain prompts and human reviewers may read them. Only
              filtered instructions, search terms, task stage, counts and
              verification status are sent. Keep personal information out of
              chat.
            </small>
            <small>
              Last 40 messages saved with your profile. {memoryError}
            </small>
            <button
              className="plain"
              onClick={() => {
                persist("DELETE");
                setMessages([]);
                setFact(null);
                setUndo("");
              }}
            >
              Clear chat
            </button>
          </div>
          <div className="agentSide">
            <h2>Activity</h2>
            <div className="metrics">
              {[
                [
                  "Found",
                  p?.count || discovery.task.results?.length || 0,
                  "agent",
                ],
                ["Applying", state ? active.length : "—", "jobs"],
                ["Applied", state ? applied.length : "—", "jobs"],
                ["Needs you", countText, "needs you"],
              ].map(([name, n, to]) => (
                <button
                  key={name}
                  className="plain"
                  onClick={() => go(String(to))}
                >
                  <strong>{n}</strong>
                  {name}
                </button>
              ))}
            </div>
            <small>
              Found counts the current shortlist. Applying counts jobs in
              preparation.
            </small>
            <div className="stepCard">
              <strong>
                {p?.paused
                  ? "Paused"
                  : p?.busy
                    ? "Working…"
                    : p
                      ? steps[p.phase]
                      : state
                        ? discovery.searching
                          ? "Searching public boards"
                          : "Public search"
                        : "Checking connection…"}
              </strong>
              {p ? (
                <>
                  <p>{p.label || p.goal || "Ready for a search"}</p>
                  {p.goal && p.label && <small>{p.goal}</small>}
                  {p.goal.includes(" LPA") && (
                    <small>
                      Undisclosed pay stays eligible. Confirm overlapping ranges
                      before accepting an offer.
                    </small>
                  )}
                  <small>{p.boards} watched boards</small>
                  {!p.boards && (
                    <p>
                      Using default public feeds. Type <b>watch</b> followed by
                      a public Greenhouse or Lever board URL to enable hourly
                      checks.
                    </p>
                  )}
                  <div className="quickReplies">
                    <button
                      disabled={!ready || (!draft.trim() && !p.goal)}
                      onClick={() =>
                        draft.trim()
                          ? submit()
                          : act(
                              p.paused
                                ? "resume"
                                : p.phase === "search"
                                  ? "retry"
                                  : "continue",
                            )
                      }
                    >
                      <Play size={14} />
                      {p.paused
                        ? "Resume"
                        : p.goal && !draft
                          ? "Continue"
                          : "Start"}
                    </button>
                    {p.goal && (
                      <>
                        <button
                          className="secondary"
                          disabled={p.paused || sending}
                          onClick={() => act("pause")}
                        >
                          <Pause size={14} />
                          Pause
                        </button>
                        <button
                          className="secondary"
                          disabled={sending}
                          onClick={() => act("stop")}
                        >
                          <Square size={14} />
                          Stop
                        </button>
                      </>
                    )}
                  </div>
                  {p.goal && (
                    <small>
                      Stop clears this search. Saved jobs and board monitoring
                      stay in place.
                    </small>
                  )}
                </>
              ) : (
                <>
                  <p>
                    {discovery.task.message ||
                      "Search public jobs here. Connect Chrome for form preparation."}
                  </p>
                  <div className="quickReplies">
                    <button
                      disabled={discovery.searching || sending}
                      onClick={() =>
                        draft.trim() ? submit() : discovery.request("")
                      }
                    >
                      Start
                    </button>
                    {discovery.task.revision && (
                      <>
                        {!discovery.task.hosted &&
                          discovery.task.goal?.repeat !== "once" && (
                            <button
                              onClick={() =>
                                discovery.control(
                                  discovery.task.due == null
                                    ? "resume"
                                    : "pause",
                                )
                              }
                            >
                              {discovery.task.due == null ? "Resume" : "Pause"}
                            </button>
                          )}
                        <button
                          className="secondary"
                          onClick={() => discovery.control("cancel")}
                        >
                          Stop and clear
                        </button>
                      </>
                    )}
                  </div>
                  <button onClick={() => go("pair")}>Connect extension</button>
                </>
              )}
            </div>
            {p?.events.length ? (
              <ol>
                {p.events
                  .slice(-4)
                  .reverse()
                  .map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
              </ol>
            ) : null}
            <h2>Job queue</h2>
            {jobList([...active, ...saved].slice(0, 4))}
            {!active.length && !saved.length && state && (
              <small>No jobs waiting.</small>
            )}
            <button className="plain taskLink" onClick={() => go("jobs")}>
              <CheckCircle2 size={16} />
              View all jobs
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
