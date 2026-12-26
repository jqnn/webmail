import { describe, expect, it } from "bun:test";

import { hasRemoteImages, isDesigned } from "./html";

// What cleaning removes depends on the browser, see html-body.tsx. Here only
// the decisions that are made from the text of a mail.
describe("hasRemoteImages", () => {
  it.each([
    '<img src="https://a.example/x.png">',
    "<img width=1 src=http://a.example/x.gif>",
    '<IMG SRC="//a.example/x.png">',
    '<td background="https://a.example/bg.png">',
    "<div style=\"background:url('https://a.example/bg.png')\">",
    '<div style="background:url(&quot;https://a.example/bg.png&quot;)">',
  ])("notices %s", (html) => expect(hasRemoteImages(html)).toBe(true));
  it.each([
    '<img src="cid:logo">',
    '<img src="data:image/png;base64,AAAA">',
    '<a href="https://a.example/x.png">Bild</a>',
    "<p>src=https://a.example</p>",
  ])("ignores %s", (html) => expect(hasRemoteImages(html)).toBe(false));
});

describe("isDesigned", () => {
  it("tells newsletters from written mails", () => {
    expect(isDesigned('<table><tr><td bgcolor="#fff">')).toBe(true);
    expect(isDesigned('<p style="color: red">Hallo</p>')).toBe(true);
    expect(isDesigned("<div>Hallo<br>Mira</div>")).toBe(false);
  });
});
