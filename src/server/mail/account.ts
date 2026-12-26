import "server-only";

import { db } from "~/server/db";
import type { Person } from "~/lib/mail";
import { isOwn } from "~/lib/mail";

/** The mailbox itself and the aliases that were entered in the settings. */
export async function ownAddresses(email: string): Promise<string[]> {
  const identities = await db.identity.findMany({
    where: { email },
    orderBy: { address: "asc" },
  });
  return [email, ...identities.map(({ address }) => address)];
}

/**
 * IMAP does not reveal aliases. But mails in the inbox were sent to them: every
 * recipient in the own domain that is not known yet is a candidate.
 */
export async function suggestAddresses(email: string): Promise<string[]> {
  const domain = email.slice(email.indexOf("@"));
  const own = await ownAddresses(email);
  const mails = await db.message.findMany({
    where: {
      mailbox: { email, path: "INBOX" },
      recipients: { contains: `${domain}"` },
    },
    orderBy: { date: "desc" },
    take: 2000,
    select: { recipients: true },
  });
  const counts = new Map<string, number>();
  for (const { recipients } of mails) {
    const list = JSON.parse(recipients) as Person[];
    // If the mailbox itself is a recipient too, the others are other people.
    if (list.some(({ address }) => isOwn(address, own))) continue;
    for (const { address } of list)
      if (address.endsWith(domain))
        counts.set(address, (counts.get(address) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([address]) => address);
}

export async function getAccount(email: string) {
  const [account, addresses, trusted, suggested] = await Promise.all([
    db.account.findUniqueOrThrow({ where: { email } }),
    ownAddresses(email),
    db.trustedSender.findMany({
      where: { email },
      orderBy: { address: "asc" },
    }),
    suggestAddresses(email),
  ]);
  return {
    email,
    name: account.name,
    signature: account.signature,
    addresses,
    suggested,
    trusted: trusted.map(({ address }) => address),
    /** Set while the image is built. */
    version: process.env.WEBMAIL_VERSION ?? "",
  };
}
