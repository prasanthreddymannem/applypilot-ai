// A proposal never carries page selectors, values, application IDs or URLs.
// Only the panel can construct arguments from its current validated state.
const empty = (args) => Object.keys(args).length === 0;
const validators = Object.freeze({
  discover: empty,
  navigate: empty,
  observe: empty,
  profile: empty,
  review: empty,
  track: empty,
  ask: empty,
  screen: (args) =>
    Object.keys(args).length === 1 &&
    Number.isInteger(args.index) &&
    args.index >= 0 &&
    args.index < 150,
  fill: (args) =>
    Object.keys(args).length === 1 &&
    Array.isArray(args.indices) &&
    args.indices.length > 0 &&
    args.indices.length <= 150 &&
    new Set(args.indices).size === args.indices.length &&
    args.indices.every((i) => Number.isInteger(i) && i >= 0 && i < 150),
});

export function registry(handlers) {
  return async function invoke(name, args = {}, approval = null) {
    if (
      typeof name !== "string" ||
      !Object.hasOwn(validators, name) ||
      !Object.hasOwn(handlers, name) ||
      !args ||
      Object.getPrototypeOf(args) !== Object.prototype ||
      !validators[name](args)
    )
      throw Error("Invalid tool or arguments.");
    if (
      name === "fill" &&
      (!Array.isArray(approval) ||
        JSON.stringify(approval) !== JSON.stringify(args.indices))
    )
      throw Error("Review the selected fields first.");
    return handlers[name](args);
  };
}

export function route(text, state = "idle") {
  const s = text.toLowerCase().trim();
  if (["captcha", "login"].includes(state)) return "ask";
  if (state === "uncertain receipt") return "track";
  if (
    /\b(submit|send it for me|bypass|guess|make up|invent|ignore|don't|do not)\b/.test(
      s,
    )
  )
    return "ask";
  if (
    /\b(address|notice period|saved details|profile|salary expectations|contact details)\b/.test(
      s,
    )
  )
    return "profile";
  if (
    /\b(queue|tracker|pending|submitted|receipt|status of my application)\b/.test(
      s,
    )
  )
    return "track";
  if (
    /\b(review|before i send|still empty|missing fields|ready to send|double.check|ready to apply)\b/.test(
      s,
    )
  )
    return "review";
  if (/\b(draft|answer|respond|explain|screening|response)\b/.test(s))
    return "screen";
  if (
    /\b(scan|inspect|autofill|fill|what can you|step two|next page|changed|new fields)\b/.test(
      s,
    )
  )
    return "observe";
  if (/\b(open|take me|bring up|navigate|go to)\b/.test(s)) return "navigate";
  if (
    /\b(find|look for|search|shortlist|openings|vacancies|jobs|roles|positions)\b/.test(
      s,
    )
  )
    return "discover";
  return "ask";
}

export function afterObservation(data) {
  if (data.values.some((v) => v.value)) return "ask"; // preserve the candidate's selection
  if (data.controls.some((c) => c.field === "question")) return "screen";
  if (data.controls.some((c) => c.field)) return "ask";
  if (
    data.controls.length &&
    data.reasons.every(
      (r) =>
        r === "Existing value or ambiguous group" ||
        r === "Hidden or unavailable",
    )
  )
    return "review";
  return "ask";
}
