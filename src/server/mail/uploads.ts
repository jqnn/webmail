import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import {
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { env } from "~/env";
import { safeCid } from "~/lib/html";
import { MailError } from "~/server/errors";
import { clean } from "./headers";

/** An attachment of a mail that is being written. */
export type Upload = {
  id: string;
  name: string;
  type: string;
  size: number;
  /** An image inside a quoted mail. The text refers to it by this name. */
  cid?: string;
};

const DAYS = 3;
const ID = /^[0-9a-f-]{36}$/;
export const maxBytes = () => env.MAX_UPLOAD_MB * 1_000_000;

/** A folder per mailbox, so that nobody can attach files of someone else. */
const folderOf = (email: string) =>
  resolve(
    env.DATA_DIR,
    "uploads",
    createHash("sha256").update(email).digest("hex").slice(0, 32),
  );
const pathOf = (email: string, id: string) => {
  if (!ID.test(id)) throw new MailError("uploadGone");
  return join(folderOf(email), id);
};

export async function saveUpload(
  email: string,
  file: { name: string; type: string; cid?: string },
  content: Readable,
): Promise<Upload> {
  const id = randomUUID();
  const path = pathOf(email, id);
  await mkdir(folderOf(email), { recursive: true, mode: 0o700 });
  void removeOld(email);
  let size = 0;
  const measure = new Transform({
    transform(chunk: Buffer, _, done) {
      size += chunk.length;
      done(
        size > maxBytes()
          ? new MailError("uploadTooLarge", {
              name: file.name,
              max: `${env.MAX_UPLOAD_MB} MB`,
            })
          : null,
        chunk,
      );
    },
  });
  try {
    await pipeline(content, measure, createWriteStream(path, { mode: 0o600 }));
  } catch (error) {
    await rm(path, { force: true });
    throw error;
  }
  const upload = {
    id,
    name: clean(file.name, 200).replaceAll(/[/\\]/g, "_") || "attachment",
    type: /^[\w.+-]+\/[\w.+-]+$/.test(file.type)
      ? file.type
      : "application/octet-stream",
    size,
    ...(file.cid ? { cid: safeCid(file.cid) } : {}),
  };
  await writeFile(`${path}.json`, JSON.stringify(upload), { mode: 0o600 });
  return upload;
}

export async function getUploads(
  email: string,
  ids: string[],
): Promise<(Upload & { path: string })[]> {
  return Promise.all(
    ids.map(async (id) => {
      const path = pathOf(email, id);
      try {
        const upload = JSON.parse(
          await readFile(`${path}.json`, "utf8"),
        ) as Upload;
        // Whoever is still writing keeps the files.
        const now = new Date();
        await Promise.all([
          utimes(path, now, now),
          utimes(`${path}.json`, now, now),
        ]);
        return { ...upload, path };
      } catch (error) {
        throw new MailError("uploadGone", {}, error);
      }
    }),
  );
}

export const deleteUploads = (email: string, ids: string[]) =>
  Promise.all(
    ids
      .filter((id) => ID.test(id))
      .flatMap((id) => {
        const path = pathOf(email, id);
        return [rm(path, { force: true }), rm(`${path}.json`, { force: true })];
      }),
  );

/** Files of mails that were never sent. Their drafts contain them as well. */
async function removeOld(email: string) {
  const folder = folderOf(email);
  for (const name of await readdir(folder).catch(() => [])) {
    const path = join(folder, name);
    const info = await stat(path).catch(() => null);
    if (info && Date.now() - info.mtimeMs > DAYS * 86_400_000)
      await rm(path, { force: true });
  }
}
