import "server-only";

import { Prisma } from "../../../generated/prisma/client";
import type { Head, Person, Row } from "~/lib/mail";
import { isOwn } from "~/lib/mail";
import { db } from "~/server/db";
import { log } from "~/server/log";
import { ownAddresses } from "./account";
import { fetchFolders, knownFolders } from "./folders";
import { headerQuery, toRecord, type MailRecord } from "./headers";
import { uidSet, withMailbox, type Credentials } from "./imap";
import { fetchOlder, syncFolder } from "./sync";

const PAGE = 50;
const HITS = 100;

type Cached = Omit<
  MailRecord,
  "date" | "seen" | "flagged" | "answered" | "attachment" | "haystack"
> & {
  /** SQLite knows neither dates nor true and false. */
  date: number | bigint;
  seen: number | bigint | boolean;
  flagged: number | bigint | boolean;
  answered: number | bigint | boolean;
  attachment: number | bigint | boolean;
  path: string;
};

const COLUMNS = Prisma.sql`
  m."uid", m."messageId", m."threadKey", m."subject", m."fromName",
  m."fromAddress", m."recipients", CAST(m."date" AS INTEGER) AS "date",
  m."seen", m."flagged", m."answered", m."attachment"`;

const toRow = (mail: Cached): Row => ({
  thread: mail.threadKey,
  folder: mail.path,
  uid: Number(mail.uid),
  uids: [Number(mail.uid)],
  from: { name: mail.fromName, address: mail.fromAddress },
  to: JSON.parse(mail.recipients) as Person[],
  subject: mail.subject,
  date: Number(mail.date),
  seen: !!mail.seen,
  flagged: !!mail.flagged,
  answered: !!mail.answered,
  attachment: !!mail.attachment,
});

export type Cursor = { date: number; uid: number };
export type Page = { rows: Row[]; next: Cursor | null };

/**
 * One page of conversations, newest first. Comes from the cache, so it does not
 * wait for the mail server. Whether something has changed there is looked up
 * at the same time, and open tabs are told.
 */
export async function listFolder(
  credentials: Credentials,
  {
    folder,
    address,
    cursor,
  }: { folder: string; address?: string; cursor?: Cursor | null },
): Promise<Page> {
  const where = { email_path: { email: credentials.email, path: folder } };
  let mailbox = await db.mailbox.findUnique({ where });
  // Without a next number, the first mails are being fetched right now.
  if (!mailbox?.uidNext) {
    await syncFolder(credentials, folder);
    mailbox = await db.mailbox.findUnique({ where });
    if (!mailbox) return { rows: [], next: null };
  } else if (!cursor)
    void syncFolder(credentials, folder).catch((error: unknown) =>
      log.warn("sync", "could not look for new mail", { reason: error }),
    );

  for (;;) {
    const rows = await page(mailbox.id, folder, address, cursor);
    const full = rows.length > PAGE;
    if (!full && mailbox.oldestUid > 1) {
      // The end of the cache is not the end of the folder.
      await fetchOlder(credentials, folder);
      const now = await db.mailbox.findUnique({ where });
      if (!now) return { rows: [], next: null };
      mailbox = now;
      continue;
    }
    const shown = rows.slice(0, PAGE);
    const last = shown.at(-1);
    return {
      rows: shown,
      next: full && last ? { date: last.date, uid: last.uid } : null,
    };
  }
}

async function page(
  mailboxId: number,
  path: string,
  address: string | undefined,
  cursor: Cursor | null | undefined,
): Promise<Row[]> {
  const wanted = address && JSON.stringify(address.toLowerCase());
  const to = (mail: Prisma.Sql) =>
    wanted
      ? Prisma.sql`AND instr(${mail}."recipients", ${wanted}) > 0`
      : Prisma.empty;
  const after = cursor
    ? Prisma.sql`AND (m."date", m."uid") < (${cursor.date}, ${cursor.uid})`
    : Prisma.empty;
  // Only the newest mail of each conversation. The index answers both parts.
  const newest = await db.$queryRaw<Cached[]>`
    SELECT ${COLUMNS}, ${path} AS "path"
    FROM "Message" m
    WHERE m."mailboxId" = ${mailboxId} ${to(Prisma.sql`m`)} ${after}
      AND NOT EXISTS (
        SELECT 1 FROM "Message" n
        WHERE n."mailboxId" = m."mailboxId" AND n."threadKey" = m."threadKey"
          AND (n."date", n."uid") > (m."date", m."uid")
          ${to(Prisma.sql`n`)}
      )
    ORDER BY m."date" DESC, m."uid" DESC
    LIMIT ${PAGE + 1}`;
  return withConversation(mailboxId, newest);
}

/** Adds what the other mails of each conversation contribute to its row. */
async function withConversation(mailboxId: number, newest: Cached[]) {
  if (!newest.length) return [];
  const others = await db.message.findMany({
    where: {
      mailboxId,
      threadKey: { in: newest.map(({ threadKey }) => threadKey) },
    },
    select: {
      uid: true,
      threadKey: true,
      seen: true,
      flagged: true,
      attachment: true,
    },
  });
  const byThread = Map.groupBy(others, ({ threadKey }) => threadKey);
  return newest.map((mail): Row => {
    const all = byThread.get(mail.threadKey) ?? [];
    return {
      ...toRow(mail),
      uids: all.map(({ uid }) => uid),
      seen: all.every(({ seen }) => seen),
      flagged: all.some(({ flagged }) => flagged),
      attachment: all.some(({ attachment }) => attachment),
    };
  });
}

