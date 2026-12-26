import { describe, expect, it } from "bun:test";

import { isAddress, parsePeople } from "./address";
import { contactsOf, countsForContacts } from "./contacts";
import {
  forwardSubject,
  quoted,
  replyFrom,
  replyHeaders,
  replyRecipients,
  replySubject,
} from "./reply";
import { partsOf, type Structure } from "./structure";
import { links, sections } from "./text";
import { threadKey } from "./thread";

const p = (address: string, name = "") => ({ name, address });

describe("threadKey", () => {
  it("takes the first mail of the conversation", () => {
    const messageId = "<3@x>";
    expect(threadKey({ messageId, references: "<1@x>\r\n <2@x>" })).toBe(
      "<1@x>",
    );
    expect(threadKey({ messageId, inReplyTo: "<2@x>" })).toBe("<2@x>");
    expect(threadKey({ messageId, references: "  ", inReplyTo: "" })).toBe(
      messageId,
    );
  });
});

describe("parsePeople", () => {
  it("reads lists with names, quotes and semicolons", () => {
    expect(
      parsePeople(
        'Ruth <ruth@a.example>, "Vogt, Jana" <vogt@b.example>; theo@c.example',
      ),
    ).toEqual({
      people: [
        p("ruth@a.example", "Ruth"),
        p("vogt@b.example", "Vogt, Jana"),
        p("theo@c.example"),
      ],
      rest: "",
    });
    expect(parsePeople("a@b.example c@d.example").people).toHaveLength(2);
  });
  it("returns what is not an address", () => {
    expect(parsePeople("theo, x@y.example")).toEqual({
      people: [p("x@y.example")],
      rest: "theo",
    });
    expect(isAddress("a@b")).toBe(false);
    expect(isAddress("a@b.example\nBcc: c@d.example")).toBe(false);
  });
});

describe("reply", () => {
  const own = ["mira@l.example", "post@l.example"];
  const mail = {
    from: p("theo@b.example", "Theo"),
    replyTo: [],
    to: [p("post+silvester@l.example"), p("lea@o.example")],
    cc: [p("LEA@o.example"), p("nils@a.example")],
    subject: "AW: Re: Silvester",
    messageId: "<2@x>",
    references: ["<1@x>"],
  };
  it("goes to the sender or to everyone but oneself", () => {
    expect(replyRecipients(mail, own, false)).toEqual({
      to: [mail.from],
      cc: [],
    });
    expect(replyRecipients(mail, own, true).cc).toEqual([
      p("lea@o.example"),
      p("nils@a.example"),
    ]);
  });
  it("respects Reply-To and continues own mails", () => {
    const list = p("liste@x.example");
    expect(
      replyRecipients({ ...mail, replyTo: [list] }, own, false).to,
    ).toEqual([list]);
    const sent = { ...mail, from: p("mira@l.example"), to: [mail.from] };
    expect(replyRecipients(sent, own, false).to).toEqual([mail.from]);
    expect(replyFrom(sent, own)).toBe("mira@l.example");
  });
  it("answers from the address that was written to", () => {
    expect(replyFrom(mail, own)).toBe("post@l.example");
    expect(replyFrom({ ...mail, to: [], cc: [] }, own)).toBeNull();
  });
  it("does not pile up prefixes", () => {
    expect(replySubject(mail.subject)).toBe("Re: Silvester");
    expect(forwardSubject("WG: Fwd: Rechnung")).toBe("Fwd: Rechnung");
    expect(replySubject("Reise: Plan")).toBe("Re: Reise: Plan");
  });
  it("keeps the conversation together, even a long one", () => {
    expect(replyHeaders(mail).references).toEqual(["<1@x>", "<2@x>"]);
    const long = Array.from({ length: 50 }, (_, i) => `<${i}@x>`);
    const { references } = replyHeaders({
      messageId: "<50@x>",
      references: long,
    });
    expect(references).toHaveLength(21);
    expect(references[0]).toBe("<0@x>");
    expect(references.at(-1)).toBe("<50@x>");
  });
  it("quotes", () => {
    expect(quoted("a\n\n> b\n")).toBe("> a\n>\n>> b");
  });
});

