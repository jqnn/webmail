import type { DOMPurify } from "dompurify";

import { quoted } from "./reply";
import { QUOTE_CLASS } from "./rich";

/** Whether a mail brings colours or a layout that expect white paper. */
export const isDesigned = (html: string) =>
  /<table|<style|bgcolor|background(-color)?\s*:|[\s;"']color\s*[:=]/i.test(
    html,
  );

/** Whether a mail wants to load something from the internet. */
export const hasRemoteImages = (html: string) =>
  /<(?:img|source|input)\b[^>]*\ssrc(?:set)?\s*=\s*["']?\s*(?:https?:)?\/\//i.test(
    html,
  ) ||
  /\sbackground\s*=\s*["']?\s*(?:https?:)?\/\//i.test(html) ||
  /url\(\s*["']?(?:&quot;)?\s*(?:https?:)?\/\//i.test(html);

/** How programs mark the quoted mail below an answer. */
const QUOTES = [
  "blockquote[type=cite]",
  ".gmail_quote",
  ".protonmail_quote",
  ".moz-cite-prefix + blockquote",
  "#appendonsend ~ *",
  "#divRplyFwdMsg",
  "#divRplyFwdMsg ~ *",
].join(",");

/** Mails also contain incomplete percent signs. */
const decoded = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

const withoutVh = (css: string) =>
  css.replace(/(?<![\w.-])[\d.]+[sld]?vh\b/gi, "auto");

// cid: refers to an image inside the mail.
const ADDRESSES = /^(?:https?:|mailto:|tel:|cid:|data:image\/|#)/i;
const FORBIDDEN = {
  FORBID_TAGS: [
    "form",
    "input",
    "button",
    "select",
    "textarea",
    "video",
    "audio",
    "source",
    "track",
    "dialog",
    "map",
    "area",
  ],
  FORBID_ATTR: ["srcset", "ping", "autofocus", "popover", "tabindex"],
};

/** Leaves only what is needed to read a mail. */
export function cleanHtml(
  purify: DOMPurify,
  html: string,
  {
    fileUrl,
    images,
    quote,
  }: {
    /** Address of an image inside the mail. */
    fileUrl: (cid: string) => string | null;
    /** Whether images from the internet may be loaded. */
    images: boolean;
    quote: string;
  },
): { head: string; body: string } {
  const root = purify.sanitize(html, {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    USE_PROFILES: { html: true },
    ADD_TAGS: ["style"],
    ADD_ATTR: ["target", "background", "bgcolor"],
    ALLOWED_URI_REGEXP: ADDRESSES,
    ...FORBIDDEN,
  });
  if (!root) return { head: "", body: "" };
  const document = root.ownerDocument;

  for (const image of root.querySelectorAll("img")) {
    const src = image.getAttribute("src") ?? "";
    // The rules of the frame block it anyway. This way the description takes
    // its place instead of the symbol for a broken image.
    if (!images && /^https?:/i.test(src)) {
      const alt = document.createElement("span");
      alt.textContent = image.getAttribute("alt");
      image.replaceWith(alt);
      continue;
    }
    const cid = /^cid:(.+)$/i.exec(src)?.[1];
    if (cid) {
      const url = fileUrl(decoded(cid));
      if (url) image.setAttribute("src", url);
      else image.removeAttribute("src");
    }
    image.setAttribute("referrerpolicy", "no-referrer");
  }
  for (const link of root.querySelectorAll("a")) {
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
    // The real target, because the text of the link may claim something else.
    const href = link.getAttribute("href");
    if (href) link.setAttribute("title", href);
  }

  // The frame is as high as its content. Content that is as high as the frame
  // would make both grow without end.
  for (const node of root.querySelectorAll("[style]"))
    node.setAttribute("style", withoutVh(node.getAttribute("style") ?? ""));
  for (const style of root.querySelectorAll("style"))
    style.textContent = withoutVh(style.textContent ?? "");

  const body = root.querySelector("body") ?? root;
  const quotes = [...root.querySelectorAll(QUOTES)].filter(
    (node) => !node.parentElement?.closest(QUOTES),
  );
  const quoted = quotes.reduce(
    (sum, node) => sum + (node.textContent?.trim().length ?? 0),
    0,
  );
  // A mail that is nothing but a quote is shown.
  if ((body.textContent?.trim().length ?? 0) > quoted + 1) {
    let open: HTMLDetailsElement | null = null;
    for (const node of quotes) {
      if (open?.nextElementSibling !== node) {
        open = document.createElement("details");
        open.className = "quote";
        const summary = document.createElement("summary");
        summary.textContent = "•••";
        summary.title = quote;
        summary.setAttribute("aria-label", quote);
        open.append(summary);
        node.before(open);
      }
      open.append(node);
    }
  }
  return {
    head: [...root.querySelectorAll("head style")]
      .map((style) => style.outerHTML)
      .join(""),
    body: body.innerHTML,
  };
}

/** Names of images are put into headers and addresses as they are. */
export const safeCid = (cid: string) =>
  cid.replace(/^<|>$/g, "").replace(/[^\w.@+-]/g, "_");

/**
 * Writes the rules of the style sheets into the elements they are meant for.
 * Rules for certain screens are left out.
 */
function inlineStyles(root: Element) {
  const found = new Map<Element, string[]>();
  for (const style of root.querySelectorAll("style")) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(style.textContent ?? "");
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSStyleRule) || !rule.style.length) continue;
      try {
        for (const node of root.querySelectorAll(rule.selectorText))
          found.set(node, [...(found.get(node) ?? []), rule.style.cssText]);
      } catch {
        // Selectors for one program only.
      }
    }
    style.remove();
  }
  for (const [node, rules] of found)
    node.setAttribute(
      "style",
      [...rules, node.getAttribute("style") ?? ""].join(" ").trim(),
    );
}

