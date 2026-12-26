import "server-only";

import type { TRPC_ERROR_CODE_KEY } from "@trpc/server/rpc";

import type { I18n } from "~/i18n";
import type { Messages } from "~/i18n";

type Key = keyof Messages["errors"];

const CODES: Partial<Record<Key, TRPC_ERROR_CODE_KEY>> = {
  signIn: "UNAUTHORIZED",
  tooMany: "TOO_MANY_REQUESTS",
  unreachable: "BAD_GATEWAY",
  certificate: "BAD_GATEWAY",
  noSieve: "BAD_GATEWAY",
  gone: "NOT_FOUND",
  noFolder: "NOT_FOUND",
  ownAddress: "FORBIDDEN",
};

/** An error whose reason is known and that is explained to the person. */
export class MailError extends Error {
  readonly code: TRPC_ERROR_CODE_KEY;
  constructor(
    readonly key: Key,
    readonly values: Record<string, string> = {},
    cause?: unknown,
  ) {
    super(key, { cause });
    this.code = CODES[key] ?? "BAD_REQUEST";
  }
  text({ t }: I18n): string {
    return t(`errors.${this.key}` as never, this.values as never);
  }
}

type Failure = {
  code?: string;
  message?: string;
  authenticationFailed?: boolean;
  serverResponseCode?: string;
};

const CERTIFICATE =
  /CERT|SELF_SIGNED|ALTNAME|UNABLE_TO_(VERIFY|GET_ISSUER)|LEAF_SIGNATURE/;
const NETWORK =
  /^(E(CONN|TIME|HOST|NET|NOTFOUND|AI_AGAIN|PIPE|SOCKET|DNS|TLS)|NoConnection|StateLogout|ClosedAfter|LockTimeout|CONNECT_TIMEOUT|GREETING_TIMEOUT|UPGRADE_TIMEOUT)/i;

/** Recognises what went wrong between us and the mail server. */
export function explain(error: unknown): unknown {
  if (error instanceof MailError) return error;
  const { code = "", message = "", ...more } = (error ?? {}) as Failure;
  if (more.authenticationFailed) return new MailError("signIn", {}, error);
  if (more.serverResponseCode === "OVERQUOTA")
    return new MailError("quota", {}, error);
  if (["NONEXISTENT", "TRYCREATE"].includes(more.serverResponseCode ?? ""))
    return new MailError("noFolder", {}, error);
  if (CERTIFICATE.test(code) || /certificate|altname/i.test(message))
    return new MailError("certificate", {}, error);
  if (NETWORK.test(code)) return new MailError("unreachable", {}, error);
  return error;
}
