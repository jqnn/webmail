import { Readable } from "node:stream";
import { z } from "zod";

import { getSession } from "~/server/auth/session";
import { MailError } from "~/server/errors";
import { log } from "~/server/log";
import { readPart } from "~/server/mail/read";

const input = z.object({
  folder: z.string().min(1).max(1000),
  uid: z.coerce.number().int().positive(),
  part: z
    .string()
    .regex(/^[\d.]+$/)
    .optional(),
  name: z.string().max(300).default("mail.eml"),
  type: z.string().max(200).default("application/octet-stream"),
  show: z.enum(["1"]).optional(),
});

/**
 * Only these are shown in the browser. Everything else, HTML and SVG above all,
 * could run scripts with the rights of the webmail and is only downloaded.
 */
const HARMLESS = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
  "application/pdf",
]);

/** An attachment, or without `part` the whole mail as a file. */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });
  const parsed = input.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) return new Response(null, { status: 400 });
  const { folder, uid, part, name, type, show } = parsed.data;
  const inline = !!show && HARMLESS.has(type);
  return new Promise<Response>((answer) => {
    readPart(session, folder, uid, part, async (content) => {
      // The first bytes decide whether there is an answer at all.
      answer(
        new Response(Readable.toWeb(content) as unknown as BodyInit, {
          headers: {
            "Content-Type": inline ? type : "application/octet-stream",
            "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
            // The PDF viewer of the browser refuses to work in a sandbox.
            ...(type !== "application/pdf" && {
              "Content-Security-Policy": "default-src 'none'; sandbox",
            }),
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=3600",
          },
        }),
      );
      await new Promise<void>((done) => {
        content.once("close", done);
        content.once("end", done);
        content.once("error", () => done());
      });
    }).catch((error: unknown) => {
      if (!(error instanceof MailError))
        log.warn("file", "could not be read", { reason: error });
      answer(new Response(null, { status: 404 }));
    });
  });
}
