/**
 * Filter rules and the vacation notice as a Sieve script, the language in which
 * mail servers sort incoming mail. The first line of the script contains the
 * rules as JSON, so the mail server remains the only place that knows them.
 */

export const FIELDS = ["from", "to", "subject", "body"] as const;
export const TESTS = ["contains", "not", "is"] as const;

export type Condition =
  | {
      field: (typeof FIELDS)[number];
      test: (typeof TESTS)[number];
      value: string;
    }
  /** Mailing lists and newsletters name a way to leave them. */
  | { field: "newsletter" }
  | { field: "larger"; megabytes: number };

export type Rule = {
  id: string;
  name: string;
  on: boolean;
  /** Whether all conditions have to be true or one is enough. */
  match: "all" | "any";
  /** Without conditions, the rule is for every mail. */
  conditions: Condition[];
  /** Path of a folder. Ends the search for further rules. */
  folder: string | null;
  seen: boolean;
  flagged: boolean;
  /** Gets a copy. */
  forward: string | null;
};

export type Vacation = {
  on: boolean;
  /** First and last day, "2026-12-27". */
  from: string | null;
  until: string | null;
  /** Where these days begin and end, "Europe/Berlin". */
  zone: string;
  subject: string;
  text: string;
};

export type Filters = {
  rules: Rule[];
  vacation: Vacation | null;
  /** Scripts of other programs that keep running. */
  include: string[];
};

export const NO_FILTERS: Filters = { rules: [], vacation: null, include: [] };

const MARK = "# webmail ";

const text = (value: string) =>
  `"${value.replaceAll("\0", "").replace(/["\\]/g, "\\$&")}"`;
const list = (values: string[]) => `[${values.map(text).join(", ")}]`;

/** Sieve ignores upper and lower case only for the letters a to z. */
const spellings = (value: string) => {
  if (/^[\x00-\x7f]*$/.test(value)) return [value];
  const lower = value.toLowerCase();
  return [
    ...new Set([
      value,
      lower,
      value.toUpperCase(),
      lower.charAt(0).toUpperCase() + lower.slice(1),
    ]),
  ];
};

function condition(one: Condition): string {
  if (one.field === "newsletter")
    return 'anyof(exists "list-unsubscribe", exists "list-id")';
  if (one.field === "larger")
    return `size :over ${Math.max(1, Math.round(one.megabytes * 1024))}K`;
  const values = list(spellings(one.value.trim()));
  const how = one.test === "is" ? ":is" : ":contains";
  const test = {
    from:
      one.test === "is"
        ? `address :all :is "from" ${values}`
        : `header :contains "from" ${values}`,
    to:
      one.test === "is"
        ? `address :all :is ["to", "cc"] ${values}`
        : `header :contains ["to", "cc"] ${values}`,
    subject: `header ${how} "subject" ${values}`,
    body: `body :text ${how} ${values}`,
  }[one.field];
  return one.test === "not" ? `not ${test}` : test;
}

const isComplete = (one: Condition) =>
  one.field === "newsletter" ||
  (one.field === "larger" ? one.megabytes > 0 : !!one.value.trim());

function ruleText(rule: Rule): string[] {
  const conditions = rule.conditions.filter(isComplete).map(condition);
  // A condition that lost its value must not turn into "every mail".
  if (conditions.length < rule.conditions.length) return [];
  const flags = [
    ...(rule.seen ? ["\\Seen"] : []),
    ...(rule.flagged ? ["\\Flagged"] : []),
  ];
  const actions = [
    ...(flags.length ? [`addflag ${list(flags)};`] : []),
    ...(rule.forward ? [`redirect :copy ${text(rule.forward)};`] : []),
    ...(rule.folder ? [`fileinto :create ${text(rule.folder)};`, "stop;"] : []),
  ];
  if (!actions.length) return [];
  const test = !conditions.length
    ? "true"
    : conditions.length === 1
      ? conditions[0]!
      : `${rule.match === "all" ? "allof" : "anyof"}(${conditions.join(", ")})`;
  return [`if ${test} {`, ...actions.map((action) => `  ${action}`), "}"];
}

