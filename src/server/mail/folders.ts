import "server-only";

import type { ListResponse } from "imapflow";

import { ROLES, type Folder, type Role } from "~/lib/mail";
import { shared } from "~/server/shared";
import { refresh, withImap, type Credentials } from "./imap";

/** A folder together with the numbers that tell whether it has changed. */
export type ServerFolder = Folder & {
  delimiter: string;
  uidValidity: string;
  uidNext: number;
  modseq: string;
};

const ROLE_OF: Record<string, Role> = {
  "\\Inbox": "inbox",
  "\\Drafts": "drafts",
  "\\Sent": "sent",
  "\\Archive": "archive",
  "\\Junk": "junk",
  "\\Trash": "trash",
};
/** Names for folders that do not exist yet. */
const NAMES: Partial<Record<Role, string>> = {
  drafts: "Drafts",
  sent: "Sent",
  archive: "Archive",
  junk: "Junk",
  trash: "Trash",
};

const known = shared(
  "folders",
  () => new Map<string, { at: number; folders: ServerFolder[] }>(),
);

export const statusQuery = {
  messages: true,
  unseen: true,
  uidNext: true,
  uidValidity: true,
  highestModseq: true,
};

function toFolders(list: ListResponse[]): ServerFolder[] {
  const taken = new Set<Role>();
  return list
    .filter(({ flags }) => !flags.has("\\Noselect"))
    .map((entry) => {
      const found = ROLE_OF[entry.specialUse ?? ""] ?? null;
      // The first folder wins, if two claim to be the archive.
      const role = found && !taken.has(found) ? found : null;
      if (role) taken.add(role);
      const { status } = entry;
      return {
        path: entry.path,
        name: entry.name,
        parents: entry.parent,
        role,
        unread: status?.unseen ?? 0,
        total: status?.messages ?? 0,
        delimiter: entry.delimiter,
        uidValidity: String(status?.uidValidity ?? ""),
        uidNext: status?.uidNext ?? 0,
        modseq: String(status?.highestModseq ?? "0"),
      };
    })
    .sort((a, b) => order(a) - order(b) || a.path.localeCompare(b.path));
}
const order = ({ role }: Folder) => (role ? ROLES.indexOf(role) : ROLES.length);

/** Asks the server for all folders with their current numbers. */
export async function fetchFolders(credentials: Credentials) {
  const folders = toFolders(
    await withImap(credentials, async (client) => {
      await refresh(client);
      return client.list({ statusQuery });
    }),
  );
  known.set(credentials.email, { at: Date.now(), folders });
  return folders;
}

/** Folders as they were recently. Enough to find one by its role. */
export async function knownFolders(credentials: Credentials) {
  const entry = known.get(credentials.email);
  return entry && Date.now() - entry.at < 60_000
    ? entry.folders
    : fetchFolders(credentials);
}

export const forgetFolders = (email: string) => known.delete(email);

/** The folder for a purpose. Is created if the mailbox does not have it yet. */
export async function folderFor(
  credentials: Credentials,
  role: Role,
): Promise<string> {
  const find = (folders: ServerFolder[]) =>
    folders.find((folder) => folder.role === role)?.path;
  const path =
    find(await knownFolders(credentials)) ??
    find(await fetchFolders(credentials));
  if (path) return path;
  const name = NAMES[role] ?? "INBOX";
  await withImap(credentials, async (client) => {
    await client.mailboxCreate(name);
    await client.mailboxSubscribe(name);
  });
  forgetFolders(credentials.email);
  return name;
}

export const roleOf = async (credentials: Credentials, path: string) =>
  (await knownFolders(credentials)).find((folder) => folder.path === path)
    ?.role ?? null;
