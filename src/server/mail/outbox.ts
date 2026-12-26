import "server-only";

import { randomUUID } from "node:crypto";
import { createTransport } from "nodemailer";

import { env } from "~/env";
import { db } from "~/server/db";
import { explain, MailError } from "~/server/errors";
import { log } from "~/server/log";
import { shared } from "~/server/shared";
import { build, removeDraft, saveDraft, store, type Letter } from "./compose";
import { tls, uidSet, withMailbox, type Credentials } from "./imap";
import { deleteUploads } from "./uploads";

/** What became of a mail. "cancelled": it was taken back in time. */
export type Outcome =
  /** `refused`: who does not get it, although the others do. */
  | { state: "sent"; refused: MailError | null }
  | { state: "cancelled" }
  | { state: "failed"; error: unknown };

type Waiting = {
  email: string;
  draft: number | undefined;
  outcome: Promise<Outcome>;
  sendNow: () => void;
  cancel: () => boolean;
};
const outbox = shared("outbox", () => new Map<string, Waiting>());

const transport = ({ email, password }: Credentials) =>
  createTransport({
    host: env.SMTP_HOST ?? env.MAIL_HOST,
    port: env.SMTP_PORT,
    secure:
      (env.SMTP_SECURITY ?? (env.SMTP_PORT === 465 ? "tls" : "starttls")) ===
      "tls",
    // Never sends the password over an unprotected connection.
    requireTLS: true,
    auth: { user: email, pass: password },
    tls,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 120_000,
  });

/**
 * Sends a mail after a short while in which it can still be taken back. Until
 * then it lies in the drafts folder, so that it is never lost: neither if the
 * mail server refuses it nor if this server stops.
 */
export async function send(credentials: Credentials, letter: Letter) {
  if (!letter.to.length && !letter.cc.length && !letter.bcc.length)
    throw new MailError("noRecipient");
  const { draft } = await saveDraft(credentials, letter);
  const id = randomUUID();
  let start!: () => void;
  let cancelled = false;
  let started = false;
  const outcome = new Promise<void>((go) => {
    const timer = setTimeout(go, env.UNDO_SECONDS * 1000);
    start = () => {
      clearTimeout(timer);
      go();
    };
  })
    .then(async (): Promise<Outcome> => {
      if (cancelled) return { state: "cancelled" };
      started = true;
      return {
        state: "sent",
        refused: await deliver(credentials, letter, draft),
      };
    })
    .catch((error: unknown): Outcome => {
      log.warn("send", "a mail was not sent", { reason: error });
      return { state: "failed", error };
    });
  outbox.set(id, {
    email: credentials.email,
    draft,
    outcome,
    sendNow: start,
    cancel: () => {
      if (started) return false;
      cancelled = true;
      start();
      return true;
    },
  });
  // Long enough for the browser to ask, even after a short interruption.
  void outcome.finally(() =>
    setTimeout(() => outbox.delete(id), 10 * 60_000).unref(),
  );
  return { id, draft, seconds: env.UNDO_SECONDS };
}

const find = ({ email }: Credentials, id: string) => {
  const waiting = outbox.get(id);
  return waiting?.email === email ? waiting : undefined;
};

/** Takes a mail back. The draft can then be opened again. */
export const cancel = (credentials: Credentials, id: string) => {
  const waiting = find(credentials, id);
  return waiting?.cancel()
    ? { cancelled: true as const, draft: waiting.draft }
    : { cancelled: false as const };
};

/** Waits until it is certain what became of a mail. */
export const outcomeOf = async (
  credentials: Credentials,
  id: string,
): Promise<Outcome | null> => (await find(credentials, id)?.outcome) ?? null;

type SmtpError = {
  code?: string;
  responseCode?: number;
  response?: string;
  command?: string;
  rejected?: string[];
};

function explainSmtp(error: unknown, from: string): unknown {
  const known = explain(error);
  if (known instanceof MailError) return known;
  const { code, responseCode, response = "", rejected } = error as SmtpError;
  if (code === "EAUTH") return new MailError("signIn", {}, error);
  // "550 5.1.1 <x@y>: Recipient address rejected: User unknown"
  const reason = response.replace(/^\d{3}[ -](?:\d\.\d+\.\d+ )?/, "").trim();
  if (responseCode === 552 || /size/i.test(response))
    return new MailError("mailTooLarge", {}, error);
  if (/sender address rejected/i.test(response))
    return new MailError("senderRejected", { address: from }, error);
  if (rejected?.length)
    return new MailError(
      "recipientRejected",
      {
        address: rejected.join(", "),
        reason: reason.replace(/^<[^>]*>: /, ""),
      },
      error,
    );
  return reason ? new MailError("sendFailed", { reason }, error) : error;
}

async function deliver(
  credentials: Credentials,
  letter: Letter,
  draft: number | undefined,
): Promise<MailError | null> {
  const mail = await build(credentials, letter);
  const smtp = transport(credentials);
  let refused: MailError | null = null;
  try {
    const { rejected } = await smtp.sendMail({
      envelope: { from: mail.from, to: mail.recipients },
      raw: mail.raw,
    });
    if (rejected.length)
      refused = new MailError("notToAll", {
        address: rejected.join(", "),
      });
  } catch (error) {
    throw explainSmtp(error, mail.from);
  } finally {
    smtp.close();
  }

  // From here on the mail is sent. Whatever fails now must not look as if it
  // were not, or it would be sent twice.
  const step = async (name: string, run: () => Promise<unknown>) => {
    for (let attempt = 1; attempt <= 3; attempt++)
      try {
        await run();
        return;
      } catch (error) {
        log.warn("send", `${name} failed`, { attempt, reason: error });
        await new Promise((next) => setTimeout(next, 500 * attempt));
      }
  };
  await step("saving the copy", () =>
    store(credentials, "sent", mail.copy ?? mail.raw, ["\\Seen"]),
  );
  if (draft)
    await step("removing the draft", () => removeDraft(credentials, draft));
  await step("removing attachments", () =>
    deleteUploads(credentials.email, letter.attachments),
  );
  if (letter.inReplyTo)
    await step("marking as answered", () =>
      markAnswered(credentials, letter.inReplyTo!),
    );
  return refused;
}

async function markAnswered(credentials: Credentials, messageId: string) {
  const mails = await db.message.findMany({
    where: { messageId, mailbox: { email: credentials.email } },
    include: { mailbox: { select: { path: true } } },
  });
  for (const { uid, mailbox } of mails)
    await withMailbox(credentials, mailbox.path, (client) =>
      client.messageFlagsAdd(uidSet([uid]), ["\\Answered"], { uid: true }),
    );
  await db.message.updateMany({
    where: { id: { in: mails.map(({ id }) => id) } },
    data: { answered: true },
  });
}

/** Called by server/start.mjs before the process ends. */
(globalThis as { webmailFlush?: () => Promise<unknown> }).webmailFlush = () => {
  const waiting = [...outbox.values()];
  waiting.forEach(({ sendNow }) => sendNow());
  return Promise.allSettled(waiting.map(({ outcome }) => outcome));
};
