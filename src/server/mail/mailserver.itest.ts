/**
 * Runs against a real docker-mailserver, see Development in the README:
 *   server/test-mailserver.sh && bun run test:mailserver
 */
import { beforeAll, describe, expect, it } from "bun:test";
import { rmSync } from "node:fs";
import { Readable } from "node:stream";

import { migrate } from "../../../server/migrate.mjs";

const file = `/tmp/webmail-itest-${process.pid}.db`;
process.env.DATABASE_URL = `file:${file}`;
process.env.DATA_DIR = `/tmp/webmail-itest-${process.pid}`;
process.env.UNDO_SECONDS = "1";
rmSync(file, { force: true });
migrate(file, "prisma/migrations");

const { db } = await import("~/server/db");
const { MailError } = await import("~/server/errors");
const { withImap, uidSet } = await import("./imap");
const { listFolder, listFolders, conversation, quickSearch, textSearch } =
  await import("./list");
const { readBody } = await import("./read");
const { moveMails, setFlag, deleteMails } = await import("./actions");
const { saveDraft, openDraft } = await import("./compose");
const { send, cancel, outcomeOf } = await import("./outbox");
const { saveUpload } = await import("./uploads");
const { getFilters, saveFilters } = await import("./filters");
const { withSieve } = await import("./managesieve");
const { suggestAddresses } = await import("./account");
const { suggestContacts } = await import("./contacts");
const { syncFolder, warmUp } = await import("./sync");
const { fetchFolders, knownFolders } = await import("./folders");

const password = process.env.ITEST_PASSWORD ?? "Lindenhof-2026!";
const mira = { email: "mira@lindenhof.example", password };
const theo = { email: "theo@lindenhof.example", password };
const letter = {
  from: mira.email,
  to: [{ name: "Theo Brandt", address: theo.email }],
  cc: [],
  bcc: [],
  subject: "Grüße aus dem Lindenhof",
  text: "Hallo Theo,\n\nschöne Grüße!\n",
  attachments: [] as string[],
  references: [] as string[],
};

/** Turns all filters off and empties their scripts. */
const clear = (who: typeof mira) =>
  withSieve(who, async (client) => {
    await client.activate("");
    for (const { name } of await client.list()) await client.put(name, "");
  });

beforeAll(async () => {
  for (const who of [mira, theo]) {
    await clear(who);
    await db.account.create({ data: { email: who.email, name: "Test Name" } });
    await db.session.create({
      data: {
        id: who.email,
        email: who.email,
        secret: "",
        expiresAt: new Date(Date.now() + 1e9),
      },
    });
    for (const { path } of await knownFolders(who))
      await withImap(who, async (client) => {
        const box = await client.mailboxOpen(path);
        if (box.exists) await client.messageDelete("1:*");
      });
  }
});

const append = (n: number, more = "") =>
  Buffer.from(
    `From: Absender ${n} <a${n}@x.example>\r\nTo: post@lindenhof.example\r\nSubject: Mail ${n}\r\nMessage-ID: <m${n}@x>\r\n${more}\r\nText ${n} Wolpertinger\r\n`,
  );
const until = async (test: () => Promise<boolean>) => {
  for (let i = 0; i < 50; i++) {
    if (await test()) return;
    await new Promise((next) => setTimeout(next, 100));
  }
  throw new Error("does not happen");
};

it("refuses a wrong password and names the reason", async () => {
  const error = await withImap(
    { ...mira, password: "falsch" },
    async () => null,
  ).catch((e: unknown) => e);
  expect(error).toBeInstanceOf(MailError);
  expect((error as InstanceType<typeof MailError>).key).toBe("signIn");
});

it("lets no more than five wrong passwords through, even at once", async () => {
  const { createCaller } = await import("~/server/api/root");
  const { de } = await import("~/test/setup");
  const caller = createCaller({
    session: null,
    i18n: de,
    headers: new Headers(),
  });
  const reasons = await Promise.all(
    Array.from({ length: 12 }, () =>
      caller.account.signIn({ email: theo.email, password: "falsch" }).then(
        () => "signed in",
        (error: { cause?: { key?: string } }) => error.cause?.key,
      ),
    ),
  );
  expect(reasons.filter((key) => key === "credentials")).toHaveLength(5);
  expect(reasons.filter((key) => key === "tooMany")).toHaveLength(7);
}, 60_000);

