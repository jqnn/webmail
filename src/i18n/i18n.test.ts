import { describe, expect, it } from "bun:test";
import {
  parse,
  TYPE,
  type MessageFormatElement,
} from "@formatjs/icu-messageformat-parser";

import { de } from "~/test/setup";
import { ageOf } from "~/lib/format";
import { LOCALES, pickLocale } from "./config";
import { MESSAGES } from "./messages";

const flatten = (node: object, path = ""): [string, string][] =>
  Object.entries(node).flatMap(([key, value]: [string, unknown]) =>
    typeof value === "string"
      ? [[path + key, value]]
      : flatten(value as object, `${path}${key}.`),
  );

/** Names of the placeholders in a text. */
const names = (nodes: MessageFormatElement[]): string[] =>
  nodes.flatMap((n) => {
    if (n.type === TYPE.literal || n.type === TYPE.pound) return [];
    if (n.type === TYPE.select || n.type === TYPE.plural)
      return [
        n.value,
        ...Object.values(n.options).flatMap((o) => names(o.value)),
      ];
    return [n.value];
  });

describe("Messages", () => {
  const source = new Map(flatten(MESSAGES.de));

  it.each([...LOCALES])("%s has the same keys, none is empty", (locale) => {
    const texts = flatten(MESSAGES[locale]);
    expect(texts.map(([key]) => key).sort()).toEqual([...source.keys()].sort());
    expect(texts.filter(([, text]) => !text.trim())).toEqual([]);
  });

  it.each([...LOCALES])("%s has the same placeholders", (locale) => {
    const other = flatten(MESSAGES[locale]).filter(
      ([key, text]) =>
        [...new Set(names(parse(text)))].sort().join() !==
        [...new Set(names(parse(source.get(key)!)))].sort().join(),
    );
    expect(other).toEqual([]);
  });
});

it("counts moved mails", () => {
  expect(de.t("moved.archive", { count: 1 })).toBe("Archiviert");
  expect(de.t("moved.folder", { count: 3, name: "Rechnungen" })).toBe(
    "3 Mails nach Rechnungen verschoben",
  );
});

describe("formats", () => {
  const at = (day: number, hour = 12) =>
    new Date(2026, 11, day, hour).getTime();
  it("groups by calendar day, not by 24 hours", () => {
    const now = at(26, 1);
    expect(ageOf(at(25, 23), now)).toBe("yesterday");
    expect(ageOf(at(26, 0), now)).toBe("today");
    expect(ageOf(at(20), now)).toBe("week");
    expect(ageOf(at(19), now)).toBe("older");
    // A wrong clock at the sender must not create a group of its own.
    expect(ageOf(at(28), now)).toBe("today");
  });
  it("writes times and sizes", () => {
    expect(de.listTime(at(26, 9), at(26))).toBe("09:00");
    expect(de.listTime(at(21), at(26))).toBe("21. Dez.");
    expect(de.listTime(new Date(2024, 2, 5).getTime(), at(26))).toBe(
      "05.03.2024",
    );
    expect(de.bytes(2_400_000)).toBe("2,3 MB");
    expect(de.bytes(0)).toBe("0 Byte");
  });
});

describe("pickLocale", () => {
  it.each([
    ["de-DE,de;q=0.9,en;q=0.8", "de"],
    ["fr-FR,en;q=0.5,de;q=0.9", "de"],
    ["de;q=0,en", "en"],
    [null, "en"],
  ] as const)("%p gives %p", (accepted, expected) => {
    expect(pickLocale(accepted)).toBe(expected);
  });
});
