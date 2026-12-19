import { extract } from "../web/extract.ts";
import { readFileSync } from "node:fs";
const totals = {};
for (const { lines, expected } of JSON.parse(readFileSync(0, "utf8"))) {
  const candidates = extract(lines, "fixture");
  for (const [kind, truth] of Object.entries(expected)) {
    const metrics = (totals[kind] ??= { hits: 0, found: 0, expected: 0 });
    metrics.expected += truth.length;
    for (const r of candidates.filter((item) => item.kind === kind)) {
      metrics.found++;
      const value =
        kind === "Education"
          ? [r.title, r.context].join("|")
          : kind === "Experience"
            ? [r.title, r.context, r.start, r.end].join("|")
            : r.title;
      const index = truth.indexOf(value);
      if (index !== -1) {
        metrics.hits++;
        truth.splice(index, 1);
      }
    }
  }
}
console.table(totals);
