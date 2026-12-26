"use client";

import DOMPurify from "dompurify";
import { useTheme } from "next-themes";
import { useMemo, useRef, useState } from "react";

import { useI18n } from "~/i18n";
import { cleanHtml, isDesigned } from "~/lib/html";

/** Fonts are only known to the page itself. The frame gets their rules. */
function fontRules() {
  const rules: string[] = [];
  for (const sheet of document.styleSheets)
    try {
      for (const rule of sheet.cssRules)
        if (rule instanceof CSSFontFaceRule)
          rules.push(
            rule.cssText.replace(
              /url\("?([^")]+)"?\)/g,
              (_, url: string) =>
                `url("${new URL(url, sheet.href ?? location.href).href}")`,
            ),
          );
    } catch {
      // Style sheets of browser extensions must not be read.
    }
  return rules.join("");
}

const value = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/**
 * HTML from a stranger. Three layers keep it away from the webmail: it is
 * cleaned, it lies in a frame that runs no scripts, and rules inside this frame
 * forbid everything that is not part of the mail. Images from the internet are
 * only loaded when `images` is set.
 */
export function HtmlBody({
  html,
  images,
  fileUrl,
  onMailto,
}: {
  html: string;
  images: boolean;
  /** Address of an image inside the mail, by its Content-ID. */
  fileUrl: (cid: string) => string | null;
  onMailto: (href: string) => void;
}) {
  const { t } = useI18n();
  const { resolvedTheme } = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(120);

  const content = useMemo(
    () =>
      cleanHtml(DOMPurify, html, { fileUrl, images, quote: t("reader.quote") }),
    [html, fileUrl, images, t],
  );
  const designed = useMemo(() => isDesigned(html), [html]);
  const source = useMemo(() => {
    // Designed for white paper, so it also gets that in the dark.
    const paper = designed || resolvedTheme !== "dark";
    const policy = [
      "default-src 'none'",
      `img-src ${location.origin} data:${images ? " https: http:" : ""}`,
      "style-src 'unsafe-inline'",
      `font-src ${location.origin} data:`,
    ].join("; ");
    const [color, link, muted] = paper
      ? ["#1d1a24", "#0b5c7a", "#696474"]
      : [
          value("--foreground"),
          value("--primary"),
          value("--muted-foreground"),
        ];
    return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<base target="_blank"><style>${fontRules()}
html{color-scheme:${paper ? "light" : "dark"};background:${paper && designed ? "#fff" : "transparent"}}
body{margin:0;padding:${designed ? "16px" : "0"};color:${color};font:16px/1.6 ${value("--font-schibsted")},system-ui,sans-serif;overflow-wrap:anywhere}
img{max-width:100%;height:auto}img:not([src]){display:none}a{color:${link}}
pre{white-space:pre-wrap}table{overflow-wrap:normal}
body>:first-child,body>div:first-child>p:first-child{margin-top:0}
blockquote{margin:.6em 0;padding-left:14px;border-left:2px solid ${paper ? "#d5d2db" : value("--input")};color:${muted}}
details.quote>summary{display:inline-block;cursor:pointer;list-style:none;margin:8px 0;padding:0 10px;border-radius:7px;font:600 15px/22px system-ui;background:${paper ? "#f3f1f6" : value("--secondary")};color:${muted}}
details.quote>summary::-webkit-details-marker{display:none}
</style>${content.head}<style>html{overflow-y:hidden!important}html,body{height:auto!important;min-height:0!important;max-height:none!important}body{display:flow-root!important}</style></head><body>${content.body}</body></html>`;
  }, [content, designed, images, resolvedTheme]);

  const prepare = () => {
    const inside = frame.current?.contentDocument;
    if (!inside?.body) return;
    const measure = () => {
      const { body, documentElement: root } = inside;
      body.style.zoom = "";
      // Newsletters are often 600 pixels wide, phones are not.
      const wide = root.scrollWidth / root.clientWidth;
      if (wide > 1.02) body.style.zoom = `${Math.max(0.45, 1 / wide)}`;
      setHeight(Math.ceil(body.getBoundingClientRect().height) + 2);
    };
    measure();
    new ResizeObserver(measure).observe(inside.body);
    // Images arrive later and change the height.
    inside.addEventListener("load", measure, true);
    inside.addEventListener("toggle", measure, true);
    inside.addEventListener("click", (event) => {
      const link = (event.target as Element).closest?.("a[href]");
      const href = link?.getAttribute("href") ?? "";
      if (!/^mailto:/i.test(href)) return;
      event.preventDefault();
      onMailto(href);
    });
    // The shortcuts also work after clicking into the mail.
    inside.addEventListener("keydown", (event) => {
      const copy = new KeyboardEvent("keydown", event);
      if (!document.body.dispatchEvent(copy)) event.preventDefault();
    });
  };

  return (
    <iframe
      ref={frame}
      title={t("reader.frame")}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      srcDoc={source}
      onLoad={prepare}
      className={`block w-full ${designed ? "rounded-lg dark:my-1" : ""}`}
      style={{ height }}
    />
  );
}
