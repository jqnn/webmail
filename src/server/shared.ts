import "server-only";

const store = globalThis as unknown as Record<symbol, unknown>;

/**
 * Next loads modules several times, for pages and for API routes. What must
 * exist only once per process, such as connections, is kept here.
 */
export function shared<T>(name: string, create: () => T): T {
  const key = Symbol.for(`webmail.${name}`);
  store[key] ??= create();
  return store[key] as T;
}
