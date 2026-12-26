import "server-only";

import { fromScript, NO_FILTERS, toScript, type Filters } from "~/lib/filter";
import { ownAddresses } from "./account";
import type { Credentials } from "./imap";
import { withSieve, type ManageSieve } from "./managesieve";

/** Name of the script on the mail server that belongs to the webmail. */
const NAME = "webmail";
/** Under this name, Dovecot keeps a filter that was not managed before. */
const UNMANAGED = "dovecot.orig";

async function read(client: ManageSieve) {
  const scripts = await client.list();
  const active = scripts.find((script) => script.active)?.name ?? null;
  const names = scripts.map(({ name }) => name);
  const source = names.includes(NAME) ? await client.get(NAME) : null;
  const own = source === null ? null : fromScript(source);
  const filters = own ?? NO_FILTERS;
  // Only one script can be active. One from another program would no longer
  // run as soon as this one does, so this one calls it.
  const include = new Set(filters.include.filter((n) => names.includes(n)));
  if (active && active !== NAME) include.add(active);
  return {
    names,
    /** Someone else has written a script with this name. */
    foreign: own ? null : source,
    active: active === NAME,
    filters: { ...filters, include: [...include] },
  };
}

export const getFilters = (credentials: Credentials) =>
  withSieve(credentials, async (client) => {
    const { filters, active } = await read(client);
    return {
      ...filters,
      /** Rules exist, but another program has turned them off. */
      off: !active && (filters.rules.length > 0 || filters.vacation !== null),
    };
  });

/** Changes only what is given, so that the parts can be saved on their own. */
export const saveFilters = (
  credentials: Credentials,
  change: Partial<Filters>,
) =>
  withSieve(credentials, async (client) => {
    const own = await ownAddresses(credentials.email);
    const { names, foreign, active, filters } = await read(client);
    const next = { ...filters, ...change };
    if (foreign !== null) {
      const backup = `${NAME}-old`;
      await client.put(backup, foreign);
      if (active) next.include = [...next.include, backup];
    }
    await client.put(NAME, toScript(next, own));
    if (active) return;
    await client.activate(NAME);
    if (names.includes(UNMANAGED)) return;
    // Only now does the server reveal that there was a filter all along.
    const found = (await client.list()).some(({ name }) => name === UNMANAGED);
    if (!found) return;
    next.include = [...next.include, UNMANAGED];
    await client.put(NAME, toScript(next, own));
  });

/** New addresses also have to be known to the vacation notice. */
export async function refreshFilters(credentials: Credentials) {
  const { vacation, off } = await getFilters(credentials);
  if (vacation && !off) await saveFilters(credentials, {});
}
