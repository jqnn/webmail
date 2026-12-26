/**
 * Starts the finished package in the image, otherwise "next start". Updates the
 * database first, and on shutdown sends what is still waiting to be sent.
 */
import { chownSync, existsSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { databasePath } from "../prisma/path.js";
import { migrate } from "./migrate.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const packaged = existsSync(join(root, "server.js"));
if (!packaged && existsSync(join(root, ".env")))
  process.loadEnvFile(join(root, ".env"));

/**
 * Docker creates a mounted folder as root. So the container starts as root,
 * hands over the folder and continues without any special rights. Those who set
 * `user:` themselves are not affected.
 */
function dropRights(folder = "/data", id = 1000) {
  if (process.getuid?.() !== 0) return;
  /** @param {string} path */
  const handOver = (path) => {
    chownSync(path, id, id);
    if (statSync(path).isDirectory())
      for (const name of readdirSync(path)) handOver(join(path, name));
  };
  if (existsSync(folder) && statSync(folder).uid === 0) handOver(folder);
  process.setgroups?.([]);
  process.setgid?.(id);
  process.setuid?.(id);
}

try {
  if (packaged) dropRights(process.env.DATA_DIR);
  if (!process.env.MAIL_HOST)
    throw new Error("MAIL_HOST is missing: the address of your mail server");
  const done = migrate(
    databasePath(process.env.DATABASE_URL),
    join(root, "prisma/migrations"),
  );
  if (done.length) console.log(`Applied migrations: ${done.join(", ")}`);
} catch (error) {
  console.error(error);
  process.exit(1);
}

process.env.NEXT_MANUAL_SIG_HANDLE = "true";
let stopping = false;
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    // Set by src/server/mail/outbox.ts as soon as something is waiting.
    /** @type {Promise<unknown> | undefined} */
    const flushed = /** @type {any} */ (globalThis).webmailFlush?.();
    // Docker waits for 10 seconds before it ends the process.
    void Promise.race([
      flushed,
      new Promise((done) => setTimeout(done, 9000)),
    ]).finally(() => process.exit(0));
  });

if (packaged) {
  // Path as a variable: this file only exists in the finished package.
  const server = join(root, "server.js");
  await import(server);
} else {
  process.argv.splice(2, Infinity, "start");
  await import("next/dist/bin/next");
}
