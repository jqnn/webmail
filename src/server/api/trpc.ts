import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";

import { getI18n } from "~/i18n/server";
import { endAllSessions, getSession } from "~/server/auth/session";
import { explain, MailError } from "~/server/errors";
import { errorId } from "./error-id";

export const createTRPCContext = async (opts: { headers: Headers }) => ({
  session: await getSession(),
  i18n: await getI18n(),
  ...opts,
});

const t = initTRPC.context<typeof createTRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error, ctx }) {
    const invalid = error.cause instanceof ZodError;
    const id = errorId(error);
    return {
      ...shape,
      // Otherwise the browser would show a list of technical details.
      message:
        id || invalid
          ? (ctx?.i18n.t("errors.internal") ?? shape.message)
          : shape.message,
      data: { ...shape.data, stack: undefined, errorId: id ?? undefined },
    };
  },
});

export const createCallerFactory = t.createCallerFactory;
export const createTRPCRouter = t.router;

/** Turns errors of the mail server into understandable answers. */
const translateErrors = t.middleware(async ({ ctx, next }) => {
  const result = await next();
  if (result.ok) return result;
  const cause = explain(result.error.cause);
  if (!(cause instanceof MailError)) return result;
  // The password was changed. Every further attempt would count as an attack.
  if (cause.key === "signIn" && ctx.session)
    await endAllSessions(ctx.session.email);
  throw new TRPCError({
    code: cause.code,
    message: cause.text(ctx.i18n),
    cause,
  });
});

export const publicProcedure = t.procedure.use(translateErrors);

export const protectedProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.session) throw new MailError("signIn");
  return next({ ctx: { ...ctx, session: ctx.session } });
});