describe("lists", () => {
  it("shows the newest mails first and loads a long folder in steps", async () => {
    await withImap(mira, async (client) => {
      for (let n = 1; n <= 260; n++)
        await client.append(
          "INBOX",
          append(n),
          [],
          new Date(Date.UTC(2026, 0, 1, 0, n)),
        );
    });
    const first = await listFolder(mira, { folder: "INBOX" });
    expect(first.rows).toHaveLength(50);
    expect(first.rows[0]!.subject).toBe("Mail 260");
    const box = await db.mailbox.findFirstOrThrow({ where: { path: "INBOX" } });
    expect(box.oldestUid).toBeGreaterThan(1);

    const subjects = first.rows.map((row) => row.subject);
    let next = first.next;
    while (next) {
      const page = await listFolder(mira, { folder: "INBOX", cursor: next });
      subjects.push(...page.rows.map((row) => row.subject));
      next = page.next;
    }
    expect(new Set(subjects).size).toBe(260);
    expect(subjects.at(-1)).toBe("Mail 1");
  }, 60_000);

  it("notices flags, deletions and new mails from other programs", async () => {
    await withImap(mira, async (client) => {
      await client.mailboxOpen("INBOX");
      await client.messageFlagsAdd("1", ["\\Seen", "\\Flagged"]);
      await client.messageDelete("2");
      await client.append("INBOX", append(261));
    });
    expect(await syncFolder(mira, "INBOX")).toBe(true);
    const mail = (n: number) =>
      db.message.findFirst({ where: { subject: `Mail ${n}` } });
    expect(await mail(1)).toMatchObject({ seen: true, flagged: true });
    expect(await mail(2)).toBeNull();
    expect(await mail(261)).not.toBeNull();
    expect(await syncFolder(mira, "INBOX")).toBe(false);
  });

  it("filters by the address a mail was sent to and suggests it", async () => {
    const list = (address: string) =>
      listFolder(mira, { folder: "INBOX", address });
    expect((await list("post@lindenhof.example")).rows).toHaveLength(50);
    expect((await list("shop@lindenhof.example")).rows).toEqual([]);
    expect(await suggestAddresses(mira.email)).toEqual([
      "post@lindenhof.example",
    ]);
  });

  it("groups a conversation and keeps its unread state", async () => {
    await withImap(mira, async (client) => {
      await client.append("INBOX", append(300, "In-Reply-To: <m261@x>\r\n"), [
        "\\Seen",
      ]);
    });
    await syncFolder(mira, "INBOX");
    const [row] = (await listFolder(mira, { folder: "INBOX" })).rows;
    expect(row).toMatchObject({ subject: "Mail 300", seen: false });
    expect(row!.uids).toHaveLength(2);
    expect(
      (await conversation(mira, "INBOX", row!.uid)).map((m) => m.subject),
    ).toEqual(["Mail 261", "Mail 300"]);
  });

  it("notices a deletion and a new mail before a folder is cached completely", async () => {
    // A folder of its own, so that INBOX stays as the other tests expect it.
    const folder = "Stapel";
    await withImap(mira, async (client) => {
      await client.mailboxDelete(folder).catch(() => undefined);
      await client.mailboxCreate(folder);
      for (let n = 1001; n <= 1260; n++)
        await client.append(
          folder,
          append(n),
          [],
          new Date(Date.UTC(2026, 1, 1, 0, n - 1000)),
        );
    });
    await listFolder(mira, { folder });
    const box = await db.mailbox.findFirstOrThrow({ where: { path: folder } });
    try {
      expect(box.oldestUid).toBeGreaterThan(1);
      const mail = (n: number) =>
        db.message.findFirst({
          where: { mailboxId: box.id, subject: `Mail ${n}` },
        });
      const gone = await mail(1250);
      expect(gone).not.toBeNull();
      await withImap(mira, async (client) => {
        await client.mailboxOpen(folder);
        await client.messageDelete(String(gone!.uid), { uid: true });
        await client.append(folder, append(1261));
      });
      expect(await syncFolder(mira, folder)).toBe(true);
      expect(await mail(1250)).toBeNull();
      expect(await mail(1261)).not.toBeNull();
      expect(await syncFolder(mira, folder)).toBe(false);
    } finally {
      await withImap(mira, async (client) => {
        await client.mailboxOpen("INBOX");
        await client.mailboxDelete(folder);
      });
      await db.mailbox.delete({ where: { id: box.id } });
    }
  }, 60_000);

  it("shows the newest mails of a very long conversation", async () => {
    // Older than the other mails, so that those stay at the top of the list.
    await withImap(mira, async (client) => {
      for (let n = 0; n <= 205; n++)
        await client.append(
          "INBOX",
          Buffer.from(
            `From: Tracker <tracker@x.example>\r\nTo: post@lindenhof.example\r\nSubject: Faden ${n}\r\nMessage-ID: <faden${n}@x>\r\n${n ? "References: <faden0@x>\r\n" : ""}\r\nFaden ${n}\r\n`,
          ),
          [],
          new Date(Date.UTC(2025, 0, 1, 0, n)),
        );
    });
    await syncFolder(mira, "INBOX");
    const thread = await db.message.findMany({
      where: { subject: { startsWith: "Faden " } },
      orderBy: { date: "asc" },
    });
    expect(thread).toHaveLength(206);
    const subjects = async (uid: number) =>
      (await conversation(mira, "INBOX", uid)).map((m) => m.subject);
    const faden = (from: number, count: number) =>
      Array.from({ length: count }, (_, i) => `Faden ${from + i}`);
    expect(await subjects(thread.at(-1)!.uid)).toEqual(faden(6, 200));
    // An opened mail further back is shown all the same.
    expect(await subjects(thread[0]!.uid)).toEqual([
      "Faden 0",
      ...faden(7, 199),
    ]);
  }, 60_000);
});

