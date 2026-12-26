import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";

import { getI18n } from "~/i18n/server";
import { getSession } from "~/server/auth/session";
import { MailError } from "~/server/errors";
import { isForeign } from "~/server/foreign";
import { log } from "~/server/log";
import { saveUpload } from "~/server/mail/uploads";

/** Takes one attachment. The file is the whole body, its name the address. */
export async function POST(request: Request) {
  if (isForeign(request)) return new Response(null, { status: 403 });
  const session = await getSession();
  const i18n = await getI18n();
  if (!session)
    return Response.json({ error: i18n.t("errors.signIn") }, { status: 401 });
  const name = new URL(request.url).searchParams.get("name") ?? "";
  try {
    return Response.json(
      await saveUpload(
        session.email,
        { name, type: request.headers.get("content-type") ?? "" },
        request.body
          ? Readable.fromWeb(request.body as unknown as ReadableStream)
          : Readable.from([]),
      ),
    );
  } catch (error) {
    if (!(error instanceof MailError))
      log.warn("upload", "failed", { reason: error });
    return Response.json(
      {
        error:
          error instanceof MailError
            ? error.text(i18n)
            : i18n.t("errors.uploadFailed", { name }),
      },
      { status: 400 },
    );
  }
}
