/** Text of a mail, divided into what is new and what is only quoted. */
export type Section = { quoted: boolean; text: string };

/** "On … wrote:" above a quote. */
const INTRO = /(?:wrote|schrieb|écrit|escribió|scritto)(?:\s.*)?:\s*$/i;
/** The same, broken into two lines. */
const LONG_INTRO =
  /^(?:On|Am|Le|El|Il)\s.*(?:wrote|schrieb|écrit|escribió|scritto)(?:\s.*)?:\s*$/i;

/**
 * Splits off quotes that stand at the end or between answers. If a mail
 * consists of nothing else, it is all shown.
 */
export function sections(text: string): Section[] {
  const lines = text.replace(/\r\n?/g, "\n").trimEnd().split("\n");
  const quote = lines.map((line) => line.startsWith(">"));
  // Empty lines inside a quote and the introduction above belong to it.
  for (let i = 0; i < lines.length; i++) {
    if (!quote[i] || quote[i - 1]) continue;
    let above = i - 1;
    while (above >= 0 && !lines[above]!.trim()) above--;
    if (above < 0 || quote[above]) {
      for (let j = above + 1; j < i; j++) quote[j] = true;
      continue;
    }
    const both = `${lines[above - 1] ?? ""} ${lines[above]}`;
    const start = LONG_INTRO.test(both)
      ? above - 1
      : INTRO.test(lines[above]!)
        ? above
        : null;
    if (start !== null) for (let j = start; j < i; j++) quote[j] = true;
  }
  const found: Section[] = [];
  lines.forEach((line, i) => {
    const last = found.at(-1);
    if (last && last.quoted === quote[i]) last.text += `\n${line}`;
    else found.push({ quoted: quote[i]!, text: line });
  });
  const filled = found
    .map((s) => ({ ...s, text: s.text.replace(/^\n+|\s+$/g, "") }))
    .filter((s) => s.text.trim());
  return filled.some((s) => !s.quoted)
    ? filled
    : [{ quoted: false, text: text.trim() }];
}

export type Piece = { text: string; href?: string };

const LINK =
  /\b(?:https?:\/\/|www\.)[^\s<>"']+|\b[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b/gi;

/** Finds web and mail addresses in plain text. */
export function links(text: string): Piece[] {
  const pieces: Piece[] = [];
  let at = 0;
  for (const match of text.matchAll(LINK)) {
    let found = match[0];
    // The full stop belongs to the sentence, a bracket only if it was opened.
    found = found.replace(/[.,;:!?*_]+$/, "");
    while (
      found.endsWith(")") &&
      found.split(")").length > found.split("(").length
    )
      found = found.slice(0, -1).replace(/[.,;:!?]+$/, "");
    if (match.index > at) pieces.push({ text: text.slice(at, match.index) });
    const href = /^https?:/i.test(found)
      ? found
      : /^www\./i.test(found)
        ? `https://${found}`
        : `mailto:${found}`;
    pieces.push({ text: found, href });
    at = match.index + found.length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at) });
  return pieces;
}