describe("actions", () => {
  it("moves to an archive that does not exist yet, and back", async () => {
    const [row] = (await listFolder(mira, { folder: "INBOX" })).rows;
    const moved = await moveMails(mira, "INBOX", row!.uids, {
      role: "archive",
    });
    expect(moved.folder).toBe("Archive");
    expect(moved.uids).toHaveLength(2);
    const now = (await listFolder(mira, { folder: "INBOX" })).rows[0]!;
    expect(now.subject).not.toBe(row!.subject);
    await moveMails(mira, moved.folder, moved.uids, { path: "INBOX" });
    const back = (await listFolder(mira, { folder: "INBOX" })).rows[0]!;
    expect(back.subject).toBe(row!.subject);
  });

  it("marks as read and shows it in the folder numbers", async () => {
    const [row] = (await listFolder(mira, { folder: "INBOX" })).rows;
    const unread = async () =>
      (await listFolders(mira)).find((f) => f.role === "inbox")!.unread;
    const before = await unread();
    await setFlag(mira, "INBOX", row!.uids, "seen", true);
    expect(await unread()).toBe(before - 1);
    expect((await listFolder(mira, { folder: "INBOX" })).rows[0]!.seen).toBe(
      true,
    );
  });

  it("deletes forever only where that is expected", async () => {
    const [row] = (await listFolder(mira, { folder: "INBOX" })).rows;
    await expect(deleteMails(mira, "INBOX", row!.uids)).rejects.toBeInstanceOf(
      MailError,
    );
  });
});

describe("search", () => {
  it("finds headers at once and texts through the mail server", async () => {
    expect((await quickSearch(mira, "absender a42@"))[0]!.subject).toBe(
      "Mail 42",
    );
    expect(await quickSearch(mira, "wolpertinger")).toEqual([]);
    expect((await textSearch(mira, "Text 42 wolpertinger"))[0]!.subject).toBe(
      "Mail 42",
    );
  });
});

