import "server-only";

import type { Role } from "~/lib/mail";
import { db } from "~/server/db";
import { MailError } from "~/server/errors";
import { announce } from "./events";
import { folderFor, forgetFolders, knownFolders, roleOf } from "./folders";
import { uidSet, withMailbox, type Credentials } from "./imap";
import { removeCached, syncFolder } from "./sync";

const FLAGS = { seen: "\\Seen", flagged: "\\Flagged" } as const;

const cachedBox = ({ email }: Credentials, path: string) =>
  db.mailbox.findUnique({ where: { email_path: { email, path } } });

export async function setFlag(
  credentials: Credentials,
  folder: string,
  uids: number[],
  flag: keyof typeof FLAGS,
  on: boolean,
) {
  await withMailbox(credentials, folder, (client) =>
    on
      ? client.messageFlagsAdd(uidSet(uids), [FLAGS[flag]], { uid: true })
      : client.messageFlagsRemove(uidSet(uids), [FLAGS[flag]], { uid: true }),
  );
  await db.message.updateMany({
    where: {
      mailbox: { email: credentials.email, path: folder },
      uid: { in: uids },
    },
    data: { [flag]: on },
  });
  // Other tabs and devices of the same person.
  announce(credentials.email, [folder]);
}

/** Returns where the mails are now, so that this can be undone. */
export async function moveMails(
  credentials: Credentials,
  folder: string,
  uids: number[],
  to: { role: Role } | { path: string },
): Promise<{ folder: string; uids: number[] }> {
  const target =
    "role" in to
      ? await folderFor(credentials, to.role)
      : (await knownFolders(credentials)).find(({ path }) => path === to.path)
          ?.path;
  if (!target) throw new MailError("noFolder");
  if (target === folder) return { folder, uids };
  const moved = await withMailbox(credentials, folder, (client) =>
    client.messageMove(uidSet(uids), target, { uid: true }),
  );
  if (!moved) throw new MailError("gone");
  await forget(credentials, folder, uids);
  // So that the list and an "undo" find the mails in their new place.
  await syncFolder(credentials, target).catch(() => undefined);
  announce(credentials.email, [folder, target]);
  return { folder: target, uids: [...(moved.uidMap?.values() ?? [])] };
}

async function forget(credentials: Credentials, path: string, uids: number[]) {
  const box = await cachedBox(credentials, path);
  if (box) await removeCached(box.id, uids);
}

/** Only where deleting is expected to be final. */
const FINAL: (Role | null)[] = ["trash", "junk", "drafts"];

export async function deleteMails(
  credentials: Credentials,
  folder: string,
  uids: number[],
) {
  if (!FINAL.includes(await roleOf(credentials, folder)))
    throw new MailError("noFolder");
  await withMailbox(credentials, folder, (client) =>
    client.messageDelete(uidSet(uids), { uid: true }),
  );
  await forget(credentials, folder, uids);
  announce(credentials.email, [folder]);
}

export async function emptyFolder(
  credentials: Credentials,
  role: "trash" | "junk",
) {
  const path = await folderFor(credentials, role);
  await withMailbox(credentials, path, async (client) => {
    if (client.mailbox && client.mailbox.exists)
      await client.messageDelete("1:*");
  });
  forgetFolders(credentials.email);
  await syncFolder(credentials, path);
  announce(credentials.email, [path]);
}
