export type Line = {
  text: string;
  where: string;
  warnings?: string[];
  heading?: string;
  entities?: Record<string, string>;
};
export type Candidate = {
  kind: string;
  title: string;
  context: string;
  city?: string;
  details: string;
  start: string;
  end: string;
  source: string;
  excerpt: string;
  private: boolean;
};
const sections: Record<string, string> = {
  contact: "Contact",
  "contact details": "Contact",
  "personal details": "Contact",
  skills: "Skill",
  "technical skills": "Skill",
  technologies: "Skill",
  "core competencies": "Skill",
  "tech stack": "Skill",
  tools: "Skill",
  "tools and technologies": "Skill",
  "tools & technologies": "Skill",
  "technical proficiencies": "Skill",
  toolbox: "Skill",
  platforms: "Skill",
  education: "Education",
  "academic credentials": "Education",
  "academic qualifications": "Education",
  academics: "Education",
  "educational details": "Education",
  "education details": "Education",
  "educational qualifications": "Education",
  "academic background": "Education",
  qualifications: "Education",
  "work experience": "Experience",
  "professional journey": "Experience",
  "work history": "Experience",
  "career history": "Experience",
  "work experiences": "Experience",
  "employment details": "Experience",
  "professional experiences": "Experience",
  employment: "Experience",
  "professional experience": "Experience",
  experience: "Experience",
  "employment history": "Experience",
  projects: "Project",
  "selected projects": "Project",
  "personal projects": "Project",
  achievements: "Achievement",
  awards: "Achievement",
  "awards and honors": "Achievement",
  accomplishments: "Achievement",
  profile: "",
  summary: "",
  "professional summary": "",
  certifications: "",
  interests: "",
  "languages spoken": "",
  references: "",
};
const months = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const rolePattern =
  /\b(engineer|analyst|developer|scientist|manager|designer|consultant|intern|architect|lead|specialist|director|administrator|technician|associate|programmer|trainee|SDE|tester|executive|coordinator)\b/i;

const stack =
  /^(?:(.+?)\s*\|\s*)?(?:tech(?:nology)?\s*stack|technologies(?:\s+used)?|tools(?:\s+used)?|tools\s*(?:&|and)\s*technologies|frameworks|libraries|environment|built with|stack)\s*[:：]\s*(.*)$/i;
const bulletStart = /^(?:[-•*▪●◦►‣–—]|\d+[.)]\s)\s*/;
const listLabel =
  /^(?:languages|programming languages|databases|frameworks|libraries|cloud|backend|frontend|devops|platforms|tools|other skills|skills|technologies|testing|web technologies|cloud platforms|languages and frameworks)\s*:\s*/i;