describe("writing", () => {
  it("keeps drafts with attachments and blind copies", async () => {
    const upload = await saveUpload(
      mira.email,
      { name: "Käse/Liste.txt", type: "text/plain" },
      Readable.from([Buffer.from("Raclette")]),
    );
    const first = await saveDraft(mira, {
      ...letter,
      attachments: [upload.id],
      bcc: [{ name: "", address: "geheim@x.example" }],
    });
    const second = await saveDraft(mira, {
      ...letter,
      attachments: [upload.id],
      bcc: [{ name: "", address: "geheim@x.example" }],
      subject: "Zweite Fassung",
      draft: first.draft,
    });
    const drafts = (await listFolder(mira, { folder: "Drafts" })).rows;
    expect(drafts.map((d) => d.subject)).toEqual(["Zweite Fassung"]);
    const opened = await openDraft(mira, second.draft!);
    expect(opened).toMatchObject({
      subject: "Zweite Fassung",
      text: "Hallo Theo,\n\nschöne Grüße!",
      to: [{ name: "Theo Brandt", address: theo.email }],
      bcc: [{ name: "", address: "geheim@x.example" }],
    });
    expect(opened.attachments[0]).toMatchObject({
      name: "Käse_Liste.txt",
      size: 8,
    });
  });

  it("takes a mail back in time", async () => {
    const { id } = await send(mira, letter);
    const result = cancel(mira, id);
    expect(result.cancelled).toBe(true);
    expect(await outcomeOf(mira, id)).toEqual({ state: "cancelled" });
    expect(cancel(theo, id).cancelled).toBe(false);
    expect((await openDraft(mira, result.draft!)).subject).toBe(letter.subject);
  });

  it("sends, files a copy, and the reply joins the conversation", async () => {
    const { id, draft } = await send(mira, {
      ...letter,
      bcc: [{ name: "", address: mira.email }],
    });
    expect(await outcomeOf(mira, id)).toEqual({ state: "sent", refused: null });
    const drafts = await db.message.findMany({
      where: { mailbox: { path: "Drafts" }, uid: draft },
    });
    expect(drafts).toEqual([]);

    await until(async () => {
      await syncFolder(theo, "INBOX");
      return (await listFolder(theo, { folder: "INBOX" })).rows.length > 0;
    });
    const [got] = (await listFolder(theo, { folder: "INBOX" })).rows;
    const body = await readBody(theo, "INBOX", got!.uid);
    expect(body).toMatchObject({
      text: letter.text,
      from: { name: "Test Name", address: mira.email },
    });
    const source = await withImap(theo, async (client) => {
      await client.mailboxOpen("INBOX");
      const m = await client.fetchOne(
        uidSet([got!.uid]),
        { source: true },
        { uid: true },
      );
      return m && m.source ? m.source.toString() : "";
    });
    expect(source).toContain("Subject:");
    expect(source).not.toMatch(/^Bcc:/im);

    const answer = await send(theo, {
      ...letter,
      from: theo.email,
      to: [{ name: "", address: mira.email }],
      subject: `Re: ${letter.subject}`,
      inReplyTo: body.messageId,
      references: [body.messageId],
    });
    expect((await outcomeOf(theo, answer.id))?.state).toBe("sent");
    expect(
      (await listFolder(theo, { folder: "INBOX" })).rows[0]!.answered,
    ).toBe(true);
    await until(async () => {
      await syncFolder(mira, "INBOX");
      const [row] = (await listFolder(mira, { folder: "INBOX" })).rows;
      return row!.subject === `Re: ${letter.subject}`;
    });
    await syncFolder(mira, "Sent");
    const [row] = (await listFolder(mira, { folder: "INBOX" })).rows;
    const all = await conversation(mira, "INBOX", row!.uid);
    // The own mail, which is both in "Sent" and in the inbox, only once.
    expect(all.map((m) => m.own)).toEqual([true, false]);
  }, 30_000);

  it("refuses foreign senders and explains refusals of the server", async () => {
    await expect(
      send(mira, { ...letter, from: theo.email }),
    ).rejects.toMatchObject({
      key: "ownAddress",
    });
    await expect(
      send(mira, {
        ...letter,
        to: [{ name: "", address: "a@b.example>\r\nRCPT TO:<c@d.example" }],
      }),
    ).rejects.toMatchObject({ key: "badAddress" });
    // An alias that someone entered here, but that the server does not know.
    const address = "fremd@lindenhof.example";
    await db.identity.create({ data: { email: mira.email, address } });
    const { id } = await send(mira, { ...letter, from: address });
    expect(await outcomeOf(mira, id)).toMatchObject({
      state: "failed",
      error: { key: "senderRejected", values: { address } },
    });
  }, 30_000);

  const contacts = () =>
    db.contact.findMany({
      where: { email: mira.email },
      select: { address: true, score: true },
    });

  it("remembers the recipients of a mail from an alias, not the alias", async () => {
    await db.contact.deleteMany({ where: { email: mira.email } });
    const address = "post@lindenhof.example";
    await db.identity.create({ data: { email: mira.email, address } });
    const { id } = await send(mira, {
      ...letter,
      from: address,
      subject: "Vom Alias",
    });
    expect(await outcomeOf(mira, id)).toEqual({ state: "sent", refused: null });
    await syncFolder(mira, "Sent");
    expect(await contacts()).toEqual([{ address: theo.email, score: 5 }]);
    expect(
      (await suggestContacts(mira.email, "theo")).map((p) => p.address),
    ).toEqual([theo.email]);
    expect(await suggestContacts(mira.email, "post")).toEqual([]);
  }, 30_000);

  it("does not count drafts as sent mails", async () => {
    await db.contact.deleteMany({ where: { email: mira.email } });
    const typo = { name: "", address: "tippfehler@lindenhof.example" };
    let draft: number | undefined;
    // Saved again and again while writing, as the composer does.
    for (const subject of ["Ent", "Entwu", "Entwurf"])
      ({ draft } = await saveDraft(mira, {
        ...letter,
        to: [typo],
        subject,
        draft,
      }));
    expect(await contacts()).toEqual([]);
    expect(await suggestContacts(mira.email, "tippfehler")).toEqual([]);

    // Sent once the typo is fixed: counts once, through the sent folder.
    const { id } = await send(mira, { ...letter, subject: "Entwurf", draft });
    expect(await outcomeOf(mira, id)).toEqual({ state: "sent", refused: null });
    await syncFolder(mira, "Sent");
    expect(await contacts()).toEqual([{ address: theo.email, score: 5 }]);
  }, 30_000);
});

