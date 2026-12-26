import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
} from "node:crypto";

/**
 * The mail password is needed for as long as someone is signed in. It is
 * encrypted with a key made from the cookie, which is stored nowhere on the
 * server: a stolen database contains neither passwords nor valid sessions.
 */
const keyOf = (token: string) =>
  Buffer.from(hkdfSync("sha256", token, "", "webmail password", 32));

export const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export function seal(plain: string, token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(token), iv);
  const body = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function unseal(sealed: string, token: string): string {
  const raw = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    keyOf(token),
    raw.subarray(0, 12),
  );
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([
    decipher.update(raw.subarray(28)),
    decipher.final(),
  ]).toString("utf8");
}