/**
 * An HTML mail as it is quoted in an answer. It must not bring a style sheet,
 * because that would also change the text that is written above.
 */
export function quotable(
  purify: DOMPurify,
  html: string,
): { html: string; cids: string[] } {
  const root = purify.sanitize(html, {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    USE_PROFILES: { html: true },
    ADD_TAGS: ["style"],
    ADD_ATTR: ["background", "bgcolor"],
    ALLOWED_URI_REGEXP: ADDRESSES,
    ...FORBIDDEN,
  });
  const cids: string[] = [];
  if (!root) return { html: "", cids };
  inlineStyles(root);
  for (const image of root.querySelectorAll("img")) {
    const cid = /^cid:(.+)$/i.exec(image.getAttribute("src") ?? "")?.[1];
    if (!cid) continue;
    cids.push(decoded(cid));
    image.setAttribute("src", `cid:${safeCid(decoded(cid))}`);
  }
  const body = root.querySelector("body") ?? root;
  const look = [
    body.getAttribute("bgcolor") &&
      `background-color: ${body.getAttribute("bgcolor")};`,
    body.getAttribute("style"),
  ]
    .filter(Boolean)
    .join(" ");
  if (!look) return { html: body.innerHTML, cids };
  const box = root.ownerDocument.createElement("div");
  box.setAttribute("style", look);
  box.innerHTML = body.innerHTML;
  return { html: box.outerHTML, cids };
}

/**
 * Takes a draft apart again: what was written, and the quoted mail below it,
 * see quoteHtml in rich.ts.
 */
export function splitDraft(
  purify: DOMPurify,
  html: string,
): { written: string; quote: string | null } {
  const template = document.createElement("template");
  template.innerHTML = quotable(purify, html).html;
  const quote = [
    ...template.content.querySelectorAll(`.${QUOTE_CLASS}`),
  ].findLast(
    // Mails that were forwarded several times contain it more than once.
    (node) => !node.parentElement?.closest(`blockquote, .${QUOTE_CLASS}`),
  );
  if (!quote) return { written: template.innerHTML, quote: null };
  // The empty line in front of it is not part of the text.
  if (quote.previousSibling?.nodeName === "BR") quote.previousSibling.remove();
  quote.remove();
  return { written: template.innerHTML, quote: quote.outerHTML };
}

/** The quote of a draft as plain text: what stands above it, then the mail. */
export function quoteText(purify: DOMPurify, html: string): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  const cited = template.content.querySelector(
    `.${QUOTE_CLASS} > blockquote[type=cite]`,
  );
  if (!cited) return htmlToText(purify, html);
  cited.remove();
  return `${htmlToText(purify, template.innerHTML)}\n\n${quoted(htmlToText(purify, cited.innerHTML))}`;
}

/** Readable text of an HTML mail, for quoting it in an answer. */
export function htmlToText(purify: DOMPurify, html: string): string {
  const root = purify.sanitize(html, {
    RETURN_DOM: true,
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style", "title"],
  });
  if (!root) return "";
  const BLOCK =
    /^(P|DIV|TR|LI|UL|OL|H[1-6]|TABLE|BLOCKQUOTE|PRE|HR|SECTION|ARTICLE|HEADER|FOOTER)$/;
  let text = "";
  const visit = (node: Node) => {
    if (node.nodeType === 3) {
      text += (node.textContent ?? "").replace(/[\s\u00a0]+/g, " ");
      return;
    }
    const name = node.nodeName;
    if (name === "BR") {
      text += "\n";
      return;
    }
    const block = BLOCK.test(name);
    if (block && !text.endsWith("\n")) text += "\n";
    if (name === "LI") text += "- ";
    node.childNodes.forEach(visit);
    if (block && !text.endsWith("\n")) text += "\n";
    if (/^(P|H[1-6])$/.test(name) && !text.endsWith("\n\n")) text += "\n";
    if (name === "TD") text += " ";
  };
  visit(root);
  return text
    .replace(/[ \t]+$/gm, "")
    .replace(/^ +/gm, "")
    .replace(/[\u200b-\u200f\u034f\ufeff\u00ad]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