describe("partsOf", () => {
  const leaf = (part: string, type: string, more = {}): Structure => ({
    part,
    type,
    ...more,
  });
  it("finds text, embedded images and attachments", () => {
    const parts = partsOf({
      type: "multipart/mixed",
      childNodes: [
        {
          type: "multipart/alternative",
          childNodes: [
            leaf("1.1", "text/plain"),
            {
              type: "multipart/related",
              childNodes: [
                leaf("1.2.1", "text/html"),
                leaf("1.2.2", "image/png", {
                  id: "<logo>",
                  disposition: "inline",
                  dispositionParameters: { filename: "logo.png" },
                }),
              ],
            },
          ],
        },
        leaf("2", "application/pdf", {
          disposition: "attachment",
          dispositionParameters: { filename: "a.pdf" },
          encoding: "base64",
          size: 1000,
        }),
        leaf("3", "text/plain", { disposition: "attachment" }),
        leaf("4", "application/pgp-signature"),
      ],
    });
    expect(parts.text).toBe("1.1");
    expect(parts.html).toBe("1.2.1");
    expect(parts.inline).toMatchObject([{ cid: "logo", part: "1.2.2" }]);
    expect(parts.attachments).toEqual([
      { part: "2", name: "a.pdf", type: "application/pdf", size: 730 },
      { part: "3", name: "2.txt", type: "text/plain", size: 0 },
    ]);
  });
  it("copes with a mail of one part and with a forwarded mail", () => {
    expect(partsOf({ type: "text/plain" }).text).toBe("1");
    const parts = partsOf({
      type: "multipart/mixed",
      childNodes: [
        leaf("1", "text/plain"),
        leaf("2", "message/rfc822", {
          childNodes: [leaf("2.1", "text/html")],
        }),
      ],
    });
    expect(parts.html).toBeNull();
    expect(parts.attachments.map((a) => a.name)).toEqual(["1.eml"]);
  });
  it("keeps embedded images if there is no HTML to show them", () => {
    const parts = partsOf({
      type: "multipart/mixed",
      childNodes: [
        leaf("1", "text/plain"),
        leaf("2", "image/jpeg", { id: "<x>", disposition: "inline" }),
      ],
    });
    expect(parts.attachments).toHaveLength(1);
  });
});

describe("sections", () => {
  it("splits off the quote with its introduction", () => {
    expect(
      sections(
        "Gern!\n\nAm 24. Dez. schrieb\nTheo <t@b.example>:\n\n> Hallo\n>\n> du\n",
      ),
    ).toEqual([
      { quoted: false, text: "Gern!" },
      {
        quoted: true,
        text: "Am 24. Dez. schrieb\nTheo <t@b.example>:\n\n> Hallo\n>\n> du",
      },
    ]);
  });
  it("keeps answers between quotes in order", () => {
    expect(sections("> a\nb\n> c\nd").map((s) => s.quoted)).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });
  it("shows a mail that is nothing but a quote", () => {
    expect(sections("> only this")).toEqual([
      { quoted: false, text: "> only this" },
    ]);
  });
});

describe("links", () => {
  it("finds addresses without the punctuation around them", () => {
    expect(
      links("Siehe https://a.example/x_(y). Oder (www.b.example), t@c.example!")
        .filter((l) => l.href)
        .map((l) => l.href),
    ).toEqual([
      "https://a.example/x_(y)",
      "https://www.b.example",
      "mailto:t@c.example",
    ]);
  });
  it("loses no text", () => {
    const text = "a www.b.example. c";
    expect(
      links(text)
        .map((l) => l.text)
        .join(""),
    ).toBe(text);
  });
});

describe("contactsOf", () => {
  const own = ["mira@x.example", "post@x.example"];
  const mail = (from: string, to: string[]) => ({
    fromName: "",
    fromAddress: from,
    recipients: JSON.stringify(to.map((address) => p(address))),
    date: new Date(0),
  });
  it("counts mails from an alias or a subaddress as sent", () => {
    const found = contactsOf(
      [
        mail("post@x.example", ["theo@x.example"]),
        mail("mira+shop@x.example", ["theo@x.example"]),
      ],
      own,
    );
    expect(found.map(({ address, score }) => [address, score])).toEqual([
      ["theo@x.example", 10],
    ]);
  });
  it("never suggests own addresses", () => {
    const found = contactsOf(
      [
        mail("mira@x.example", ["mira@x.example", "post+a@x.example"]),
        mail("theo@x.example", ["mira@x.example"]),
      ],
      own,
    );
    expect(found.map(({ address, score }) => [address, score])).toEqual([
      ["theo@x.example", 1],
    ]);
  });
});

describe("countsForContacts", () => {
  it("leaves out drafts, junk and trash", () => {
    expect(countsForContacts("Drafts", "drafts")).toBe(false);
    expect(countsForContacts("Spam", "junk")).toBe(false);
    expect(countsForContacts("Sent", "sent")).toBe(true);
    expect(countsForContacts("INBOX", "inbox")).toBe(true);
  });
  it("goes by the name of folders without a role", () => {
    expect(countsForContacts("Entwürfe", null)).toBe(false);
    expect(countsForContacts("Old/Drafts", null)).toBe(false);
    expect(countsForContacts("Papierkorb", null)).toBe(false);
    expect(countsForContacts("Projekte", null)).toBe(true);
  });
});
