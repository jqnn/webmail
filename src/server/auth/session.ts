import "server-only";

import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { cache } from "react";

import { env } from "~/env";
import { db } from "~/server/db";
import type { Credentials } from "~/server/mail/imap";
import { digest, seal, unseal } from "./seal";

const COOKIE = "webmail_session";
const lifetime = () => env.SESSION_DAYS * 86_400_000;

async function setCookie(token: string, expires: Date) {
  const proto = (await headers()).get("x-forwarded-proto")?.split(",")[0];
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: proto?.trim() === "https",
    path: "/",
    expires,
  });
}

export async function createSession({ email, password }: Credentials) {
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + lifetime());
  await db.account.upsert({
    where: { email },
    create: { email },
    update: { lastLoginAt: now },
  });
  await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
  await db.session.create({
    data: {
      id: digest(token),
      email,
      secret: seal(password, token),
      expiresAt,
    },
  });
  await setCookie(token, expiresAt);
}

/** Who is signed in. Looked up only once per request. */
export const getSession = cache(async (): Promise<Credentials | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({ where: { id: digest(token) } });
  if (!session || session.expiresAt < new Date()) return null;
  try {
    return {
      email: session.email,
      password: unseal(session.secret, token),
    };
  } catch {
    return null;
  }
});

/** Whoever keeps using the webmail stays signed in. Not possible in pages. */
export async function extendSession() {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return;
  const id = digest(token);
  const session = await db.session.findUnique({ where: { id } });
  const due = Date.now() + lifetime() * 0.8;
  if (!session || session.expiresAt.getTime() > due) return;
  const expiresAt = new Date(Date.now() + lifetime());
  // The cookie first: if it cannot be set here, nothing must change.
  await setCookie(token, expiresAt);
  await db.session.updateMany({ where: { id }, data: { expiresAt } });
}

/** Signs out this browser. With the last one, the cache is deleted too. */
export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  jar.delete({ name: COOKIE, path: "/" });
  if (!token) return;
  const session = await db.session.findUnique({ where: { id: digest(token) } });
  if (!session) return;
  await db.session.delete({ where: { id: session.id } });
  await forgetUnused();
}

/** Deletes cached lists of everyone who is no longer signed in anywhere. */
export async function forgetUnused() {
  const unused = {
    account: { sessions: { none: { expiresAt: { gte: new Date() } } } },
  };
  await db.mailbox.deleteMany({ where: unused });
  await db.contact.deleteMany({ where: unused });
}

/** After the password was changed on the mail server. */
export const endAllSessions = (email: string) =>
  db.session.deleteMany({ where: { email } });