/** "+0200", on that day in that place. */
function offset(zone: string, day: string): string {
  try {
    const name = new Intl.DateTimeFormat("en", {
      timeZone: zone,
      timeZoneName: "longOffset",
    })
      .formatToParts(new Date(`${day}T12:00:00Z`))
      .find(({ type }) => type === "timeZoneName")!.value;
    return name.replace("GMT", "").replace(":", "") || "+0000";
  } catch {
    return "+0000";
  }
}

function vacationText(vacation: Vacation, own: string[]): string[] {
  const { from, until, zone, subject } = vacation;
  if (!vacation.on || !vacation.text.trim()) return [];
  const day = (value: string, how: "ge" | "le") =>
    `currentdate :zone ${text(offset(zone, value))} :value "${how}" "date" ${text(value)}`;
  const tests = [
    ...(from ? [day(from, "ge")] : []),
    ...(until ? [day(until, "le")] : []),
    // The server itself never answers mailing lists and other machines.
    'not header :matches ["x-spam", "x-spam-flag", "x-spam-status"] "yes*"',
  ];
  return [
    `if allof(${tests.join(", ")}) {`,
    `  vacation :days 7 :addresses ${list(own)}${subject.trim() ? ` :subject ${text(subject.trim())}` : ""} ${text(vacation.text.trim().replace(/\r?\n/g, "\r\n"))};`,
    "}",
  ];
}

const EXTENSIONS: [string, RegExp][] = [
  ["body", /\bbody :text/],
  ["copy", /\bredirect :copy/],
  ["date", /\bcurrentdate /],
  ["fileinto", /\bfileinto /],
  ["imap4flags", /\baddflag /],
  ["include", /\binclude /],
  ["mailbox", /\bfileinto :create/],
  ["relational", / :value /],
  ["vacation", /\bvacation /],
];

/** `own`: addresses for which the vacation notice answers. */
export function toScript(filters: Filters, own: string[]): string {
  const commands = [
    ...(filters.vacation ? vacationText(filters.vacation, own) : []),
    ...filters.include.map(
      (name) => `include :personal :optional ${text(name)};`,
    ),
    ...filters.rules.filter(({ on }) => on).flatMap(ruleText),
  ].join("\r\n");
  // Words inside of texts must not count, so these are left out first.
  const bare = commands.replace(/"(?:[^"\\]|\\.)*"/gs, '""');
  const needed = EXTENSIONS.filter(([, use]) => use.test(bare));
  return [
    `${MARK}${JSON.stringify(filters)}`,
    "# Written by webmail. It overwrites changes that are made here.",
    ...(needed.length
      ? [`require ${list(needed.map(([name]) => name))};`]
      : []),
    commands,
    "",
  ].join("\r\n");
}

/** The rules from a script, or null if it was not written here. */
export function fromScript(script: string): Filters | null {
  const [first = ""] = script.split(/\r?\n/, 1);
  if (!first.startsWith(MARK)) return null;
  try {
    const found = JSON.parse(first.slice(MARK.length)) as Partial<Filters>;
    if (!Array.isArray(found.rules)) return null;
    return { ...NO_FILTERS, ...found };
  } catch {
    return null;
  }
}

/** Whether the notice answers mails today. */
export function isAway(vacation: Vacation | null, now = new Date()): boolean {
  if (!vacation?.on) return false;
  let today = now.toISOString().slice(0, 10);
  try {
    // Swedish dates look like the ones that are compared here.
    today = now.toLocaleDateString("sv", { timeZone: vacation.zone });
  } catch {
    // An unknown time zone, which is off by a day at most.
  }
  return (
    (!vacation.from || vacation.from <= today) &&
    (!vacation.until || today <= vacation.until)
  );
}