describe("formatting", () => {
  it("sends HTML with its images and opens it again as a draft", async () => {
    const image = await saveUpload(
      mira.email,
      { name: "logo.png", type: "image/png", cid: "<logo 1@x>" },
      Readable.from([Buffer.from("PNG")]),
    );
    const file = await saveUpload(
      mira.email,
      { name: "liste.txt", type: "text/plain" },
      Readable.from([Buffer.from("Raclette")]),
    );
    const html = `<p>Hallo <strong>Theo</strong></p><img src="cid:${image.cid}">`;
    const { draft } = await saveDraft(mira, {
      ...letter,
      html,
      attachments: [image.id, file.id],
    });
    const { path } = (await knownFolders(mira)).find(
      ({ role }) => role === "drafts",
    )!;
    const body = await readBody(mira, path, draft!);
    expect(body.html).toBe(html);
    expect(body.text).toBe(letter.text);
    expect(body.inline).toMatchObject([{ cid: "logo_1@x", type: "image/png" }]);
    expect(body.attachments).toMatchObject([{ name: "liste.txt" }]);
    const opened = await openDraft(mira, draft!);
    expect(opened.html).toBe(html);
    expect(opened.attachments.map(({ name, cid }) => [name, cid])).toEqual([
      ["liste.txt", undefined],
      ["logo.png", "logo_1@x"],
    ]);
  });
});

describe("filters", () => {
  const rule = {
    id: "1",
    name: "Käse",
    on: true,
    match: "all" as const,
    conditions: [
      { field: "subject" as const, test: "contains" as const, value: "KÄSE" },
    ],
    folder: "Käse",
    seen: true,
    flagged: true,
    forward: null,
  };
  const arrives = async (folder: string, subject: string) => {
    await until(async () => {
      const found = await fetchFolders(theo);
      if (!found.some(({ path }) => path === folder)) return false;
      await syncFolder(theo, folder);
      const { rows } = await listFolder(theo, { folder });
      return rows.some((row) => row.subject === subject);
    });
    const { rows } = await listFolder(theo, { folder });
    return rows.find((row) => row.subject === subject)!;
  };
  const write = async (subject: string, more = {}) => {
    const { id } = await send(mira, { ...letter, subject, ...more });
    expect((await outcomeOf(mira, id))?.state).toBe("sent");
  };

  it("sort mails on the mail server", async () => {
    await clear(theo);
    await saveFilters(theo, { rules: [rule] });
    expect(await getFilters(theo)).toEqual({
      rules: [rule],
      vacation: null,
      include: [],
      off: false,
    });
    await write("Neuer käse ist da");
    expect(await arrives("Käse", "Neuer käse ist da")).toMatchObject({
      seen: true,
      flagged: true,
    });
    await write("Neues Brot");
    expect(await arrives("INBOX", "Neues Brot")).toMatchObject({ seen: false });
  }, 30_000);

  it("keep the filter of another program running", async () => {
    await clear(theo);
    await withSieve(theo, async (client) => {
      await client.put(
        "roundcube",
        'require ["imap4flags"];\r\nif header :contains "subject" "Brot" { addflag "\\\\Flagged"; }\r\n',
      );
      await client.activate("roundcube");
    });
    expect((await getFilters(theo)).include).toEqual(["roundcube"]);
    await saveFilters(theo, { rules: [rule] });
    await write("Mehr Brot");
    expect(await arrives("INBOX", "Mehr Brot")).toMatchObject({
      flagged: true,
    });
    await saveFilters(theo, { include: [] });
    expect(await getFilters(theo)).toMatchObject({ include: [], off: false });
    await withSieve(theo, (client) => client.activate("roundcube"));
    expect((await getFilters(theo)).off).toBe(true);
  }, 30_000);

  it("do not overwrite a script that someone wrote by hand", async () => {
    await clear(theo);
    const script = "keep;\r\n";
    await withSieve(theo, async (client) => {
      await client.put("webmail", script);
      await client.activate("webmail");
    });
    await saveFilters(theo, { rules: [rule] });
    expect((await getFilters(theo)).include).toEqual(["webmail-old"]);
    expect(await withSieve(theo, (c) => c.get("webmail-old"))).toBe(script);
  });

  it("explain what the server does not like", async () => {
    await expect(
      withSieve(theo, (client) => client.put("x", "quatsch;")),
    ).rejects.toMatchObject({ key: "sieveRefused" });
    await expect(
      getFilters({ ...theo, password: "falsch" }),
    ).rejects.toMatchObject({ key: "noSieve" });
  });

  it("answer mails while someone is away, but only once", async () => {
    await clear(theo);
    const vacation = {
      on: true,
      from: "2020-01-01",
      until: null,
      zone: "Europe/Berlin",
      subject: "Bin „weg“",
      // The server remembers from the last run whom it told the same text.
      text: `Bis bald!\nTheo ${Date.now()}`,
    };
    await saveFilters(theo, { vacation });
    const answers = async () => {
      await syncFolder(mira, "INBOX");
      const { rows } = await listFolder(mira, { folder: "INBOX" });
      return rows.filter(({ subject }) => subject === vacation.subject);
    };
    await write("Bist du da?");
    await until(async () => (await answers()).length > 0);
    const [answer] = await answers();
    expect(answer!.from.address).toBe(theo.email);
    expect((await readBody(mira, "INBOX", answer!.uid)).text).toContain(
      vacation.text,
    );
    await write("Und jetzt?");
    await arrives("INBOX", "Und jetzt?");
    await Bun.sleep(1500);
    expect((await answers()).flatMap(({ uids }) => uids)).toHaveLength(1);

    await saveFilters(theo, { vacation: { ...vacation, until: "2020-02-01" } });
    expect((await getFilters(theo)).vacation?.until).toBe("2020-02-01");
    await clear(theo);
  }, 30_000);
});

