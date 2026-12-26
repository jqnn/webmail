import "server-only";

import type { Mailbox } from "../../../generated/prisma/client";
import type { Role } from "~/lib/mail";
import { db } from "~/server/db";
import { explain, MailError } from "~/server/errors";
import { log } from "~/server/log";
import { shared } from "~/server/shared";
import { remember } from "./contacts";
import { announce } from "./events";
import {
  fetchFolders,
  roleOf,
  statusQuery,
  type ServerFolder,
} from "./folders";
import { headerQuery, toRecord, type MailRecord } from "./headers";
import {
  refresh,
  uidSet,
  withImap,
  withMailbox,
  type Credentials,
} from "./imap";

/** So many mails are fetched before a new folder is shown for the first time. */
const FIRST = 200;
/** So many per step afterwards. */
const STEP = 500;

type Numbers = Pick<
  ServerFolder,
  "uidValidity" | "uidNext" | "modseq" | "total"
>;
type Job = { last: Promise<unknown>; waiting: Map<string, Promise<unknown>> };
const jobs = shared("sync", () => new Map<string, Job>());

/**
 * One after the other per folder, because two would insert the same mails. The
 * running one may have looked before the latest change, but one more run of a
 * kind is enough for everyone who is waiting for it.
 */
function inTurn<T>(folder: string, kind: string, run: () => Promise<T>) {
  const job = jobs.get(folder) ?? {
    last: Promise.resolve(),
    waiting: new Map<string, Promise<unknown>>(),
  };
  jobs.set(folder, job);
  const waiting = job.waiting.get(kind) as Promise<T> | undefined;
  if (waiting) return waiting;
  const mine = job.last
    .catch(() => undefined)
    .then(() => {
      job.waiting.delete(kind);
      return run();
    })
    .finally(() => {
      if (job.last === mine) jobs.delete(folder);
    });
  job.waiting.set(kind, mine);
  job.last = mine;
  return mine;
}

/**
 * Brings the cached list of a folder up to date and says whether something
 * changed. Without `numbers` the server is asked for them first; that is cheap
 * and mostly the end of it.
 */
export const syncFolder = (
  credentials: Credentials,
  path: string,
  numbers?: Numbers,
): Promise<boolean> =>
  inTurn(`${credentials.email}\n${path}`, "new", async () => {
    const changed = await sync(credentials, path, numbers);
    if (changed) announce(credentials.email, [path]);
    return changed;
  });

async function numbersOf(credentials: Credentials, path: string) {
  const status = await withImap(credentials, async (client) => {
    await refresh(client);
    return client.status(path, statusQuery);
  });
  if (!status) throw new MailError("noFolder");
  return {
    uidValidity: String(status.uidValidity ?? ""),
    uidNext: status.uidNext ?? 0,
    modseq: String(status.highestModseq ?? "0"),
    total: status.messages ?? 0,
  };
}

