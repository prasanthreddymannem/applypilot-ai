import { boardLink, jobUrl } from "./boards.js";

// A user-approved job authorizes only this finite set. Unknown fields, work
// narratives and screening answers always require a separate user decision.
export const routine = new Set([
  "postal code",
  "first name",
  "last name",
  "full name",
  "email",
  "phone",
  "city",
  "state",
  "country",
  "github",
  "linkedin",
  "website",
  "portfolio",
  "current employer",
  "current title",
  "degree",
  "school",
  "skills",
]);

function fieldKey(field) {
  return field.field === "question" ? "question:" + field.label : field.field;
}
export function routineFields(data, attempted, reuseAnswers = false) {
  return data.controls.flatMap((field, index) =>
    (routine.has(field.field) ||
      (reuseAnswers &&
        field.field === "question" &&
        field.label &&
        data.values[index]?.batchApproved === true &&
        data.controls.filter((c) => c.label === field.label).length === 1)) &&
    !attempted.has(fieldKey(field)) &&
    !data.reasons[index] &&
    data.values[index]?.value
      ? [index]
      : [],
  );
}

export function formUrl(url) {
  const ref = boardLink(url || "");
  return ref?.id ? jobUrl(ref, true) : null;
}

export async function preparePage({
  reuseAnswers = false,
  scan,
  write,
  attach,
  review,
  notice,
  check,
}) {
  const attempted = new Set();
  let filled = 0;
  // Conditional controls can appear after filling. Never repeat a rejected
  // write, reuse a previous preview or submit the form.
  let remaining;
  for (let step = 0; step < 3; step++) {
    check();
    notice("Checking available fields…");
    const data = await scan();
    check();
    const indices = routineFields(data, attempted, reuseAnswers);
    if (!indices.length) {
      remaining = data;
      break;
    }
    for (const i of indices) attempted.add(fieldKey(data.controls[i]));
    notice("Filling " + indices.length + " verified details…");
    const { results } = await write(indices);
    const kept = indices.filter((i) => results[i] === "Filled").length;
    filled += kept;
    if (kept !== indices.length) {
      await scan();
      throw Error(
        "Verified " +
          filled +
          " fields. A field changed or rejected its value. Check it before continuing.",
      );
    }
  }
  check();
  if (attach) {
    notice("Sharing your selected resume with this job…");
    await attach();
    remaining = null;
  }
  check();
  remaining ??= await scan();
  check();
  const report = await review();
  return { filled, remaining, report };
}
