/**
 * Formatted text as the editor stores it (ProseMirror), and what is sent of it:
 * always plain text, and HTML only if there is any formatting.
 */
export type RichNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
};
export type Rich = RichNode & { type: "doc" };

/** Every line is a paragraph of its own, without space in between. */
export const fromText = (text: string): Rich => ({
  type: "doc",
  content: text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) =>
      line
        ? { type: "paragraph", content: [{ type: "text", text: line }] }
        : { type: "paragraph" },
    ),
});

export const joined = (...parts: Rich[]): Rich => ({
  type: "doc",
  content: parts.flatMap(({ content = [] }) => content),
});

/** Signatures from before there was any formatting are plain text. */
export function parseRich(stored: string): Rich {
  if (stored.startsWith('{"type":"doc"'))
    try {
      return JSON.parse(stored) as Rich;
    } catch {
      // Then it is a text that only looks like it.
    }
  return fromText(stored);
}

const hrefOf = (node: RichNode) => {
  const href = node.marks?.find(({ type }) => type === "link")?.attrs?.href;
  return typeof href === "string" ? href : null;
};

const bare = (address: string) =>
  address.replace(/^(?:https?:\/\/|mailto:|tel:)/i, "").replace(/\/$/, "");

/** Neighbouring pieces of the same link belong together. */
function pieces(nodes: RichNode[] = []) {
  const found: { href: string | null; nodes: RichNode[] }[] = [];
  for (const node of nodes) {
    const href = hrefOf(node);
    const last = found.at(-1);
    if (last?.href === href) last.nodes.push(node);
    else found.push({ href, nodes: [node] });
  }
  return found;
}

const plainOf = (nodes: RichNode[]) =>
  nodes
    .map((node) => (node.type === "hardBreak" ? "\n" : (node.text ?? "")))
    .join("");

/** Whether nothing would be lost if only the text was sent. */
export const isPlain = (node: RichNode): boolean =>
  ["doc", "paragraph", "text", "hardBreak"].includes(node.type) &&
  !node.marks?.some(({ type }) => type !== "link") &&
  pieces(node.content).every(
    ({ href, nodes }) => !href || bare(href) === bare(plainOf(nodes)),
  ) &&
  (node.content ?? []).every(isPlain);

function lines(node: RichNode): string[] {
  const { content = [] } = node;
  switch (node.type) {
    case "bulletList":
    case "orderedList": {
      const start = Number(node.attrs?.start ?? 1);
      return content.flatMap((item, i) => {
        const sign = node.type === "bulletList" ? "- " : `${start + i}. `;
        return (item.content ?? [])
          .flatMap(lines)
          .map((line, n) => (n ? " ".repeat(sign.length) : sign) + line);
      });
    }
    case "blockquote":
      return content
        .flatMap(lines)
        .map((line) => (line.startsWith(">") ? `>${line}` : `> ${line}`))
        .map((line) => line.trimEnd());
    case "doc":
      return content.flatMap(lines);
    default: {
      const text = pieces(content)
        .map(({ href, nodes }) => {
          const shown = plainOf(nodes);
          return href && bare(href) !== bare(shown)
            ? `${shown} <${href.replace(/^mailto:/i, "")}>`
            : shown;
        })
        .join("")
        .replaceAll("\u00a0", " ");
      // The sign for "a signature follows" ends with a space.
      return text === "--" ? ["-- "] : text.split("\n");
    }
  }
}
export const toText = (doc: Rich) => lines(doc).join("\n");

const escaped = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** Otherwise HTML would turn several spaces into one. */
const withSpaces = (html: string) =>
  html.replace(/^ | $| (?= )/g, "&nbsp;").replaceAll("\t", "&nbsp;".repeat(4));

const TAGS: Record<string, string> = {
  bold: "strong",
  italic: "em",
  underline: "u",
  strike: "s",
};
// In the mail itself, because many programs ignore style sheets.
const QUOTE = "margin:0.5em 0;padding-left:0.9em;border-left:2px solid #c9c5d1";
const HEADINGS: Record<number, string> = {
  1: "1.5em",
  2: "1.25em",
  3: "1.1em",
};

const inline = (nodes: RichNode[] = []) =>
  pieces(nodes)
    .map(({ href, nodes }) => {
      const html = nodes
        .map((node) =>
          node.type === "hardBreak"
            ? "<br>"
            : (node.marks ?? [])
                .map(({ type }) => TAGS[type])
                .filter((tag) => tag !== undefined)
                .reduce(
                  (inner, tag) => `<${tag}>${inner}</${tag}>`,
                  escaped(node.text ?? ""),
                ),
        )
        .join("");
      return href && /^(?:https?|mailto|tel):/i.test(href)
        ? `<a href="${escaped(href)}">${html}</a>`
        : html;
    })
    .join("");

function html(node: RichNode): string {
  const inside = () => (node.content ?? []).map(html).join("");
  const text = () => withSpaces(inline(node.content)) || "<br>";
  switch (node.type) {
    case "doc":
      return inside();
    case "bulletList":
      return `<ul style="margin:0.5em 0;padding-left:1.8em">${inside()}</ul>`;
    case "orderedList": {
      const start = Number(node.attrs?.start ?? 1);
      return `<ol${start === 1 ? "" : ` start="${start}"`} style="margin:0.5em 0;padding-left:1.8em">${inside()}</ol>`;
    }
    case "listItem":
      return `<li>${inside()}</li>`;
    case "blockquote":
      return `<blockquote style="${QUOTE}">${inside()}</blockquote>`;
    case "heading": {
      const level = Number(node.attrs?.level ?? 2);
      return `<h${level} style="margin:0.6em 0 0.2em;font-size:${HEADINGS[level] ?? "1.1em"}">${text()}</h${level}>`;
    }
    default:
      return `<p style="margin:0">${text()}</p>`;
  }
}

/** Plain text as HTML. */
export const toHtmlLines = (text: string) => html(fromText(text));

/** Marks the quoted mail, so that a draft can be taken apart again. */
export const QUOTE_CLASS = "webmail_quote";
/** Other programs fold a quote with this class. */
const FOLDED = "gmail_quote";

/** What stands above a quoted mail, and the mail itself as HTML. */
export const quoteHtml = (intro: string, original: string, folded: boolean) =>
  `<div class="${folded ? `${FOLDED} ` : ""}${QUOTE_CLASS}">${toHtmlLines(intro)}${
    folded
      ? `<blockquote type="cite" style="${QUOTE}">${original}</blockquote>`
      : `<br>${original}`
  }</div>`;

/** The complete HTML of a mail with what is quoted below it. */
export const toHtml = (doc: Rich, quote: string | null) =>
  `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><div style="font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5">${html(doc)}</div>${quote ? `<br>${quote}` : ""}</body></html>`;
