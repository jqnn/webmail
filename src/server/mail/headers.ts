import "server-only";

import type {
  FetchMessageObject,
  FetchQueryObject,
  MessageAddressObject,
} from "imapflow";

import type { Person } from "~/lib/mail";
import { partsOf } from "~/lib/structure";
import { threadKey } from "~/lib/thread";

/** What the lists need to know about a mail. */
export const headerQuery: FetchQueryObject = {
  uid: true,
  flags: true,
  envelope: true,
  internalDate: true,
  bodyStructure: true,
  headers: ["references"],
};

/** Mails are written by strangers: no control characters, no endless lines. */
export const clean = (text: string | undefined, max = 500) =>
  (text ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .slice(0, max);

export const people = (list: MessageAddressObject[] | undefined): Person[] =>
  (list ?? [])
    .filter(({ address }) => address)
    .map(({ name, address }) => ({
      name: clean(name, 200),
      address: clean(address, 320),
    }));

/** One header from the raw block, with its lines joined again. */
export function header(raw: Buffer | undefined, name: string): string {
  const lines = (raw?.toString("latin1") ?? "").replace(/\r?\n[ \t]+/g, " ");
  return (
    new RegExp(`^${name}:[ \\t]*(.*)$`, "im").exec(lines)?.[1]?.trim() ?? ""
  );
}

const time = (value: Date | string | undefined) => {
  const at = new Date(value ?? NaN);
  return isNaN(at.getTime()) ? null : at;
};

export function toRecord(message: FetchMessageObject) {
  const { envelope = {}, flags = new Set<string>(), uid } = message;
  const from = people(envelope.from)[0] ??
    people(envelope.sender)[0] ?? { name: "", address: "" };
  // The sheer number of recipients of some lists would slow everything down.
  const recipients = people([
    ...(envelope.to ?? []),
    ...(envelope.cc ?? []),
  ]).slice(0, 50);
  const subject = clean(envelope.subject);
  const messageId = clean(envelope.messageId) || `<${uid}@unknown>`;
  return {
    uid,
    messageId,
    threadKey: threadKey({
      messageId,
      inReplyTo: envelope.inReplyTo,
      references: header(message.headers, "references"),
    }).slice(0, 500),
    subject,
    fromName: from.name,
    fromAddress: from.address.toLowerCase(),
    recipients: JSON.stringify(
      recipients.map(({ name, address }) => ({
        name,
        address: address.toLowerCase(),
      })),
    ),
    haystack: [subject, from, ...recipients]
      .map((part) =>
        typeof part === "string" ? part : `${part.name} ${part.address}`,
      )
      .join("\n")
      .toLowerCase(),
    // When it arrived. The date in the mail itself can be anything.
    date: time(message.internalDate) ?? time(envelope.date) ?? new Date(0),
    seen: flags.has("\\Seen"),
    flagged: flags.has("\\Flagged"),
    answered: flags.has("\\Answered"),
    attachment: partsOf(message.bodyStructure).attachments.length > 0,
  };
}
export type MailRecord = ReturnType<typeof toRecord>;
