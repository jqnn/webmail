import { isOwn, type Person } from "./mail";

type Original = {
  from: Person;
  replyTo: Person[];
  to: Person[];
  cc: Person[];
  subject: string;
  messageId: string;
  references: string[];
};

const PREFIX = /^\s*(?:(?:re|aw|antw|fwd?|wg)\s*(?:\[\d+\])?\s*:\s*)+/i;

/** The subject without "Re:" and the like. */
export const bareSubject = (subject: string) => subject.replace(PREFIX, "");
export const replySubject = (subject: string) =>
  `Re: ${bareSubject(subject)}`.trim();
export const forwardSubject = (subject: string) =>
  `Fwd: ${bareSubject(subject)}`.trim();

const unique = (people: Person[], except: string[]) => {
  const seen = new Set(except.map((address) => address.toLowerCase()));
  return people.filter(({ address }) => {
    const key = address.toLowerCase();
    return !seen.has(key) && seen.add(key);
  });
};

/** Who a reply goes to. A reply to an own mail goes to its recipients again. */
export function replyRecipients(
  mail: Original,
  own: string[],
  all: boolean,
): { to: Person[]; cc: Person[] } {
  const mine = isOwn(mail.from.address, own);
  const to = unique(
    mine ? mail.to : mail.replyTo.length ? mail.replyTo : [mail.from],
    [],
  );
  if (!all) return { to, cc: [] };
  const others = [...(mine ? [] : mail.to), ...mail.cc].filter(
    ({ address }) => !isOwn(address, own),
  );
  return {
    to,
    cc: unique(
      others,
      to.map(({ address }) => address),
    ),
  };
}

/** The own address that the mail was sent to, so that the reply matches. */
export const replyFrom = (
  mail: Pick<Original, "from" | "to" | "cc">,
  own: string[],
): string | null =>
  own.find((address) =>
    isOwn(address, [
      ...(isOwn(mail.from.address, own) ? [mail.from.address] : []),
      ...[...mail.to, ...mail.cc].map((p) => p.address),
    ]),
  ) ?? null;

/** Headers that keep the conversation together. */
export const replyHeaders = (
  mail: Pick<Original, "messageId" | "references">,
) => ({
  inReplyTo: mail.messageId,
  // The first one names the conversation, the last ones the way to this mail.
  references: [
    ...(mail.references.length > 20
      ? [mail.references[0]!, ...mail.references.slice(-19)]
      : mail.references
    ).filter((id) => id !== mail.messageId),
    mail.messageId,
  ],
});

export const quoted = (text: string) =>
  text
    .trimEnd()
    .split("\n")
    .map((line) => (line.startsWith(">") ? `>${line}` : `> ${line}`.trimEnd()))
    .join("\n");
