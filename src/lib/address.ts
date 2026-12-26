import type { Person } from "./mail";

export const isAddress = (text: string) =>
  /^[^\s@<>,;"()[\]\\]+@[^\s@<>,;"()[\]\\]+\.[^\s@<>,;"()[\]\\.]{2,}$/.test(
    text,
  );

/**
 * Splits what someone types or pastes into a recipient field:
 * `Ruth <ruth@a.example>, "Vogt, Jana" <vogt@b.example>; theo@c.example`.
 * What is not an address comes back as rest.
 */
export function parsePeople(text: string): { people: Person[]; rest: string } {
  const people: Person[] = [];
  const rest: string[] = [];
  const entries = text.match(/(?:"(?:[^"\\]|\\.)*"|<[^>]*>|[^,;\n"<])+/g) ?? [];
  for (const entry of entries) {
    const piece = entry.trim();
    if (!piece) continue;
    const angled = /^(.*?)\s*<([^>]+)>$/.exec(piece);
    const address = (angled ? angled[2]! : piece).trim();
    const name = (angled?.[1] ?? "")
      .trim()
      .replace(/^"(.*)"$/, "$1")
      .replace(/\\(.)/g, "$1");
    if (isAddress(address)) people.push({ name, address });
    // Several addresses with nothing but spaces in between.
    else if (!angled && address.split(/\s+/).every(isAddress))
      for (const one of address.split(/\s+/))
        people.push({ name: "", address: one });
    else rest.push(piece);
  }
  return { people, rest: rest.join(", ") };
}
