"use client";

import { useMemo } from "react";

import { useI18n } from "~/i18n";
import { links, sections } from "~/lib/text";

export function TextBody({
  text,
  onMailto,
}: {
  text: string;
  onMailto: (href: string) => void;
}) {
  const { t } = useI18n();
  const parts = useMemo(() => sections(text), [text]);
  const show = (part: string) =>
    links(part).map(({ text, href }, i) =>
      href ? (
        <a
          key={i}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline underline-offset-2"
          onClick={(event) => {
            if (!href.startsWith("mailto:")) return;
            event.preventDefault();
            onMailto(href);
          }}
        >
          {text}
        </a>
      ) : (
        text
      ),
    );
  return (
    <div className="max-w-[68ch] text-base leading-[1.6] wrap-anywhere whitespace-pre-wrap">
      {parts.map((part, i) =>
        part.quoted ? (
          <details key={i} className="my-2">
            <summary
              aria-label={t("reader.quote")}
              title={t("reader.quote")}
              className="bg-secondary text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 inline-block cursor-pointer list-none rounded-md px-2.5 leading-5.5 font-semibold outline-none focus-visible:ring-3 [&::-webkit-details-marker]:hidden"
            >
              •••
            </summary>
            <p className="text-muted-foreground mt-2">{show(part.text)}</p>
          </details>
        ) : (
          <p key={i}>{show(part.text)}</p>
        ),
      )}
    </div>
  );
}
