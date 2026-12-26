import "server-only";

import { pathToFileURL } from "node:url";
import { PrismaLibSql } from "@prisma/adapter-libsql";

import { env } from "~/env";
import { PrismaClient } from "../../generated/prisma/client";
import { databasePath } from "../../prisma/path";
import { shared } from "./shared";

export const db = shared(
  "db",
  () =>
    new PrismaClient({
      adapter: new PrismaLibSql(
        {
          url: pathToFileURL(databasePath(env.DATABASE_URL)).href,
          timeout: 5000,
        },
        // Times as numbers, so that lists can be sorted and continued by them.
        { timestampFormat: "unixepoch-ms" },
      ),
      log: env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    }),
);
