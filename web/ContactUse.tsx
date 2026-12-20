type Detail = {
  title: string;
  context: string;
  kind: string;
  status: string;
  private: boolean;
  version: number;
};
export function contactPolicy(rows: Record<string, Detail>) {
  const contacts = Object.entries(rows).filter(
    ([, r]) => r.kind === "Contact" && r.status === "Verified",
  );
  return {
    enabled: contacts.length > 0 && contacts.every(([, r]) => !r.private),
    mixed:
      contacts.some(([, r]) => r.private) &&
      contacts.some(([, r]) => !r.private),
    versions: Object.fromEntries(contacts.map(([id, r]) => [id, r.version])),
    labels: contacts.map(([, r]) => r.context + " · " + r.title),
  };
}
export type Policy = ReturnType<typeof contactPolicy>;
export function ContactUse({
  policy,
  value,
  change,
}: {
  policy: Policy;
  value: boolean | null;
  change: (v: boolean) => void;
}) {
  return (
    <fieldset className="contactUse">
      <legend>Use these details to fill job applications?</legend>
      <small>
        Applies to all confirmed contact details and the ones you save here.
        Sensitive questions still need your review.
      </small>
      {policy.labels.length > 0 && (
        <details>
          <summary>{policy.labels.length} existing contact details</summary>
          {policy.labels.map((name, i) => (
            <p key={i}>{name}</p>
          ))}
        </details>
      )}
      {value === null && policy.mixed && (
        <small>
          Previous choices stay unchanged until you choose Yes or No.
        </small>
      )}
      <div className="actions">
        {[true, false].map((v) => (
          <label key={String(v)}>
            <input
              type="radio"
              name="useContacts"
              checked={(value ?? (policy.mixed ? null : policy.enabled)) === v}
              onChange={() => change(v)}
            />
            {v ? "Yes" : "No"}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
