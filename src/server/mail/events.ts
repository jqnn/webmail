import "server-only";

import { shared } from "~/server/shared";

/** Tells open browser tabs that lists have to be fetched again. */
export type MailEvent = { folders: string[] };
type Listener = (event: MailEvent) => void;

const listeners = shared("events", () => new Map<string, Set<Listener>>());

export function listen(email: string, listener: Listener): () => void {
  const all = listeners.get(email) ?? new Set();
  listeners.set(email, all.add(listener));
  return () => {
    all.delete(listener);
    if (!all.size) listeners.delete(email);
  };
}

export const announce = (email: string, folders: string[]) =>
  listeners.get(email)?.forEach((listener) => listener({ folders }));
