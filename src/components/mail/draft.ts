import DOMPurify from "dompurify";

import type { I18n } from "~/i18n";
import { parsePeople } from "~/lib/address";
import { htmlToText, quotable, quoteText, splitDraft } from "~/lib/html";
import { personText, type Body, type Head, type Person } from "~/lib/mail";
import {
  forwardSubject,
  quoted,
  replyFrom,
  replyHeaders,
  replyRecipients,
  replySubject,
} from "~/lib/reply";
import {
  fromText,
  isPlain,
  joined,
  parseRich,
  quoteHtml,
  toHtml,
  toHtmlLines,
  toText,
  type Rich,
} from "~/lib/rich";
import type { RouterOutputs } from "~/trpc/react";
import type { ReplyMode } from "./reader";
import { fromHtml } from "./rich-text-lazy";

export type Upload = RouterOutputs["compose"]["adopt"][number];
type Account = RouterOutputs["account"]["get"];

/** A mail that is being written. */
export type Draft = {
  kind: "new" | "reply" | "forward" | "draft";
  from: string;
  to: Person[];
  cc: Person[];
  bcc: Person[];
  subject: string;
  text: Rich;
  /** Stands below the text, but only as a note until it is edited. */
  quote: { text: string; html: string | null } | null;
  attachments: Upload[];
  inReplyTo?: string;
  references: string[];
  /** Number of the last saved version in the drafts folder. */
  draft?: number;
  /** Attachments of another mail that should come along. */
  adopt?: { folder: string; uid: number; files: Body["attachments"] };
};

/** Empty lines to write in, and the signature below them. */
const ending = ({ signature }: Account): Rich => {
  const signed = parseRich(signature);
  return toText(signed).trim()
    ? joined(fromText("\n\n-- "), signed)
    : fromText("");
};

export const emptyDraft = (account: Account): Draft => ({
  kind: "new",
  from: account.email,
  to: [],
  cc: [],
  bcc: [],
  subject: "",
  text: ending(account),
  quote: null,
  attachments: [],
  references: [],
});

/** "mailto:ruth@a.example?subject=Fotos" */
export function mailtoDraft(href: string, account: Account): Draft {
  const url = new URL(href);
  const get = (name: string) => url.searchParams.get(name) ?? "";
  const decode = (text: string) => {
    try {
      return decodeURIComponent(text);
    } catch {
      return text;
    }
  };
  return {
    ...emptyDraft(account),
    to: parsePeople([decode(url.pathname), get("to")].join(",")).people,
    cc: parsePeople(get("cc")).people,
    subject: get("subject"),
    text: get("body")
      ? joined(fromText(get("body")), ending(account))
      : ending(account),
  };
}

export function answerDraft(
  head: Head,
  body: Body,
  mode: ReplyMode,
  account: Account,
  { t, mailTime }: I18n,
): Draft {
  const mail = { ...body, subject: head.subject };
  const original =
    body.text ?? (body.html ? htmlToText(DOMPurify, body.html) : "");
  const quote = (intro: string, text: string, folded: boolean) => {
    if (!body.html?.trim()) return { quote: { text, html: null }, images: [] };
    const { html, cids } = quotable(DOMPurify, body.html);
    return {
      quote: { text, html: quoteHtml(intro, html, folded) },
      images: body.inline.filter(({ cid }) => cids.includes(cid)),
    };
  };
  /** Files of the original that should come along. */
  const adopt = (files: Body["attachments"]) =>
    files.length ? { folder: head.folder, uid: head.uid, files } : undefined;
  const date = mailTime(head.date);
  const from = replyFrom(mail, account.addresses) ?? account.email;
  if (mode === "forward") {
    const intro = [
      `---------- ${t("compose.forwardIntro")} ----------`,
      t("compose.forwardFrom", { name: full(body.from) }),
      t("compose.forwardDate", { date }),
      t("compose.forwardSubject", { subject: head.subject }),
      t("compose.forwardTo", { names: body.to.map(full).join(", ") }),
    ].join("\n");
    const { quote: below, images } = quote(
      intro,
      `${intro}\n\n${original.trimEnd()}`,
      false,
    );
    return {
      ...emptyDraft(account),
      kind: "forward",
      from,
      subject: forwardSubject(head.subject),
      quote: below,
      adopt: adopt([...body.attachments, ...images]),
    };
  }
  const intro = t("compose.intro", { date, name: personText(body.from) });
  const { quote: below, images } = quote(
    intro,
    `${intro}\n\n${quoted(original)}`,
    true,
  );
  return {
    ...emptyDraft(account),
    kind: "reply",
    from,
    ...replyRecipients(mail, account.addresses, mode === "all"),
    subject: replySubject(head.subject),
    quote: below,
    adopt: adopt(images),
    ...(mail.messageId ? replyHeaders(mail) : {}),
  };
}
const full = ({ name, address }: Person) =>
  name ? `${name} <${address}>` : address;

/** A saved draft, even if it was started in another program. */
export async function openedDraft({
  text,
  html,
  ...found
}: RouterOutputs["compose"]["openDraft"]): Promise<Draft> {
  const draft = { kind: "draft" as const, ...found };
  if (!html?.trim()) return { ...draft, text: fromText(text), quote: null };
  const { written, quote } = splitDraft(DOMPurify, html);
  return {
    ...draft,
    text: await fromHtml(written),
    quote: quote ? { html: quote, text: quoteText(DOMPurify, quote) } : null,
  };
}

/** Images that are not attachments, because the quoted mail shows them. */
export const isInside = ({ cid }: Upload, { quote }: Pick<Draft, "quote">) =>
  !!cid && !!quote?.html?.includes(`"cid:${cid}"`);

/** Without the quote, its images have no place any more. */
export const withoutQuote = (draft: Draft): Partial<Draft> => ({
  quote: null,
  attachments: draft.attachments.filter((file) => !isInside(file, draft)),
});

/** What the server gets to know: the text with everything below it. */
export const toLetter = (draft: Draft) => ({
  from: draft.from,
  to: draft.to,
  cc: draft.cc,
  bcc: draft.bcc,
  subject: draft.subject.trim(),
  text: `${[toText(draft.text).trimEnd(), draft.quote?.text].filter(Boolean).join("\n\n")}\n`,
  // A mail without any formatting stays plain text for everyone.
  html:
    draft.quote?.html || !isPlain(draft.text)
      ? toHtml(
          draft.text,
          draft.quote && (draft.quote.html ?? plainQuote(draft.quote.text)),
        )
      : null,
  attachments: draft.attachments.map(({ id }) => id),
  inReplyTo: draft.inReplyTo,
  references: draft.references,
  draft: draft.draft,
});

const plainQuote = (text: string) => `<div>${toHtmlLines(text)}</div>`;

/** Whether there is anything that would be worth keeping. */
export const isBlank = (draft: Draft, account: Account | undefined) =>
  !draft.to.length &&
  !draft.cc.length &&
  !draft.bcc.length &&
  !draft.subject.trim() &&
  !draft.quote &&
  !draft.attachments.length &&
  toText(draft.text).trim() === (account ? toText(ending(account)).trim() : "");

/** Whether the text speaks of an attachment. The signature does not count. */
export const mentionsAttachment = (text: Rich) =>
  /\b(anbei|anhang|anhänge|angehängt|angefügt|attached|attachments?|enclosed)\b/i.test(
    toText(text).split("\n-- \n")[0]!,
  );
