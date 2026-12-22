// Executed in the top document's isolated world. No extension credentials here.
export async function formEngine(command, payload = {}) {
  const normalize = (text) =>
    (text || "")
      .replace(/[*✱:]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const visible = (el) =>
    !el.matches(":disabled,[readonly]") &&
    !el.closest(
      '[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"]',
    ) &&
    el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) &&
    el.getBoundingClientRect().width > 2 &&
    el.getBoundingClientRect().height > 2 &&
    el.getBoundingClientRect().right > 0 &&
    el.getBoundingClientRect().left < innerWidth;
  const accessible = (el) =>
    (el.getAttribute("aria-labelledby") || "")
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent)
      .join(" ")
      .trim();
  const textLabel = (el) =>
    [...(el.labels || [])]
      .map((label) => {
        const copy = label.cloneNode(true);
        copy
          .querySelectorAll("input,select,textarea,button")
          .forEach((node) => node.remove());
        return copy.textContent.trim();
      })
      .join(" ");
  const names = {
    "your first name": "first name",
    "your last name": "last name",
    "your full name": "full name",
    "what is your full name?": "full name",
    "your email address": "email",
    "contact email": "email",
    "your phone number": "phone",
    "contact number": "phone",
    "city of residence": "city",
    "current city": "city",
    "profile url on linkedin": "linkedin",
    "link to your linkedin profile": "linkedin",
    "first name": "first name",
    "given name": "first name",
    "last name": "last name",
    "family name": "last name",
    surname: "last name",
    name: "full name",
    "full name": "full name",
    email: "email",
    "email address": "email",
    "e-mail": "email",
    phone: "phone",
    mobile: "phone",
    "phone number": "phone",
    "mobile number": "phone",
    telephone: "phone",
    city: "city",
    country: "country",
    "country of residence": "country",
    "current location": "current location",
    state: "state",
    "postal code": "postal code",
    "zip code": "postal code",
    linkedin: "linkedin",
    "linkedin url": "linkedin",
    "linkedin profile": "linkedin",
    "linkedin profile url": "linkedin",
    github: "github",
    "github url": "github",
    portfolio: "portfolio",
    "portfolio url": "portfolio",
    website: "website",
    "current company": "current employer",
    "current employer": "current employer",
    "current job title": "current title",
    "current title": "current title",
    "current position": "current title",
    "street address": "street address",
    "address line 1": "street address",
    "address line 2": "address line 2",
    "pin code": "postal code",
    "postal / zip code": "postal code",
    university: "school",
    college: "school",
    school: "school",
    "college or university": "school",
    "school name": "school",
    "name of university": "school",
    degree: "degree",
    "degree earned": "degree",
    skills: "skills",
    "technical skills": "skills",
    "list your skills": "skills",
    "notice period": "notice period",
    "current notice period": "notice period",
    "what is your notice period?": "notice period",
    "how long is your notice period?": "notice period",
    "expected salary": "expected salary",
    "salary expectations": "expected salary",
    "what are your salary expectations?": "expected salary",
    "work authorization": "work authorization",
    "work authorisation": "work authorization",
    "work authorization status": "work authorization",
    "willing to relocate": "relocation",
    "are you willing to relocate?": "relocation",
    "are you open to relocation?": "relocation",
    "preferred work mode": "work mode",
    "work mode": "work mode",
    "work preference": "work mode",
    "preferred work arrangement": "work mode",
  };
  const autocomplete = {
    "given-name": "first name",
    "family-name": "last name",
    name: "full name",
    email: "email",
    tel: "phone",
    "address-level2": "city",
    "address-line1": "street address",
    "address-line2": "address line 2",
    "country-name": "country",
    "postal-code": "postal code",
  };
  const sensitive =
    /password|passcode|salary|compensation|pay rate|ctc|visa|sponsor|authori[sz]|eligib|right to work|citizen|nationality|veteran|disab|gender|\bsex|\brace\b|ethnic|religio|pronouns|birth|\bage\b|ssn|social security|aadhaar|passport|tax id|consent|privacy|agree|certify|attest|signature|captcha|\breference|referr|emergency|manager.s|supervisor|recruiter|previous employer|confirm email|one.time|credit.card/i;
  function describe(el) {
    const radio = el.type === "radio";
    const group = el.closest("fieldset,[role=radiogroup],[role=group]");
    const legend =
      group?.querySelector(":scope > legend")?.textContent?.trim() ||
      group?.getAttribute("aria-label") ||
      (group && accessible(group)) ||
      "";
    const controls = radio
      ? [...document.getElementsByName(el.name)].filter(
          (n) => n.form === el.form && n.type === "radio",
        )
      : [el];
    const labels = radio
      ? [legend]
      : [textLabel(el), accessible(el), el.getAttribute("aria-label")].filter(
          Boolean,
        );
    // Some component libraries label a group rather than its sole control.
    // Never borrow that name across siblings or over an explicit label.
    if (
      !radio &&
      !labels.length &&
      group?.matches("[role=group],fieldset") &&
      group.querySelectorAll(
        "input,textarea,select,[role=textbox],[role=combobox]",
      ).length === 1 &&
      Object.hasOwn(names, normalize(legend))
    )
      labels.push(legend);
    // A single control with a nearby visible heading can inherit its name.
    // Do not use this for multi-control groups or override explicit names.
    const container = el.closest(
      "[role=group],fieldset,[data-field],.form-group",
    );
    if (
      !radio &&
      !labels.length &&
      container &&
      container.querySelectorAll(
        "input,textarea,select,[role=textbox],[role=combobox]",
      ).length === 1
    ) {
      const headings = container.querySelectorAll(
        ":scope > [role=heading],:scope > h3,:scope > h4",
      );
      const heading = headings[0];
      if (
        headings.length === 1 &&
        visible(heading) &&
        Object.hasOwn(names, normalize(heading.innerText))
      )
        labels.push(heading.innerText);
    }
    const description = [
      el.getAttribute("aria-description"),
      ...(el.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent || ""),
    ].join(" ");
    const placeholder = el.placeholder || "";
    const label = (labels.find(Boolean) || placeholder || el.name || el.type)
      .trim()
      .slice(0, 500);
    const auto = el.autocomplete?.split(" ").pop();
    const current =
      /^current (?:employment|job|position|work experience)$/i.test(legend);
    const section = workGroups.get(group) || "";
    const fields = labels.map((l) => names[normalize(l)]).filter(Boolean);
    const fieldHints = {
      company: "current employer",
      employer: "current employer",
      "job title": "current title",
      "start date": "start date",
    };
    if (current && fieldHints[normalize(label)])
      fields.push(fieldHints[normalize(label)]);
    if (section) {
      const attr = {
        employer: "context",
        company: "context",
        "job title": "title",
        title: "title",
        "start date": "start",
        "end date": "end",
        responsibilities: "details",
      }[normalize(label)];
      if (attr) fields.push("work." + attr);
    }
    if (Object.hasOwn(autocomplete, auto)) fields.push(autocomplete[auto]);
    if (!labels.length && names[normalize(placeholder)])
      fields.push(names[normalize(placeholder)]);
    if (el.type === "email") fields.push("email");
    if (el.type === "tel") fields.push("phone");
    const combo = el.getAttribute("role") === "combobox";
    const list =
      combo && document.getElementById(el.getAttribute("aria-controls") || "");
    const choices =
      list &&
      list.matches("[role=listbox]") &&
      !list.matches("[aria-multiselectable=true]")
        ? [...list.querySelectorAll("[role=option]")].filter(
            (o) =>
              !o.closest(
                '[aria-disabled=true],button,a,input,label,[onclick*="submit" i]',
              ) &&
              !o.querySelector("a,button,input") &&
              o.textContent.trim(),
          )
        : [];
    const options = combo
      ? choices.map((o) => o.textContent.trim())
      : radio
        ? controls.map(
            (n) =>
              textLabel(n) ||
              n.getAttribute("aria-label") ||
              accessible(n) ||
              n.value,
          )
        : el.tagName === "SELECT"
          ? [...el.options]
              .filter((o) => o.value && !o.disabled)
              .map((o) => o.text.trim())
          : [];
    let field = fields[0] || "";
    let reason = "";
    const fingerprint = [
      combo,
      el.getAttribute("aria-controls"),
      el.required,
      el.getAttribute("aria-required"),
      el.type,
      el.name,
      el.id,
      labels,
      legend,
      description,
      placeholder,
      auto,
      options,
      section,
      controls.map((n) => (n.type === "radio" ? n.value : "")),
      el.tagName === "SELECT" ? [...el.options].map((o) => o.value) : [],
      el.maxLength,
    ];
    if (!visible(el) || controls.some((n) => !visible(n)))
      reason = "Hidden or unavailable";
    else if (
      !(
        ["work authorization", "expected salary"].includes(field) &&
        labels.length &&
        labels.every((l) => names[normalize(l)] === field) &&
        !sensitive.test(
          [legend, description, placeholder, el.name, el.id, auto]
            .join(" ")
            .replace(/_/g, " ")
            .replace(
              field === "expected salary"
                ? /\b(expected salary|salary expectations|salary)\b/gi
                : /\bwork authori[sz]ation\b/gi,
              "",
            ),
        )
      ) &&
      sensitive.test(
        [
          label,
          ...labels,
          el.name,
          el.id,
          legend,
          description,
          placeholder,
          auto,
        ]
          .join(" ")
          .replace(/_/g, " "),
      )
    )
      reason = "Answer manually";
    else if (
      ![
        "text",
        "textarea",
        "url",
        "email",
        "tel",
        "month",
        "select-one",
        "radio",
      ].includes(el.type) ||
      (combo &&
        (el.type !== "text" ||
          !choices.length ||
          choices.some((o) => o.getAttribute("aria-selected") === "true") ||
          new Set(options.map(normalize)).size !== options.length)) ||
      el.hasAttribute("list")
    )
      reason = "Unsupported control";
    else if (
      radio
        ? !el.name ||
          !legend ||
          controls.some(
            (n) =>
              n.checked || n.closest("fieldset,[role=radiogroup]") !== group,
          )
        : !!el.value
    )
      reason = "Existing value or ambiguous group";
    else if (
      new Set(fields).size > 1 ||
      (!labels.length && !field) ||
      options.length > 500 ||
      labels.some((l) => l.length > 500) ||
      el.maxLength === 0
    )
      reason = "Ambiguous field";
    else if (
      !field &&
      labels.length &&
      label.length >= 3 &&
      (el.type === "textarea" || label.includes("?") || radio || options.length)
    )
      field = "question";
    else if (!field) reason = "Unrecognized field";
    if (reason || typeof field !== "string") field = "";
    const signature = JSON.stringify(fingerprint);
    const mapped = state.mapping?.get(el);
    const unknown = reason === "Unrecognized field" || field === "question";
    const assignable =
      unknown &&
      !radio &&
      !section &&
      labels.length > 0 &&
      !current &&
      !el.value;
    if (assignable && mapped?.signature === signature) {
      reason = "";
      field = mapped.field;
    }
    return {
      el,
      controls,
      signature,
      assignable,
      combo,
      choices,
      descriptor: {
        field,
        label,
        section,
        options: field ? options : [],
        required: el.required || el.getAttribute("aria-required") === "true",
        limit: el.maxLength > 0 ? Math.min(el.maxLength, 12000) : 12000,
      },
      reason,
    };
  }
  const workGroups = new Map();
  for (const group of document.querySelectorAll("fieldset")) {
    const legend =
      group.querySelector(":scope > legend")?.textContent.trim() || "";
    if (
      /^(?:work experience|employment history|previous employment|work history|experience|employment)(?:\s*#?\d+)?$/i.test(
        legend,
      )
    ) {
      workGroups.set(group, "Work entry " + (workGroups.size + 1));
    }
  }
  const state = (globalThis.__applyPilotState ??= { undo: [] });
  function scan() {
    const items = [];
    const seen = new Set();
    for (const el of document.querySelectorAll("input,textarea,select")) {
      if (
        seen.has(el) ||
        ["hidden", "submit", "reset", "button", "image"].includes(el.type)
      )
        continue;
      const item = describe(el);
      item.controls.forEach((n) => seen.add(n));
      items.push(item);
      if (items.length > 150) throw Error("Too many fields");
    }
    for (const item of items) {
      const key = item.descriptor.field;
      if (
        key &&
        key !== "question" &&
        items.filter(
          (n) =>
            n.descriptor.field === key &&
            n.descriptor.section === item.descriptor.section,
        ).length > 1
      ) {
        for (const n of items.filter(
          (n) =>
            n.descriptor.field === key &&
            n.descriptor.section === item.descriptor.section,
        )) {
          n.reason = "Repeated field";
          n.descriptor.field = "";
        }
      }
    }
    return items;
  }
  function write(el, value) {
    const property = el.type === "radio" ? "checked" : "value";
    const proto =
      el instanceof HTMLInputElement
        ? HTMLInputElement.prototype
        : el instanceof HTMLSelectElement
          ? HTMLSelectElement.prototype
          : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(proto, property).set.call(el, value);
    for (const type of ["input", "change"])
      el.dispatchEvent(new Event(type, { bubbles: true }));
  }
  const read = (el) => (el.type === "radio" ? el.checked : el.value);
  if (command === "undo") {
    let undone = 0;
    for (const change of state.undo.reverse()) {
      if (
        change.el.isConnected &&
        read(change.el) === change.value &&
        location.href === change.url &&
        describe(change.el).signature === change.signature &&
        visible(change.el)
      ) {
        write(change.el, change.before);
        if (read(change.el) === change.before) undone++;
      }
    }
    state.undo = [];
    return { undone };
  }
  if (command === "scan") {
    if (payload.expectedUrl && location.href !== payload.expectedUrl)
      return { error: "Page changed. Scan again." };
    const allowed = new Set([
      "first name",
      "last name",
      "full name",
      "city",
      "country",
      "email",
      "phone",
      "linkedin",
      "github",
      "portfolio",
      "website",
      "degree",
      "school",
      "question",
    ]);
    if (payload.mapping) {
      if (payload.prior !== state.nonce || location.href !== state.url)
        return { error: "Page changed. Scan again." };
      for (const [idx, field] of Object.entries(payload.mapping)) {
        const old = state.items[idx];
        if (
          !old?.assignable ||
          !allowed.has(field) ||
          !old.el.isConnected ||
          describe(old.el).signature !== old.signature
        )
          return { error: "The field changed. Scan again." };
        state.mapping.set(old.el, { signature: old.signature, field });
      }
    } else state.mapping = new Map();
    const items = scan();
    const nonce = crypto.randomUUID();
    Object.assign(state, { items, nonce, url: location.href });
    return {
      nonce,
      site: location.origin,
      controls: items.map((i) => i.descriptor),
      reasons: items.map((i) => i.reason),
      layout: items.map(({ el, assignable, combo, reason, signature }) => {
        const rect = el.getBoundingClientRect();
        const scale = (n, max) =>
          Math.max(0, Math.min(100, Math.round((n * 100) / max)));
        return {
          assignable:
            !!assignable && (!reason || reason === "Unrecognized field"),
          mapped: state.mapping.get(el)?.signature === signature,
          kind: combo ? "combobox" : el.type,
          required: el.required || el.getAttribute("aria-required") === "true",
          accessible: !!(
            el.labels?.length ||
            accessible(el) ||
            el.getAttribute("aria-label")
          ),
          box: [
            scale(rect.left, innerWidth),
            scale(rect.top, innerHeight),
            scale(rect.right, innerWidth),
            scale(rect.bottom, innerHeight),
          ],
        };
      }),
    };
  }
  if (
    command !== "fill" ||
    state.nonce !== payload.nonce ||
    location.href !== state.url
  )
    return { error: "Page changed. Scan again." };
  state.nonce = null;
  const results = {};
  const writes = [];
  for (const [idx, value] of Object.entries(payload.values)) {
    const old = state.items[idx];
    const item = scan().find((i) => i.el === old.el);
    results[idx] = "Changed · skipped";
    if (
      !item ||
      item.reason ||
      !item.descriptor.field ||
      item.controls.some((control, i) => control !== old.controls[i]) ||
      item.signature !== old.signature ||
      location.href !== state.url ||
      !value ||
      value.length > item.descriptor.limit
    )
      continue;
    let target = item.el;
    let next = value;
    if (target.type === "radio") {
      target = item.controls[item.descriptor.options.indexOf(value)];
      next = true;
    } else if (target.tagName === "SELECT") {
      const option = [...target.options].find(
        (o) => o.text.trim() === value && o.value && !o.disabled,
      );
      if (!option) continue;
      next = option.value;
    }
    if (!target || !visible(target)) continue;
    const before = read(target);
    if (item.combo) {
      // An ARIA selection must be a unique mounted option for this exact input.
      const option = item.choices[item.descriptor.options.indexOf(value)];
      if (
        !option ||
        option !== old.choices[item.descriptor.options.indexOf(value)]
      )
        continue;
      if (!visible(option)) {
        target.focus();
        target.click();
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
      const now = describe(target);
      if (
        !option.isConnected ||
        !visible(option) ||
        now.reason ||
        now.signature !== item.signature ||
        !now.choices.includes(option) ||
        location.href !== state.url ||
        read(target)
      )
        continue;
      option.click();
    } else write(target, next);
    writes.push({
      idx,
      el: target,
      combo: item.combo,
      before,
      value: next,
      url: state.url,
      signature: item.signature,
    });
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  for (const change of writes) {
    const kept =
      change.el.isConnected &&
      read(change.el) === change.value &&
      location.href === change.url &&
      change.el.getAttribute("aria-invalid") !== "true" &&
      (change.combo
        ? change.el.getAttribute("aria-expanded") !== "true"
        : describe(change.el).signature === change.signature);
    results[change.idx] =
      kept && change.el.validity.valid
        ? "Filled"
        : "Rejected or changed · check form";
    if (kept && !change.combo) state.undo.push(change);
  }
  return { results };
}