const recognizable =
  /^(?:c[+#]*|f#|java(?:script)?|typescript|python|sql|html5?|css3?|go|golang|ruby|rust|kotlin|swift|scala|php|r|bash|linux|git|github|gitlab|docker|kubernetes|aws|azure|gcp|react(?:\.?js)?|angular|vue(?:\.?js)?|node\.?js|next\.?js|express(?:\.?js)?|spring(?: boot| mvc| security)?|\.net(?: core)?|asp\.net|django|flask|fastapi|mysql|postgres(?:ql)?|mongodb|redis|kafka|jenkins|junit|selenium|terraform|jira|maven|gradle|hibernate|oracle|sqlite|microservices|rest(?:ful)? apis?|ci\/cd|graphql|machine learning|data structures|power bi|tableau|excel|pandas|numpy|tailwind css|bootstrap|postman|figma|firebase|redux|rabbitmq|elasticsearch)(?:\s+\d+(?:\.\d+)*)?$/i;

export function skillShape(value: string) {
  return (
    recognizable.test(value) ||
    (/^[\p{L}.][\p{L}\d+#./&-]*(?: [\p{L}\d+#./&-]+){0,3}$/u.test(value) &&
      !/(?:\b(?:https?|www|com|org|io|net|dev|app|in|co|me)\b(?=[./]|$)|\.[a-z]{2,}(?:\/|$)|[.]$)/i.test(
        value,
      ) &&
      !/\b(?:a|an|the|and|for|to|using|used|with|that|from|of|by|on|built|implemented|developed|designed|created|managed|improved|deployed|reduced|worked|integrated|optimized|delivered|maintained|supporting|handling|this|we|i)\b/i.test(
        value,
      ))
  );
}

export function reviewReason(item: Candidate) {
  if (item.kind === "Skill" && !recognizable.test(item.title.trim()))
    return "Confirm this is a skill.";
  if (
    item.kind === "Experience" &&
    (!item.start || !item.end || !rolePattern.test(item.title) || !item.context)
  )
    return "Check the role, employer and dates before including this job.";
  if (
    item.kind === "Project" &&
    (/https?:|www\.|[.!?]$/i.test(item.title) ||
      item.title.split(/\s+/).length > 10)
  )
    return "Check that this is a project title.";
  if (item.kind === "Education" && !item.context)
    return "Check the school and qualification.";
  return "";
}

const range =
  /\b((?:0[1-9]|1[0-2])\/\d{4}|(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+)?(?:19|20)\d\d(?:-\d\d)?)\s*(?:[-–—]|to)\s*((?:0[1-9]|1[0-2])\/\d{4}|(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+)?(?:19|20)\d\d(?:-\d\d)?|Present|Current|Now)\b/i;
function normalize(value: string) {
  if (/^(0[1-9]|1[0-2])\/\d{4}$/.test(value))
    return value.slice(3) + "-" + value.slice(0, 2);
  if (/^(present|current|now)$/i.test(value)) return "Present";
  const [month, year] = value.split(/\s+/);
  return year
    ? year +
        "-" +
        String(months.indexOf(month.slice(0, 3).toLowerCase()) + 1).padStart(
          2,
          "0",
        )
    : value;
}
export function extract(lines: Line[], file: string) {
  const results: Candidate[] = [];
  let section = "Contact",
    last: Candidate | undefined;
  let precedingDate: Line | undefined;
  let nextStack = false;
  let inBullet = false;
  const seen = new Map<string, Candidate>();
  const action =
    /^(built|developed|created|designed|implemented|delivered|supported|managed|led|maintained|migrated|improved|reduced|worked|responsible|collaborated|deployed|automated|optimized|increased|integrated|achieved|awarded|received|responsibilities|achievements|technologies|stack|description|gpa|cgpa|grade|percentage)\b/i;
  const degree =
    /^(?:b\.?\s?(?:tech|sc|e|a|com|ca)|m\.?\s?(?:tech|sc|e|a|ba|ca)|bachelor|master|ph\.?d|diploma)\b/i;
  function append(item: Candidate, line: Line, value: string) {
    item.excerpt += "\n" + line.text;
    if (!item.details.split("\n").includes(value)) item.details += "\n" + value;
  }
  for (const [index, line] of lines.entries()) {
    let text = line.text.trim();
    if (line.where.startsWith("Other text")) continue;
    const bullet = bulletStart.test(text);
    const bare = text.replace(bulletStart, "").trim();
    const tech = bare.match(stack);
    const parent =
      last &&
      last.kind === section &&
      (section === "Project" || section === "Experience")
        ? last
        : undefined;
    const stackLabel =
      /^(?:tech(?:nology)? stack|tools|technologies|tools and technologies)$/i.test(
        bare,
      );
    const pendingStack = nextStack;
    nextStack = false;
    if (
      (parent || (section === "Project" && tech?.[1])) &&
      (tech ||
        (stackLabel && bare !== bare.toUpperCase()) ||
        (pendingStack &&
          !bullet &&
          !Object.hasOwn(sections, bare.toLowerCase()) &&
          !range.test(bare)))
    ) {
      if (
        section === "Project" &&
        tech?.[1] &&
        !bullet &&
        !action.test(tech[1])
      ) {
        add("Project", tech[1].trim(), text);
      } else if (parent) append(parent, line, text);
      inBullet = false;
      const owner = last;
      const value = tech ? tech[2] : stackLabel ? "" : bare;
      nextStack = !value;
      if (value) addSkills(value);
      last = owner;
      continue;
    }
    if (bullet && parent) {
      append(parent, line, bare);
      inBullet = true;
      continue;
    }
    const heading = text
      .split(":")[0]
      .normalize("NFKC")
      .toLowerCase()
      .replace(/^[\s•#\d.)-]+|[\s|–—-]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const compact = heading.replace(/\s/g, "");
    const knownHeading = Object.keys(sections).find(
      (h) => h.replace(/\s/g, "") === compact,
    );
    const hints = line.entities || {};
    // A school or employer name can resemble a heading. Never let an
    // inferred heading reset its own section or consume a proper name.
    const semantic =
      !bullet &&
      (!parent ||
        /(?:employment|education|academic|career|work |studies|projects|skills)/i.test(
          text,
        )) &&
      line.heading !== section &&
      !rolePattern.test(text) &&
      !degree.test(text) &&
      !Object.keys(hints).length &&
      !/[|,\d]/.test(text) &&
      !/\b(university|college|institute|ltd|inc|limited|school)$/i.test(text)
        ? line.heading
        : undefined;
    if (knownHeading || semantic) {
      inBullet = false;
      section = knownHeading ? sections[knownHeading] : semantic!;
      last = undefined;
      precedingDate = undefined;
      text = text
        .slice(text.indexOf(":") < 0 ? text.length : text.indexOf(":") + 1)
        .trim();
      if (!text) continue;
    }
    const nearby = lines
      .slice(index, index + 3)
      .map((l) => l.text)
      .join(" ");
    if (!bullet && !action.test(text)) {
      if (
        (degree.test(text) || hints.degree) &&
        (range.test(nearby) || /university|college|institute/i.test(nearby)) &&
        section !== "Education"
      ) {
        section = "Education";
        last = undefined;
        precedingDate = undefined;
      } else if (
        (rolePattern.test(text) || hints["job title"]) &&
        range.test(nearby) &&
        !degree.test(text) &&
        section !== "Experience"
      ) {
        section = "Experience";
        last = undefined;
        precedingDate = undefined;
      }
    }
    text = text.replace(bulletStart, "").trim();
    function addSkills(raw: string) {
      const clean = raw.replace(listLabel, "").trim();
      if (!clean || /https?:|www\.|@/i.test(clean)) return;
      const values = clean
        .split(/[,;|•]|\s+\/\s+/)
        .map((v) => v.trim())
        .filter(Boolean);
      if (!values.every(skillShape)) return;
      for (const skill of values) add("Skill", skill);
    }
    function add(
      kind: string,
      title: string,
      details = title,
      context = "",
      start = "",
      end = "",
      city = "",
    ) {
      const key = JSON.stringify([
        kind,
        title,
        context,
        city,
        start,
        end,
        details,
      ])
        .toLowerCase()
        .replace(/[–—]/g, "-")
        .replace(/\s+/g, " ");
      // A split header has no employer or dates yet. Compare complete records
      // after assembly so a repeated title cannot swallow another job.
      const incomplete =
        (kind === "Experience" || kind === "Education") && (!context || !start);
      if (!title || (!incomplete && seen.has(key))) {
        last = seen.get(key);
        if (last && ["Experience", "Education", "Project"].includes(kind)) {
          last.excerpt += "\n" + line.text;
          if (!last.source.includes(line.where + " · line " + (index + 1)))
            last.source += " · " + line.where + " · line " + (index + 1);
        }
        return;
      }
      last = {
        kind,
        title,
        context,
        city,
        details,
        start,
        end,
        source: file + " · " + line.where + " · line " + (index + 1),
        excerpt: line.text,
        private: kind === "Contact",
      };
      results.push(last);
      seen.set(key, last);
    }
    if (section === "Contact") {
      const tokens =
        text.match(
          /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:https?:\/\/|(?:www\.)?(?:linkedin\.com|github\.com)\/)[^\s|,]+|\+?\d[\d ().-]{7,}\d/gi,
        ) ?? [];
      for (const token of tokens)
        add(
          "Contact",
          token,
          token,
          token.includes("@") ? "Email" : /\//.test(token) ? "Link" : "Phone",
        );
      const explicit = text.match(
        /(?:^|[|•;])\s*(?:city|location|based in)\s*[:\-]\s*([^|•;]+)/i,
      );
      const parts = text.split(/[|•;]/).map((s) => s.trim());
      const city =
        explicit?.[1] ??
        (tokens.length
          ? parts
              .slice(
                index === 0 && !tokens.some((t) => parts[0].includes(t))
                  ? 1
                  : 0,
              )
              .find(
                (s) =>
                  /^\p{Lu}[\p{L}.'’-]*(?:[ -]\p{Lu}[\p{L}.'’-]*){0,2}(?:,\s*[\p{L} .'-]+)?$/u.test(
                    s,
                  ) &&
                  !/^(?:linkedin|github|portfolio|email|phone|website|resume|contact|mobile|remote)$/i.test(
                    s,
                  ) &&
                  !rolePattern.test(s),
              )
          : undefined);
      if (city && !/@|https?:/i.test(city))
        add("Contact", city.split(",")[0].trim(), city.trim(), "City");
      const name = text
        .split("|")[0]
        .trim()
        .replace(/^name:\s*/i, "");
      if (
        index === 0 &&
        /^\p{L}[\p{L}.'’-]*(?:\s+[\p{L}.'’-]+){1,4}$/u.test(name) &&
        !/(engineer|developer|resume|designer|manager|curriculum vitae)/i.test(
          name,
        )
      )
        add("Contact", name, name, "Name");
    } else if (section === "Skill") {
      if (!action.test(text) && !tech?.[1]) addSkills(tech?.[2] ?? text);
    } else if (section) {
      const standalone = text.match(range)?.[0] === text;
      if (parent && parent === last && parent.kind === section && !standalone) {
        const next = lines[index + 1]?.text.trim() ?? "";
        const headerDate = range.test(text) || range.test(next);
        const projectTitle =
          section === "Project" &&
          !action.test(text) &&
          (stack.test(next) ||
            (bulletStart.test(next) &&
              text.length < 80 &&
              !/[.,;]$/.test(text) &&
              (!inBullet ||
                /^[A-Z][\w-]*(?:\s+[A-Z][\w-]*){0,4}$/.test(text)) &&
              /^\p{Lu}/u.test(text)));
        const jobDetail =
          section === "Experience" &&
          !!last.context &&
          !headerDate &&
          !rolePattern.test(text);
        if (
          !projectTitle &&
          (jobDetail ||
            (inBullet &&
              !headerDate &&
              (section === "Project" || !rolePattern.test(text))) ||
            /^(?:https?:\/\/|www\.)/i.test(text))
        ) {
          append(last, line, text);
          continue;
        }
      }
      inBullet = false;
      if (last && last.kind === section && !bullet && !standalone) {
        const plain = text.replace(range, "").replace(/[|,\s–—-]+$/, "");
        if (
          section === "Education" &&
          !last.context &&
          ((degree.test(last.title) &&
            !degree.test(plain) &&
            !action.test(plain)) ||
            (!degree.test(last.title) && degree.test(plain)))
        ) {
          if (degree.test(plain)) {
            last.context = last.title;
            last.title = plain;
          } else last.context = plain;
          const interval = text.match(range);
          if (interval && !last.start) {
            last.start = normalize(interval[1]);
            last.end = normalize(interval[2]);
          }
          append(last, line, text);
          continue;
        }
        if (
          ["Experience", "Project", "Education"].includes(section) &&
          (action.test(text) ||
            (/^[a-z]/.test(text) &&
              !rolePattern.test(text) &&
              !text.match(range)))
        ) {
          append(last, line, text);
          continue;
        }
      }
      if (
        section === "Experience" &&
        standalone &&
        (!last || last.start) &&
        !bullet
      ) {
        precedingDate = line;
        continue;
      }
      const prefix = precedingDate;
      precedingDate = undefined;
      const dates = text.match(range) ?? prefix?.text.match(range);
      if (
        section === "Experience" &&
        last?.kind === "Experience" &&
        !last.context &&
        !last.start &&
        !bullet &&
        rolePattern.test(last.title) !== rolePattern.test(text) &&
        text.length <= 160 &&
        (dates ||
          (lines[index + 1] &&
            lines[index + 1].text.match(range)?.[0] === lines[index + 1].text))
      ) {
        const name = text
          .replace(range, "")
          .replace(/[|,\s–—-]+$/, "")
          .trim();
        if (
          name &&
          !standalone &&
          !/[|]/.test(name) &&
          !action.test(last.title)
        ) {
          if (rolePattern.test(last.title)) last.context = name;
          else {
            last.context = last.title;
            last.title = name;
          }
          if (dates) {
            last.start = normalize(dates[1]);
            last.end = normalize(dates[2]);
          }
          append(last, line, text);
          continue;
        }
      }
      if (
        last &&
        last.kind === section &&
        section !== "Achievement" &&
        (bullet || standalone)
      ) {
        if (dates && standalone && !last.start) {
          last.start = normalize(dates[1]);
          last.end = normalize(dates[2]);
        }
        append(last, line, text);
        continue;
      }
      const header = text
        .replace(range, "")
        .replace(/\(\s*\)/g, "")
        .trim()
        .replace(/^[\s|,–—-]+/, "")
        .replace(/[\s|,–—-]+$/, "");
      const parts = header
        .split(
          section === "Experience" && header.includes("|")
            ? /\s*\|\s*/
            : /\s*(?:\||,| @ | at | – | — | - )\s*/i,
        )
        .map((s) => s.replace(/[()\s–—-]+$/, "").trim())
        .filter(Boolean);
      const city =
        section === "Experience" && header.includes("|") && parts.length === 3 ? parts.pop()! : "";
      if (
        section === "Experience" &&
        parts.length === 2 &&
        !rolePattern.test(parts[0]) &&
        rolePattern.test(parts[1])
      ) {
        parts.reverse();
      }
      if (
        section === "Education" &&
        parts.length === 2 &&
        !degree.test(parts[0]) &&
        degree.test(parts[1])
      )
        parts.reverse();
      if (
        parts.length === 1 &&
        (section === "Experience" || section === "Education")
      ) {
        const a = hints[section === "Experience" ? "job title" : "degree"];
        const b = hints[section === "Experience" ? "company" : "university"];
        if (a && b && text.includes(a) && text.includes(b))
          parts.splice(0, 1, a, b);
      }
      const title = parts.shift()?.trim() || text;
      add(
        section,
        title.slice(0, 120),
        text,
        section === "Experience" || section === "Education"
          ? parts.join(", ")
          : "",
        dates ? normalize(dates[1]) : "",
        dates ? normalize(dates[2]) : "",
        city,
      );
      if (prefix && last) last.excerpt = prefix.text + "\n" + last.excerpt;
    }
  }
  const grouped = new Map<string, Candidate>();
  return results.filter((item) => {
    if (!["Experience", "Education"].includes(item.kind) || !item.context)
      return true;
    const id = JSON.stringify([
      item.kind,
      item.title,
      item.context,
      item.city,
      item.start,
      item.end,
      item.start ? "" : item.details,
    ])
      .toLowerCase()
      .replace(/\s+/g, " ");
    const prior = grouped.get(id);
    if (!prior) {
      grouped.set(id, item);
      return true;
    }
    if (
      prior.source.length + item.source.length > 496 ||
      prior.excerpt.length + item.excerpt.length > 4998 ||
      prior.details.length + item.details.length > 4998
    )
      return true;
    prior.excerpt += "\n" + item.excerpt;
    prior.source += " · " + item.source;
    for (const detail of item.details.split("\n").slice(1))
      if (!prior.details.split("\n").includes(detail))
        prior.details += "\n" + detail;
    return false;
  });
}
