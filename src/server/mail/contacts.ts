import "server-only";

import { contactsOf, countsForContacts } from "~/lib/contacts";
import type { Person, Role } from "~/lib/mail";
import { db } from "~/server/db";
import { ownAddresses } from "./account";
import type { MailRecord } from "./headers";

/** Remembers whom mails came from and went to, as suggestions. */
export async function remember(
  email: string,
  folder: { path: string; role: Role | null },
  records: MailRecord[],
) {
  if (!countsForContacts(folder.path, folder.role)) return;
  const found = contactsOf(records, await ownAddresses(email));
  if (!found.length) return;
  await db.$transaction(
    found.map(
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
