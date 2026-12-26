import "server-only";

import { randomUUID } from "node:crypto";
import MailComposer from "nodemailer/lib/mail-composer";
import { z } from "zod";

import { isAddress } from "~/lib/address";
import type { Person } from "~/lib/mail";
import { db } from "~/server/db";
import { MailError } from "~/server/errors";
import { ownAddresses } from "./account";
import { announce } from "./events";
import { folderFor } from "./folders";
import { uidSet, withImap, withMailbox, type Credentials } from "./imap";
import { readBody, readPart } from "./read";
import { removeCached, syncFolder } from "./sync";
import { getUploads, saveUpload, type Upload } from "./uploads";

const person = z.object({
  name: z.string().max(200),
  address: z.string().max(320),
});
const messageId = z
  .string()
  .max(998)
  .regex(/^<[^<>\s]+>$/);

export const letterInput = z.object({
  from: z.string().max(320),
  to: z.array(person).max(500),
  cc: z.array(person).max(500),
  bcc: z.array(person).max(500),
  subject: z.string().max(998),
  text: z.string().max(5_000_000),
  /** Only if there is something in it that plain text cannot express. */
  html: z.string().max(10_000_000).nullish(),
  attachments: z.array(z.string().uuid()).max(100),
  inReplyTo: messageId.optional(),
  references: z.array(messageId).max(50).default([]),
  /** The version in the drafts folder that this one replaces. */
  draft: z.number().int().positive().optional(),
});
export type Letter = z.infer<typeof letterInput>;

/** nodemailer writes names and addresses as given, so nothing else may be in. */
function checkPeople(letter: Letter) {
  for (const { address } of [...letter.to, ...letter.cc, ...letter.bcc])
    if (!isAddress(address))
      throw new MailError("badAddress", { text: address });
}

/** Builds the finished mail. The copies for oneself name the blind copies. */
export async function build({ email }: Credentials, letter: Letter) {
  checkPeople(letter);
  const [account, own, files] = await Promise.all([
    db.account.findUniqueOrThrow({ where: { email } }),
    ownAddresses(email),
    getUploads(email, letter.attachments),
  ]);
  const from = own.find(
    (address) => address === letter.from.trim().toLowerCase(),
  );
  if (!from) throw new MailError("ownAddress");
  const mail = {
    from: { name: account.name, address: from },
    to: letter.to,
    cc: letter.cc,
    bcc: letter.bcc,
    subject: letter.subject.replace(/[\r\n]+/g, " "),
    text: letter.text,
    html: letter.html ?? undefined,
    inReplyTo: letter.inReplyTo,
    references: letter.references,
    messageId: `<${randomUUID()}@${from.split("@")[1]}>`,
    date: new Date(),
    disableUrlAccess: true,
    attachments: files.map(({ path, name, type, cid }) => ({
      path,
      filename: name,
      contentType: type,
      ...(cid && letter.html?.includes(`"cid:${cid}"`)
        ? { cid, contentDisposition: "inline" as const }
        : {}),
    })),
    newline: "win",
  };
  const compiled = (keepBcc: boolean) => {
    const node = new MailComposer(mail).compile();
    node.keepBcc = keepBcc;
    return node.build();
  };
  return {
    from,
    recipients: [...letter.to, ...letter.cc, ...letter.bcc].map(
      ({ address }) => address,
    ),
    raw: await compiled(false),
    copy: letter.bcc.length ? await compiled(true) : null,
  };
}

/** Puts a finished mail into a folder and returns its number there. */
export async function store(
  credentials: Credentials,
  role: "drafts" | "sent",
  raw: Buffer,
  flags: string[],
): Promise<number | undefined> {
  const path = await folderFor(credentials, role);
  const added = await withImap(credentials, (client) =>
    client.append(path, raw, flags),
  );
  await syncFolder(credentials, path).catch(() => undefined);
  announce(credentials.email, [path]);
  return added ? added.uid : undefined;
}

export async function removeDraft(credentials: Credentials, uid: number) {
  const path = await folderFor(credentials, "drafts");
  await withMailbox(credentials, path, (client) =>
    client.messageDelete(uidSet([uid]), { uid: true }),
  );
  const box = await db.mailbox.findUnique({
    where: { email_path: { email: credentials.email, path } },
  });
  if (box) await removeCached(box.id, [uid]);
  announce(credentials.email, [path]);
}

/** Every version is a new mail for IMAP. The old one goes only afterwards. */
export async function saveDraft(credentials: Credentials, letter: Letter) {
  const { raw, copy } = await build(credentials, letter);
  const uid = await store(credentials, "drafts", copy ?? raw, [
    "\\Draft",
    "\\Seen",
  ]);
  if (letter.draft && letter.draft !== uid)
    await removeDraft(credentials, letter.draft).catch(() => undefined);
  return { draft: uid };
}

/** Copies attachments of a mail so that they can be sent with a new one. */
export const adoptAttachments = async (
  credentials: Credentials,
  folder: string,
  uid: number,
  files: { part: string; name: string; type: string; cid?: string }[],
): Promise<Upload[]> => {
  const uploads: Upload[] = [];
  for (const file of files)
    uploads.push(
      await readPart(credentials, folder, uid, file.part, (stream) =>
        saveUpload(credentials.email, file, stream),
      ),
    );
  return uploads;
};

export type OpenedDraft = {
  draft: number;
  from: string;
  to: Person[];
  cc: Person[];
  bcc: Person[];
  subject: string;
  text: string;
  html: string | null;
  attachments: Upload[];
  inReplyTo?: string;
  references: string[];
};

/** A draft for writing on, even if it was started in another program. */
export async function openDraft(
  credentials: Credentials,
  uid: number,
): Promise<OpenedDraft> {
  const folder = await folderFor(credentials, "drafts");
  const [body, envelope] = await Promise.all([
    readBody(credentials, folder, uid),
    withMailbox(credentials, folder, async (client) => {
      const message = await client.fetchOne(
        `${uid}`,
        { envelope: true },
        { uid: true },
      );
      return (message && message.envelope) || {};
    }),
  ]);
  const inReplyTo = /<[^<>\s]+>/.exec(envelope.inReplyTo ?? "")?.[0];
  return {
    draft: uid,
    from: body.from.address.toLowerCase(),
    to: body.to,
    cc: body.cc,
    bcc: (envelope.bcc ?? [])
      .filter(({ address }) => address)
      .map(({ name, address }) => ({ name: name ?? "", address: address! })),
    subject: envelope.subject ?? "",
    text: (body.text ?? "").replace(/\s+$/, ""),
    html: body.html,
    attachments: await adoptAttachments(credentials, folder, uid, [
      ...body.attachments,
      ...body.inline,
    ]),
    inReplyTo,
    references: body.references,
  };
}
