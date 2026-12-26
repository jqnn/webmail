import "server-only";

import type { Readable } from "node:stream";
import type { ImapFlow } from "imapflow";

import type { Body } from "~/lib/mail";
import { partsOf } from "~/lib/structure";
import { messageIds } from "~/lib/thread";
import { MailError } from "~/server/errors";
import { clean, header, people } from "./headers";
import { withMailbox, type Credentials } from "./imap";

/** Longer texts would only make the browser stall. */
const MAX_TEXT = 2_000_000;

async function readAll(stream: Readable) {
  const pieces: Buffer[] = [];
  for await (const piece of stream) pieces.push(piece as Buffer);
  return Buffer.concat(pieces);
}

async function textOf(client: ImapFlow, uid: number, part: string) {
  const { content } = await client.download(`${uid}`, part, {
    uid: true,
    maxBytes: MAX_TEXT,
  });
  if (!content) return { text: "", cut: false };
  const bytes = await readAll(content);
  // imapflow stops exactly at maxBytes. Count bytes, not characters:
  // outside ASCII a character takes more than one byte.
  const cut = bytes.length >= MAX_TEXT;
  // As a stream, the decoder drops a character the limit cut in half.
  const text = new TextDecoder()
    .decode(bytes, { stream: cut })
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replaceAll("\u0000", "");
  return { text, cut };
}

/** Text and attachments of one mail. Does not mark it as read. */
export const readBody = (
  credentials: Credentials,
  folder: string,
  uid: number,
): Promise<Body> =>
  withMailbox(credentials, folder, async (client) => {
    const message = await client.fetchOne(
      `${uid}`,
      {
        uid: true,
        envelope: true,
        bodyStructure: true,
        headers: ["references"],
      },
      { uid: true },
    );
    if (!message) throw new MailError("gone");
    const { envelope = {}, bodyStructure, headers } = message;
    const parts = partsOf(bodyStructure);
    const text = parts.text ? await textOf(client, uid, parts.text) : null;
    const html = parts.html ? await textOf(client, uid, parts.html) : null;
    const from = people(envelope.from);
    return {
      text: text?.text ?? null,
      html: html?.text ?? null,
      cut: Boolean(text?.cut || html?.cut),
      attachments: parts.attachments.map((file) => ({
        ...file,
        name: clean(file.name, 200),
      })),
      inline: parts.inline.map((file) => ({
        ...file,
        name: clean(file.name, 200),
      })),
      from: from[0] ?? { name: "", address: "" },
      to: people(envelope.to),
      cc: people(envelope.cc),
      // The same address as the sender says nothing new.
      replyTo: people(envelope.replyTo).filter(
        ({ address }) => address !== from[0]?.address,
      ),
      messageId: clean(envelope.messageId),
      references: messageIds(header(headers, "references")),
    };
  });

/**
 * Hands one part of a mail, or the whole mail, to `use` while it is still
 * arriving. The connection stays occupied until `use` is done.
 */
export const readPart = <T>(
  credentials: Credentials,
  folder: string,
  uid: number,
  part: string | undefined,
  consume: (stream: Readable) => Promise<T>,
): Promise<T> =>
  withMailbox(credentials, folder, async (client) => {
    const { content } = await client.download(`${uid}`, part, {
      uid: true,
      decodeText: false,
    });
    if (!content) throw new MailError("gone");
    try {
      return await consume(content);
    } finally {
      // Whoever stops halfway leaves the rest of the answer in the connection.
      if (!content.readableEnded) client.close();
    }
  });