async function sync(
  credentials: Credentials,
  path: string,
  given?: Numbers,
): Promise<boolean> {
  const { email } = credentials;
  const now = given ?? (await numbersOf(credentials, path));
  let box = await db.mailbox.findUnique({
    where: { email_path: { email, path } },
  });
  if (
    box?.uidValidity === now.uidValidity &&
    box.uidNext >= now.uidNext &&
    box.modseq === now.modseq &&
    box.total === now.total &&
    now.modseq !== "0"
  )
    return false;

  if (box && (box.uidValidity !== now.uidValidity || !box.uidNext)) {
    await db.mailbox.delete({ where: { id: box.id } });
    box = null;
  }
  const isNew = !box;
  box ??= await db.mailbox.create({
    // 0: nothing is here yet, so nobody must take the folder for empty.
    data: { email, path, uidValidity: now.uidValidity, uidNext: 0 },
  });
  const mailbox = box;
  if (isNew && now.total === 0) {
    await db.mailbox.update({
      where: { id: mailbox.id },
      data: { uidNext: Math.max(1, now.uidNext), modseq: now.modseq },
    });
    return true;
  }
  // Before the folder is opened, as it may need a connection of its own.
  const role = await roleOf(credentials, path);

  return withMailbox(credentials, path, async (client) => {
    let changed = isNew;

    // New mails. A folder without any still answers "7:*" with its last one.
    const { exists } = client.mailbox || { exists: 0 };
    const fresh = !exists
      ? []
      : (
          await client.fetchAll(
            isNew
              ? `${Math.max(1, exists - FIRST + 1)}:*`
              : `${mailbox.uidNext}:*`,
            headerQuery,
            { uid: !isNew },
          )
        )
          .filter(({ uid }) => uid && (isNew || uid >= mailbox.uidNext))
          .map(toRecord);
    if (fresh.length) {
      await insert(mailbox, email, role, fresh);
      changed = true;
    }

    // Changed flags of the mails that are already here.
    if (!isNew) {
      const since = BigInt(mailbox.modseq);
      const flags = !exists
        ? []
        : since > 0n
          ? await client.fetchAll(
              `${mailbox.oldestUid}:*`,
              { uid: true, flags: true },
              { uid: true, changedSince: since },
            )
          : await client.fetchAll(
              `${Math.max(1, exists - STEP + 1)}:*`,
              { uid: true, flags: true },
              {},
            );
      if (await updateFlags(mailbox.id, flags)) changed = true;
    }

    // Deleted mails: only looked for when the numbers do not add up. Mails that
    // came after `now` was taken are not in its total.
    const late = now.uidNext
      ? fresh.filter(({ uid }) => uid >= now.uidNext).length
      : 0;
    const cached = await db.message.count({
      where: { mailboxId: mailbox.id },
    });
    const complete = isNew ? exists <= FIRST : mailbox.oldestUid === 1;
    // Not all here: a new mail hides a deleted one in the total, so the new ones
    // are counted in.
    if (
      !isNew &&
      (complete
        ? cached !== exists
        : now.total !== mailbox.total + fresh.length - late)
    )
      if (await removeMissing(mailbox)) changed = true;

    const highest = Math.max(
      mailbox.uidNext - 1,
      ...fresh.map(({ uid }) => uid),
    );
    await db.mailbox.update({
      where: { id: mailbox.id },
      data: {
        uidNext: Math.max(highest + 1, now.uidNext),
        modseq: now.modseq,
        // So that the next run counts the late ones as known.
        total: now.total + late,
        ...(isNew && {
          oldestUid: complete ? 1 : Math.min(...fresh.map(({ uid }) => uid)),
        }),
      },
    });
    return changed;

    async function removeMissing({ id, oldestUid }: Mailbox) {
      const there = new Set(
        exists
          ? (await client.search({ uid: `${oldestUid}:*` }, { uid: true })) ||
              []
          : [],
      );
      const here = await db.message.findMany({
        where: { mailboxId: id },
        select: { uid: true },
      });
      return removeCached(
        id,
        here.map(({ uid }) => uid).filter((uid) => !there.has(uid)),
      );
    }
  });
}

async function insert(
  mailbox: Pick<Mailbox, "id" | "path">,
  email: string,
  role: Role | null,
  records: MailRecord[],
) {
  const known = new Set(
    (
      await db.message.findMany({
        where: {
          mailboxId: mailbox.id,
          uid: {
            gte: Math.min(...records.map(({ uid }) => uid)),
            lte: Math.max(...records.map(({ uid }) => uid)),
          },
        },
        select: { uid: true },
      })
    ).map(({ uid }) => uid),
  );
  const data = records
    .filter(({ uid }) => !known.has(uid))
    .map((record) => ({ ...record, mailboxId: mailbox.id }));
  if (!data.length) return;
  await db.message.createMany({ data });
  await remember(email, { path: mailbox.path, role }, data);
}

