/**
 * Brings the database up to date. Does the same as "prisma migrate deploy" and
 * keeps the same records, but the image does not need the Prisma command line
 * tool for it, which alone is almost 40 MB.
 *
 *   node server/migrate.mjs
 */
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import { databasePath } from "../prisma/path.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * @param {string} file
 * @param {string} folder
 * @returns {string[]} the migrations that were applied
 */
export function migrate(file, folder) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    // Readers do not wait for the synchronisation in the background.
    db.exec("PRAGMA journal_mode = WAL");
    db.exec(`CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
      "id"                    TEXT PRIMARY KEY NOT NULL,
      "checksum"              TEXT NOT NULL,
      "finished_at"           DATETIME,
      "migration_name"        TEXT NOT NULL,
      "logs"                  TEXT,
      "rolled_back_at"        DATETIME,
      "started_at"            DATETIME NOT NULL DEFAULT current_timestamp,
      "applied_steps_count"   INTEGER UNSIGNED NOT NULL DEFAULT 0
    )`);
    const known = new Set(
      db
        .prepare(
          `SELECT migration_name AS name FROM "_prisma_migrations"
           WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`,
        )
        .all()
        .map(({ name }) => name),
    );
    const open = readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !known.has(entry.name))
      .map((entry) => entry.name)
      .sort();
    for (const name of open) {
      const sql = readFileSync(join(folder, name, "migration.sql"), "utf8");
      // Everything or nothing: a half-applied migration could not be repeated.
      db.exec("BEGIN IMMEDIATE");
      try {
        db.exec(sql);
        db.prepare(
          `INSERT INTO "_prisma_migrations"
             (id, checksum, migration_name, started_at, finished_at, applied_steps_count)
           VALUES (?, ?, ?, ?, ?, 1)`,
        ).run(
          randomUUID(),
          createHash("sha256").update(sql).digest("hex"),
          name,
          Date.now(),
          Date.now(),
        );
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw new Error(`Database migration ${name} failed`, { cause: error });
      }
    }
    return open;
  } finally {
    db.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (existsSync(join(root, ".env"))) process.loadEnvFile(join(root, ".env"));
  const done = migrate(
    databasePath(process.env.DATABASE_URL),
    join(root, "prisma/migrations"),
  );
  if (done.length) console.log(`Applied migrations: ${done.join(", ")}`);
}
