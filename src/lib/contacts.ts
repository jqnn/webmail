import { isOwn, type Person, type Role } from "./mail";

/** Nobody wants to write to these. */
const MACHINE =
  /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?|notifications?|newsletter)\b|noreply/i;

/** Drafts were never sent, and nobody wants to write to junk. */
const IGNORED: Role[] = ["drafts", "junk", "trash"];
/** For folders that the server does not mark. */
const IGNORED_NAME = /draft|entw(u|ü)rf|junk|spam|trash|papierkorb/i;

/** Whether the mails of a folder say whom one writes with. */
export const countsForContacts = (path: string, role: Role | null) =>
  role ? !IGNORED.includes(role) : !IGNORED_NAME.test(path);

export type Contact = Person & { score: number; at: number };

/**
 * Whom mails came from and went to. A mail from any own address was sent, so
 * its recipients count more. Own addresses are never contacts.
 */
export function contactsOf(
  records: {
    fromName: string;
    fromAddress: string;
    recipients: string;
    date: Date;
  }[],
  own: string[],
): Contact[] {
  const found = new Map<string, Contact>();
  const note = ({ name, address }: Person, score: number, at: Date) => {
    if (!address || MACHINE.test(address) || isOwn(address, own)) return;
    const known = found.get(address);
    found.set(address, {
      address,
      name: name || known?.name || "",
      score: (known?.score ?? 0) + score,
      at: Math.max(known?.at ?? 0, at.getTime()),
    });
  };
  for (const mail of records)
    if (isOwn(mail.fromAddress, own))
      for (const person of JSON.parse(mail.recipients) as Person[])
        note(person, 5, mail.date);
    else note({ name: mail.fromName, address: mail.fromAddress }, 1, mail.date);
  return [...found.values()];
}