async function updateFlags(
  mailboxId: number,
  fetched: { uid?: number; flags?: Set<string> }[],
) {
  // In between, the server may report changes by others without a UID. The next
  // run fetches those.
  const messages = fetched.flatMap(({ uid, flags }) =>
    uid ? [{ uid, flags }] : [],
  );
  if (!messages.length) return false;
  const wanted = new Map(
    messages.map(({ uid, flags = new Set() }) => [
      uid,
      {
        seen: flags.has("\\Seen"),
        flagged: flags.has("\\Flagged"),
        answered: flags.has("\\Answered"),
      },
    ]),
  );
  const uids = [...wanted.keys()];
  const here = await db.message.findMany({
    where: {
      mailboxId,
      uid: { gte: Math.min(...uids), lte: Math.max(...uids) },
    },
    select: { uid: true, seen: true, flagged: true, answered: true },
  });
  // Grouped by result, so that "mark all as read" is one statement.
  const groups = new Map<string, number[]>();
  for (const { uid, ...flags } of here) {
    const now = wanted.get(uid);
    if (!now) continue;
    if (
      now.seen === flags.seen &&
      now.flagged === flags.flagged &&
      now.answered === flags.answered
    )
      continue;
    const key = JSON.stringify(now);
    groups.set(key, [...(groups.get(key) ?? []), uid]);
  }
  for (const [key, list] of groups)
    for (const part of chunks(list, STEP))
      await db.message.updateMany({
        where: { mailboxId, uid: { in: part } },
        data: JSON.parse(key) as {
          seen: boolean;
          flagged: boolean;
          answered: boolean;
        },
      });
  return groups.size > 0;
}

export async function removeCached(mailboxId: number, uids: number[]) {
  for (const part of chunks(uids, STEP))
    await db.message.deleteMany({ where: { mailboxId, uid: { in: part } } });
  return uids.length > 0;
}

const chunks = <T>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );

/** Fetches the next older mails of a folder. */
export const fetchOlder = (
  credentials: Credentials,
  path: string,
): Promise<"nothing" | "more" | "last"> =>
  inTurn(`${credentials.email}\n${path}`, "old", async () => {
    const { email } = credentials;
    const mailbox = await db.mailbox.findUnique({
      where: { email_path: { email, path } },
    });
    if (!mailbox || mailbox.oldestUid === 1) return "nothing";
    const role = await roleOf(credentials, path);
    return withMailbox(credentials, path, async (client) => {
      const uids = (
        (await client.search(
          { uid: `1:${mailbox.oldestUid - 1}` },
          { uid: true },
        )) || []
      )
        .sort((a, b) => b - a)
        .slice(0, STEP);
      if (uids.length)
        await insert(
          mailbox,
          email,
          role,
          (await client.fetchAll(uidSet(uids), headerQuery, { uid: true }))
            .filter(({ uid }) => uid)
            .map(toRecord),
        );
      const oldestUid = uids.length < STEP ? 1 : uids.at(-1)!;
      await db.mailbox.update({
        where: { id: mailbox.id },
        data: { oldestUid },
      });
      return oldestUid > 1 ? "more" : "last";
    });
  });

const warming = shared("warming", () => new Set<string>());

/** What is looked at first is fetched first. */
const FIRST_ROLES: (Role | null)[] = ["inbox", "sent", "drafts", "archive"];

/**
 * Brings all folders up to date in the background: first the newest mails of
 * each, then the older ones. After that, folders open without waiting and the
 * quick search knows everything.
 */
export async function warmUp(
  credentials: Credentials,
  folders?: ServerFolder[],
) {
  const { email } = credentials;
  if (warming.has(email)) return;
  warming.add(email);
  try {
    const list = [...(folders ?? (await fetchFolders(credentials)))].sort(
      (a, b) => rank(a) - rank(b),
    );
    for (const folder of list)
      await syncFolder(credentials, folder.path, folder);
    for (const { path } of list) {
      let added = false;
      while (await isSignedIn(email)) {
        const step = await fetchOlder(credentials, path);
        added ||= step !== "nothing";
        if (step !== "more") break;
      }
      if (added) announce(email, [path]);
    }
  } catch (error) {
    const known = explain(error);
    log.warn("sync", "stopped", {
      reason: known instanceof Error ? known.message : known,
    });
  } finally {
    warming.delete(email);
  }
}
const rank = ({ role }: ServerFolder) => {
  const at = FIRST_ROLES.indexOf(role);
  return at < 0 ? FIRST_ROLES.length : at;
};
const isSignedIn = async (email: string) =>
  (await db.session.count({ where: { email } })) > 0;