/** Folders in which a search is made. */
const searchable = async (credentials: Credentials) =>
  (await knownFolders(credentials)).filter(
    ({ role }) => role !== "junk" && role !== "trash",
  );

/** Each conversation only once, with its newest hit. */
function perConversation(mails: Cached[]): Row[] {
  const seen = new Set<string>();
  return mails
    .sort((a, b) => Number(b.date) - Number(a.date))
    .filter(({ threadKey }) => !seen.has(threadKey) && seen.add(threadKey))
    .map(toRow);
}

/** Searches senders, recipients and subjects. Answers immediately. */
export async function quickSearch(
  credentials: Credentials,
  query: string,
): Promise<Row[]> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return [];
  const paths = (await searchable(credentials)).map(({ path }) => path);
  if (!paths.length) return [];
  const mails = await db.$queryRaw<Cached[]>`
    SELECT ${COLUMNS}, b."path" AS "path"
    FROM "Message" m JOIN "Mailbox" b ON b."id" = m."mailboxId"
    WHERE b."email" = ${credentials.email}
      AND b."path" IN (${Prisma.join(paths)})
      AND ${Prisma.join(
        words.map((word) => Prisma.sql`instr(m."haystack", ${word}) > 0`),
        " AND ",
      )}
    ORDER BY m."date" DESC
    LIMIT ${HITS * 2}`;
  return perConversation(mails).slice(0, HITS);
}

/** Lets the mail server search the texts of all mails. */
export async function textSearch(
  credentials: Credentials,
  query: string,
): Promise<Row[]> {
  const found: Cached[] = [];
  for (const { path, total } of await searchable(credentials)) {
    if (!total) continue;
    found.push(
      ...(await withMailbox(credentials, path, async (client) => {
        const uids = (
          (await client.search({ text: query }, { uid: true })) || []
        )
          .sort((a, b) => b - a)
          .slice(0, HITS);
        if (!uids.length) return [];
        const cached = await db.message.findMany({
          where: {
            mailbox: { email: credentials.email, path },
            uid: { in: uids },
          },
        });
        const known = new Set(cached.map(({ uid }) => uid));
        const missing = uids.filter((uid) => !known.has(uid));
        const fetched = missing.length
          ? (
              await client.fetchAll(uidSet(missing), headerQuery, {
                uid: true,
              })
            ).map(toRecord)
          : [];
        return [...cached, ...fetched].map((mail) => ({
          ...mail,
          date: mail.date.getTime(),
          path,
        }));
      })),
    );
  }
  return perConversation(found).slice(0, HITS);
}

/** All mails of a conversation, from all folders, oldest first. */
export async function conversation(
  credentials: Credentials,
  folder: string,
  uid: number,
): Promise<Head[]> {
  const { email } = credentials;
  const own = await ownAddresses(email);
  const mail = await db.message.findFirst({
    where: { uid, mailbox: { email, path: folder } },
  });
  const toHead = (record: MailRecord, path: string): Head => {
    const { uids: _, ...row } = toRow({
      ...record,
      date: record.date.getTime(),
      path,
    });
    return { ...row, own: isOwn(row.from.address, own) };
  };
  if (!mail) {
    // For example a hit of the text search in a folder that is still loading.
    const [message] = await withMailbox(credentials, folder, (client) =>
      client.fetchAll(`${uid}`, headerQuery, { uid: true }),
    );
    return message ? [toHead(toRecord(message), folder)] : [];
  }
  const hidden = (await knownFolders(credentials))
    .filter(({ role }) => role && ["drafts", "junk", "trash"].includes(role))
    .map(({ path }) => path)
    .filter((path) => path !== folder);
  // Of a very long conversation only the newest mails.
  const newest = await db.message.findMany({
    where: {
      threadKey: mail.threadKey,
      mailbox: { email, path: { notIn: hidden } },
    },
    include: { mailbox: { select: { path: true } } },
    orderBy: [{ date: "desc" }, { uid: "desc" }],
    take: 200,
  });
  // An older one that was opened takes the place of the oldest.
  if (!newest.some(({ id }) => id === mail.id))
    newest.splice(-1, 1, { ...mail, mailbox: { path: folder } });
  const all = newest.reverse();
  // A mail to oneself lies in two folders, but is one mail.
  const here = new Set(
    all.filter((m) => m.mailbox.path === folder).map((m) => m.messageId),
  );
  const shown = new Set<string>();
  return all
    .filter(({ messageId, mailbox: { path } }) => {
      if (path !== folder && (here.has(messageId) || shown.has(messageId)))
        return false;
      shown.add(messageId);
      return true;
    })
    .map((record) => toHead(record, record.mailbox.path));
}

/**
 * The folders with their numbers. Every folder whose numbers differ from the
 * cache is brought up to date on this occasion.
 */
export async function listFolders(credentials: Credentials) {
  const folders = await fetchFolders(credentials);
  const boxes = new Map(
    (await db.mailbox.findMany({ where: { email: credentials.email } })).map(
      (box) => [box.path, box],
    ),
  );
  const gone = [...boxes.keys()].filter(
    (path) => !folders.some((folder) => folder.path === path),
  );
  if (gone.length)
    await db.mailbox.deleteMany({
      where: { email: credentials.email, path: { in: gone } },
    });
  void (async () => {
    for (const folder of folders) {
      const box = boxes.get(folder.path);
      if (box && (box.modseq !== folder.modseq || box.total !== folder.total))
        await syncFolder(credentials, folder.path, folder);
    }
  })().catch((error: unknown) =>
    log.warn("sync", "could not update a folder", { reason: error }),
  );
  return folders;
}
