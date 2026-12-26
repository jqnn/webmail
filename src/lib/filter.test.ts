import { describe, expect, it } from "bun:test";

import {
  fromScript,
  isAway,
  NO_FILTERS,
  toScript,
  type Filters,
  type Rule,
  type Vacation,
} from "./filter";

const rule = (change: Partial<Rule>): Rule => ({
  id: "1",
  name: "",
  on: true,
  match: "all",
  conditions: [],
  folder: null,
  seen: false,
  flagged: false,
  forward: null,
  ...change,
});
const away: Vacation = {
  on: true,
  from: "2026-12-27",
  until: "2027-07-01",
  zone: "Europe/Berlin",
  subject: "Weg",
  text: 'Bin "weg"\nbis Juli\\',
};
/** The script without the lines that describe it. */
const script = (change: Partial<Filters>) =>
  toScript({ ...NO_FILTERS, ...change }, ["mira@a.example"])
    .split("\r\n")
    .slice(2)
    .join("\n");

describe("rules", () => {
  it("become a script and can be read from it again", () => {
    const filters: Filters = {
      rules: [rule({ folder: "Ärger/\u2028\n", conditions: [] })],
      vacation: away,
      include: ["alt"],
    };
    expect(fromScript(toScript(filters, []))).toEqual(filters);
    expect(fromScript("keep;")).toBeNull();
    expect(fromScript("# webmail {kaputt")).toBeNull();
  });

  it("move, mark and forward", () => {
    expect(
      script({
        rules: [
          rule({
            match: "any",
            conditions: [
              { field: "from", test: "is", value: "a@b.example" },
              { field: "subject", test: "not", value: "x" },
            ],
            folder: 'Mit "Zeichen\\',
            seen: true,
            forward: "c@d.example",
          }),
        ],
      }),
    ).toBe(
      `require ["copy", "fileinto", "imap4flags", "mailbox"];
if anyof(address :all :is "from" ["a@b.example"], not header :contains "subject" ["x"]) {
  addflag ["\\\\Seen"];
  redirect :copy "c@d.example";
  fileinto :create "Mit \\"Zeichen\\\\";
  stop;
}
`,
    );
  });

  it("find words with umlauts in every spelling", () => {
    expect(
      script({
        rules: [
          rule({
            flagged: true,
            conditions: [{ field: "body", test: "contains", value: "Übung" }],
          }),
        ],
      }),
    ).toContain('["Übung", "übung", "ÜBUNG"]');
  });

  it("never turn into a rule for every mail by accident", () => {
    const conditions = [{ field: "to", test: "is", value: " " }] as const;
    expect(
      script({ rules: [rule({ seen: true, conditions: [...conditions] })] }),
    ).not.toContain("if");
    expect(script({ rules: [rule({ seen: true })] })).toContain("if true {");
    expect(script({ rules: [rule({ seen: true, on: false })] })).toBe("\n");
  });

  it("only ask for what they need", () => {
    expect(
      script({
        rules: [
          rule({
            seen: true,
            conditions: [
              {
                field: "subject",
                test: "is",
                value: "include fileinto :value ",
              },
            ],
          }),
        ],
      }),
    ).toStartWith('require ["imap4flags"];');
  });
});

describe("vacation notice", () => {
  it("comes first and knows its days, also in summer", () => {
    const text = script({ vacation: away, include: ["alt"] });
    expect(text).toContain(
      '(currentdate :zone "+0100" :value "ge" "date" "2026-12-27", currentdate :zone "+0200" :value "le" "date" "2027-07-01"',
    );
    expect(text).toContain(':subject "Weg" "Bin \\"weg\\"\nbis Juli\\\\";');
    expect(text.indexOf("vacation :")).toBeLessThan(text.indexOf("include :"));
    expect(script({ vacation: { ...away, on: false } })).toBe("\n");
  });

  it("is only shown on its days", () => {
    const at = (time: string) => isAway(away, new Date(time));
    // Half past midnight in Berlin.
    expect(at("2026-12-26T23:30:00Z")).toBe(true);
    expect(at("2026-12-26T22:30:00Z")).toBe(false);
    expect(at("2027-07-01T21:30:00Z")).toBe(true);
    expect(at("2027-07-01T22:30:00Z")).toBe(false);
    expect(isAway({ ...away, from: null, until: null })).toBe(true);
    expect(isAway(null)).toBe(false);
  });
});
