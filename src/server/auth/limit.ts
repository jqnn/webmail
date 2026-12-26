import "server-only";

import { shared } from "~/server/shared";

const WINDOW = 10 * 60_000;
const attempts = shared(
  "attempts",
  () => new Map<string, { count: number; until: number }>(),
);

/**
 * Slows down password guessing. For the mail server every sign-in comes from
 * this container, so without a limit here its own protection would lock out
 * everyone at once. Counted per mailbox, because the address of the visitor
 * could be forged behind a proxy.
 */
export function limited(key: string, max: number): boolean {
  const entry = attempts.get(key);
  return !!entry && entry.until > Date.now() && entry.count >= max;
}

export function recordFailure(key: string) {
  const now = Date.now();
  if (attempts.size > 5000)
    for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k);
  const entry = attempts.get(key);
  if (entry && entry.until > now) entry.count++;
  else attempts.set(key, { count: 1, until: now + WINDOW });
}

export const clearFailures = (key: string) => attempts.delete(key);
