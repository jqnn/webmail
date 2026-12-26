import "server-only";

import { shared } from "~/server/shared";

const WINDOW = 10 * 60_000;
const attempts = shared(
  "attempts",
  () => new Map<string, { count: number; until: number }>(),
);
/** Attempts whose password the mail server is still checking. */
const pending = shared("pending", () => new Map<string, number>());

/**
 * Slows down password guessing. For the mail server every sign-in comes from
 * this container, so without a limit here its own protection would lock out
 * everyone at once. Counted per mailbox, because the address of the visitor
 * could be forged behind a proxy. Attempts that are still being checked count
 * as failures, otherwise many at once would all get through.
 */
export function limited(key: string, max: number): boolean {
  const entry = attempts.get(key);
  const failed = entry && entry.until > Date.now() ? entry.count : 0;
  return failed + (pending.get(key) ?? 0) >= max;
}

/** Counts an attempt until the returned function is called. */
export function begin(key: string): () => void {
  pending.set(key, (pending.get(key) ?? 0) + 1);
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    const left = (pending.get(key) ?? 1) - 1;
    if (left > 0) pending.set(key, left);
    else pending.delete(key);
  };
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