it("warms up everything in the background", async () => {
  await db.mailbox.deleteMany();
  await warmUp(mira);
  const boxes = await db.mailbox.findMany({ where: { email: mira.email } });
  expect(boxes.every((box) => box.oldestUid === 1)).toBe(true);
  expect(boxes.length).toBeGreaterThanOrEqual(6);
}, 60_000);

it("does not show a folder as empty while it is fetched for the first time", async () => {
  const { rows } = await listFolder(mira, { folder: "INBOX" });
  expect(rows.length).toBeGreaterThan(0);
  await db.mailbox.deleteMany({ where: { email: mira.email } });
  const first = syncFolder(mira, "INBOX");
  // Its entry already exists, but not all of its mails.
  while (!(await db.mailbox.count({ where: { email: mira.email } })))
    await Bun.sleep(0);
  const during = await listFolder(mira, { folder: "INBOX" });
  await first;
  expect(during.rows).toHaveLength(rows.length);
});

it("says when a long text was cut, also outside ASCII", async () => {
  const mail = (id: string, text: string) =>
    Buffer.from(
      `From: <a@x.example>\r\nTo: ${mira.email}\r\nSubject: Umlaute ${id}\r\nMessage-ID: <${id}@x>\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${Buffer.from(text).toString("base64").replace(/.{76}/g, "$&\r\n")}\r\n`,
    );
  const uidOf = (id: string) =>
    withImap(mira, async (client) => {
      await client.mailboxOpen("INBOX");
      const uids = await client.search(
        { header: { "message-id": `<${id}@x>` } },
        { uid: true },
      );
      return (uids || [])[0]!;
    });
  await withImap(mira, async (client) => {
    await client.append("INBOX", mail("cut-long", `a${"ä".repeat(1_200_000)}`));
    await client.append("INBOX", mail("cut-short", "ä".repeat(1000)));
  });

  const long = await readBody(mira, "INBOX", await uidOf("cut-long"));
  expect(long.cut).toBe(true);
  // The limit cuts the last "ä" in half, which is left out.
  expect(long.text).toBe(`a${"ä".repeat(999_999)}`);
  const short = await readBody(mira, "INBOX", await uidOf("cut-short"));
  expect(short).toMatchObject({ text: "ä".repeat(1000), cut: false });
}, 30_000);
