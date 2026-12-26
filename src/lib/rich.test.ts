import { describe, expect, it } from "bun:test";

import {
  fromText,
  isPlain,
  parseRich,
  toHtml,
  toText,
  type Rich,
  type RichNode,
} from "./rich";

const text = (value: string, ...marks: string[]): RichNode => ({
  type: "text",
  text: value,
  marks: marks.map((mark) =>
    mark.includes(":")
      ? { type: "link", attrs: { href: mark } }
      : { type: mark },
  ),
});
const p = (...content: RichNode[]): RichNode => ({
  type: "paragraph",
  content,
});
const doc = (...content: RichNode[]): Rich => ({ type: "doc", content });
const li = (...content: RichNode[]): RichNode => ({
  type: "listItem",
  content,
});

describe("plain text", () => {
  it.each([
    "",
    "Hallo\n\nzwei  Leerzeichen\n  eingerückt\n",
    "Gruß\n\n-- \nMira",
    "> zitiert\n>\n> mehr",
  ])("stays the same: %j", (value) => {
    expect(toText(fromText(value))).toBe(value);
    expect(isPlain(fromText(value))).toBe(true);
  });
  it("is enough for addresses that are written out", () => {
    expect(
      isPlain(doc(p(text("www.a.example", "https://www.a.example/")))),
    ).toBe(true);
    expect(isPlain(doc(p(text("hier", "https://a.example"))))).toBe(false);
    expect(isPlain(doc(p(text("fett", "bold"))))).toBe(false);
    expect(isPlain(doc({ type: "blockquote", content: [p()] }))).toBe(false);
  });
});

const letter = doc(
  { type: "heading", attrs: { level: 2 }, content: [text("Plan")] },
  p(
    text("Lies "),
    text("das ", "https://a.example/x"),
    text("hier", "bold", "https://a.example/x"),
    { type: "hardBreak" },
    text("und  <b>"),
  ),
  p(),
  {
    type: "orderedList",
    attrs: { start: 9 },
    content: [
      li(p(text("neun"))),
      li(p(text("zehn")), {
        type: "bulletList",
        content: [li(p(text("a"))), li(p(text("b")))],
      }),
    ],
  },
  { type: "blockquote", content: [p(text("Zitat")), p()] },
);

it("keeps the structure in plain text", () => {
  expect(toText(letter)).toBe(
    [
      "Plan",
      "Lies das hier <https://a.example/x>",
      "und  <b>",
      "",
      "9. neun",
      "10. zehn",
      "    - a",
      "    - b",
      "> Zitat",
      ">",
    ].join("\n"),
  );
});

it("writes HTML in which nothing of the text is code", () => {
  const html = toHtml(letter, null);
  expect(html).toContain(
    'Lies <a href="https://a.example/x">das <strong>hier</strong></a><br>und&nbsp; &lt;b&gt;</p>',
  );
  expect(html).toContain('<ol start="9"');
  expect(html).toContain('<p style="margin:0"><br></p>');
  expect(toHtml(doc(p(text("x", "javascript:alert(1)"))), null)).not.toContain(
    "javascript",
  );
  expect(toHtml(doc(p(text("x", 'https://a/"onclick="b'))), null)).toContain(
    'href="https://a/&quot;onclick=&quot;b"',
  );
});

it("reads signatures with and without formatting", () => {
  expect(parseRich("Mira\nLindenhof")).toEqual(fromText("Mira\nLindenhof"));
  expect(parseRich(JSON.stringify(letter))).toEqual(letter);
  expect(toText(parseRich('{"type":"doc" kaputt'))).toContain("kaputt");
});
