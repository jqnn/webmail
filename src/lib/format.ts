const DAY = 86_400_000;

export type Age = "today" | "yesterday" | "week" | "older";

const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);

/** Heading under which a mail stands in the list. */
export function ageOf(time: number, now = Date.now()): Age {
  // Rounded, because days are 23 or 25 hours long twice a year.
  const days = Math.round((midnight(now) - midnight(time)) / DAY);
  return days <= 0
    ? "today"
    : days === 1
      ? "yesterday"
      : days < 7
        ? "week"
        : "older";
}

function build(locale: string) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, options);
  // 09:42 but 9:42 AM.
  const hour = locale.startsWith("en") ? "numeric" : "2-digit";
  const time = format({ hour, minute: "2-digit" });
  const day = format({ day: "numeric", month: "short" });
  const date = format({ day: "2-digit", month: "2-digit", year: "numeric" });
  const dayTime = format({
    weekday: "short",
    day: "numeric",
    month: "short",
    hour,
    minute: "2-digit",
  });
  const full = format({ dateStyle: "full", timeStyle: "short" });
  const lists = new Intl.ListFormat(locale, { type: "conjunction" });
  const sizes = (["byte", "kilobyte", "megabyte", "gigabyte"] as const).map(
    (unit) =>
      new Intl.NumberFormat(locale, {
        style: "unit",
        unit,
        unitDisplay: "short",
        maximumFractionDigits: unit === "byte" || unit === "kilobyte" ? 0 : 1,
      }),
  );
  const thisYear = (at: number, now: number) =>
    new Date(at).getFullYear() === new Date(now).getFullYear();
  return {
    /** As short as possible, for lists. */
    listTime: (at: number, now = Date.now()) => {
      const age = ageOf(at, now);
      return (
        age === "today" || age === "yesterday"
          ? time
          : thisYear(at, now) || now - at < 180 * DAY
            ? day
            : date
      ).format(at);
    },
    mailTime: (at: number, now = Date.now()) =>
      thisYear(at, now) || now - at < 180 * DAY
        ? dayTime.format(at)
        : `${date.format(at)}, ${time.format(at)}`,
    fullTime: (at: number) => full.format(at),
    listing: (items: string[]) => lists.format(items),
    /** Counted like the mail server does it, where 2G are 2 × 1024³ bytes. */
    bytes: (size: number) => {
      const step = Math.min(
        3,
        size < 1 ? 0 : Math.floor(Math.log(size) / Math.log(1024)),
      );
      return sizes[step]!.format(size / 1024 ** step);
    },
    byName: new Intl.Collator(locale, { numeric: true }).compare,
  };
}

const built = new Map<string, ReturnType<typeof build>>();

/** Date, time, sizes and lists in one language. Available through `useI18n`. */
export function formats(locale: string) {
  const known = built.get(locale) ?? build(locale);
  built.set(locale, known);
  return known;
}
