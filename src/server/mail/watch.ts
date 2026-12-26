import "server-only";

import type { ImapFlow } from "imapflow";

import { db } from "~/server/db";
import { MailError } from "~/server/errors";
import { log } from "~/server/log";
import { shared } from "~/server/shared";
import { connect, type Credentials } from "./imap";
import { syncFolder } from "./sync";

type Watch = { tabs: number; stop: () => void; end?: NodeJS.Timeout };
const watches = shared("watches", () => new Map<string, Watch>());

/**
 * Lets the mail server report new mails in the inbox, for as long as a tab is
 * open. All tabs of a mailbox share one connection.
 */
export function watchInbox(credentials: Credentials): () => void {
  const { email } = credentials;
  const watch = watches.get(email) ?? start(credentials);
  watches.set(email, watch);
  watch.tabs++;
  clearTimeout(watch.end);
  return () => {
    watch.tabs--;
    // Reloading a page must not end the connection.
    if (!watch.tabs)
      watch.end = setTimeout(() => {
        watches.delete(email);
        watch.stop();
      }, 30_000);
  };
}

function start(credentials: Credentials): Watch {
  let client: ImapFlow | null = null;
  let stopped = false;
  let failures = 0;
  let soon: NodeJS.Timeout | undefined;

  const look = () => {
    clearTimeout(soon);
    // Several reports belong to one change.
    soon = setTimeout(() => {
      void syncFolder(credentials, "INBOX").catch(() => undefined);
    }, 150);
  };
  const open = async () => {
    if (stopped) return;
    try {
      client = await connect(credentials, { watching: true });
      if (stopped) return client.close();
      client.on("exists", look);
      client.on("expunge", look);
      client.on("flags", look);
      client.once("close", again);
      await client.mailboxOpen("INBOX", { readOnly: true });
      failures = 0;
      look();
    } catch (error) {
      if (error instanceof MailError && error.key === "signIn") {
        await db.session.deleteMany({ where: { email: credentials.email } });
        return;
      }
      log.warn("watch", "no connection", { reason: error });
      if (!client?.usable) again();
    }
  };
  let waiting = false;
  const again = () => {
    if (stopped || waiting) return;
    waiting = true;
    setTimeout(
      () => {
        waiting = false;
        void open();
      },
      Math.min(60_000, 1000 * 2 ** failures++),
    ).unref();
  };
  void open();
  return {
    tabs: 0,
    stop: () => {
      stopped = true;
      clearTimeout(soon);
      client?.close();
    },
  };
}
