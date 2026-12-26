import "server-only";

import type { Person } from "~/lib/mail";
import { db } from "~/server/db";
import type { MailRecord } from "./headers";

/** Nobody wants to write to these. */
const MACHINE =
  /^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounces?|notifications?|newsletter)\b|noreply/i;

/** Remembers whom mails came from and went to, as suggestions. */
export async function remember(
  email: string,
  path: string,
  records: MailRecord[],
) {
  if (/junk|spam|trash|papierkorb/i.test(path)) return;
  const found = new Map<string, Person & { score: number; at: number }>();
  const note = ({ name, address }: Person, score: number, at: Date) => {
    if (!address || MACHINE.test(address)) return;
    const known = found.get(address);
    found.set(address, {
      address,
      name: name || known?.name || "",
      score: (known?.score ?? 0) + score,
      at: Math.max(known?.at ?? 0, at.getTime()),
    });
  };
  for (const mail of records)
    if (mail.fromAddress === email)
      for (const person of JSON.parse(mail.recipients) as Person[])
        note(person, 5, mail.date);
    else note({ name: mail.fromName, address: mail.fromAddress }, 1, mail.date);
  if (!found.size) return;
  await db.$transaction(
    [...found.values()].map(
      ({ address, name, score, at }) =>
        db.$executeRaw`
          INSERT INTO "Contact" ("email", "address", "name", "score", "lastAt")
          VALUES (${email}, ${address}, ${name}, ${score}, ${at})
          ON CONFLICT ("email", "address") DO UPDATE SET
            "score" = "score" + ${score},
            "name" = CASE WHEN ${name} = '' THEN "name" ELSE ${name} END,
            "lastAt" = max("lastAt", ${at})`,
    ),
  );
}

export async function suggestContacts(
  email: string,
  query: string,
): Promise<Person[]> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const all = await db.contact.findMany({
    where: { email },
    orderBy: [{ score: "desc" }, { lastAt: "desc" }],
    take: 5000,
    select: { address: true, name: true },
  });
  // Here instead of in SQLite, which only knows upper case for a to z.
  return all
    .filter(({ name, address }) => {
      const parts = `${name} ${address}`.toLowerCase().split(/[\s"'(<]+/);
      return words.every((word) => parts.some((part) => part.startsWith(word)));
    })
    .slice(0, 8);
}
