import "server-only";

import { createHash } from "node:crypto";
import { ImapFlow } from "imapflow";

import { env } from "~/env";
import { explain, MailError } from "~/server/errors";
import { log } from "~/server/log";
import { shared } from "~/server/shared";

export type Credentials = { email: string; password: string };

/** docker-mailserver allows 10 connections per mailbox and address. */
const MAX_CONNECTIONS = 4;
/** Signing in takes longest, so connections stay open for a while. */
const KEEP_OPEN = 3 * 60_000;

type Pool = {
  idle: { client: ImapFlow; timer: NodeJS.Timeout }[];
  open: number;
  waiting: (() => void)[];
};
const pools = shared("imap", () => new Map<string, Pool>());

/** One pool per mailbox. A changed password starts a new one. */
const poolKey = ({ email, password }: Credentials) =>
  `${email} ${createHash("sha256").update(password).digest("hex")}`;

export const tls = {
  rejectUnauthorized: env.MAIL_TLS_VERIFY,
  servername: env.MAIL_TLS_NAME,
};

const imapTls =
  (env.IMAP_SECURITY ?? (env.IMAP_PORT === 993 ? "tls" : "starttls")) === "tls";

export async function connect(
  { email, password }: Credentials,
  options: { watching?: boolean } = {},
): Promise<ImapFlow> {
  const client = new ImapFlow({
    host: env.IMAP_HOST ?? env.MAIL_HOST,
    port: env.IMAP_PORT,
    secure: imapTls,
    // Never sends the password over an unprotected connection.
    doSTARTTLS: imapTls ? undefined : true,
    servername: env.MAIL_TLS_NAME,
    auth: { user: email, pass: password },
    tls,
    logger: false,
    disableAutoIdle: !options.watching,
    autoIdleDelay: 200,
    // Some routers forget connections on which nothing happens.
    maxIdleTime: 5 * 60_000,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    clientInfo: { name: "webmail" },
  });
  // Without a listener, a lost connection would end the whole process.
  client.on("error", (error) =>
    log.warn("imap", "connection lost", { reason: error.message }),
  );
  try {
    await client.connect();
  } catch (error) {
    client.close();
    const known = explain(error);
    if (!(known instanceof MailError && known.key === "signIn"))
      log.warn("imap", "no connection to the mail server", {
        host: client.host,
        port: client.port,
        security: imapTls ? "tls" : "starttls",
        reason: error,
      });
    throw known;
  }
  return client;
}

function release(pool: Pool, client: ImapFlow) {
  if (client.usable) {
    const timer = setTimeout(() => {
      pool.idle = pool.idle.filter((entry) => entry.client !== client);
      pool.open--;
      void client.logout().catch(() => client.close());
    }, KEEP_OPEN);
    timer.unref();
    pool.idle.push({ client, timer });
  } else {
    client.close();
    pool.open--;
  }
  pool.waiting.shift()?.();
}

async function take(credentials: Credentials): Promise<[Pool, ImapFlow]> {
  const key = poolKey(credentials);
  let pool = pools.get(key);
  if (!pool) pools.set(key, (pool = { idle: [], open: 0, waiting: [] }));
  for (;;) {
    const entry = pool.idle.pop();
    if (entry) {
      clearTimeout(entry.timer);
      if (entry.client.usable) return [pool, entry.client];
      pool.open--;
      continue;
    }
    if (pool.open < MAX_CONNECTIONS) {
      pool.open++;
      try {
        return [pool, await connect(credentials)];
      } catch (error) {
        pool.open--;
        pool.waiting.shift()?.();
        throw error;
      }
    }
    await new Promise<void>((next) => pool.waiting.push(next));
  }
}

/** Runs something on a connection of its own from the pool. */
export async function withImap<T>(
  credentials: Credentials,
  run: (client: ImapFlow) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const [pool, client] = await take(credentials);
    try {
      return await run(client);
    } catch (error) {
      // The server had closed the connection before anything was sent on it.
      if (attempt < 3 && (error as { code?: string }).code === "NoConnection")
        continue;
      throw explain(error);
    } finally {
      release(pool, client);
    }
  }
}

/**
 * A connection only learns what others have changed in its open folder when it
 * asks. Until then, even the numbers of that folder are outdated.
 */
export async function refresh(client: ImapFlow) {
  if (client.mailbox) await client.noop();
}

/** The same with an open folder. */
export const withMailbox = <T>(
  credentials: Credentials,
  path: string,
  run: (client: ImapFlow) => Promise<T>,
): Promise<T> =>
  withImap(credentials, async (client) => {
    const wasOpen = client.mailbox && client.mailbox.path === path;
    const lock = await client.getMailboxLock(path).catch((error: unknown) => {
      const known = explain(error);
      if (known instanceof MailError) throw known;
      const { responseStatus } = error as { responseStatus?: string };
      throw responseStatus === "NO"
        ? new MailError("noFolder", {}, error)
        : error;
    });
    try {
      if (wasOpen) await refresh(client);
      return await run(client);
    } finally {
      lock.release();
    }
  });

/** IMAP writes many mails as "3:7,9". Keeps long commands short. */
export function uidSet(uids: number[]): string {
  const sorted = [...new Set(uids)].sort((a, b) => a - b);
  const ranges: string[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i]!;
    while (sorted[i + 1] === sorted[i]! + 1) i++;
    ranges.push(start === sorted[i] ? `${start}` : `${start}:${sorted[i]}`);
  }
  return ranges.join(",");
}
