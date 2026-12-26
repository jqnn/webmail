import { z } from "zod";

import { isAddress } from "~/lib/address";
import {
  begin,
  clearFailures,
  limited,
  recordFailure,
} from "~/server/auth/limit";
import {
  createSession,
  endSession,
  extendSession,
} from "~/server/auth/session";
import { db } from "~/server/db";
import { MailError } from "~/server/errors";
import { log } from "~/server/log";
import { getAccount } from "~/server/mail/account";
import { refreshFilters } from "~/server/mail/filters";
import { withImap } from "~/server/mail/imap";
import { warmUp } from "~/server/mail/sync";
import { createTRPCRouter, protectedProcedure, publicProcedure } from "../trpc";

const address = z
  .string()
  .trim()
  .toLowerCase()
  .max(320)
  .refine(isAddress, "address");

export const accountRouter = createTRPCRouter({
  signIn: publicProcedure
    .input(
      z.object({
        email: z.string().trim().toLowerCase().min(1).max(320),
        password: z.string().min(1).max(1000),
      }),
    )
    .mutation(async ({ input }) => {
      // Fewer than the six failures after which docker-mailserver blocks.
      if (limited(input.email, 5) || limited("everyone", 100))
        throw new MailError("tooMany");
      // Counted at once: nothing waits between the test above and this line.
      const done = [begin(input.email), begin("everyone")];
      try {
        await withImap(input, async () => undefined);
      } catch (error) {
        if (!(error instanceof MailError && error.key === "signIn"))
          throw error;
        recordFailure(input.email);
        recordFailure("everyone");
        log.warn("account", "sign-in refused", { email: input.email });
        throw new MailError("credentials");
      } finally {
        done.forEach((end) => end());
      }
      clearFailures(input.email);
      await createSession(input);
      void warmUp(input);
    }),

  signOut: publicProcedure.mutation(() => endSession()),

  get: protectedProcedure.query(async ({ ctx }) => {
    // Not possible while a page is being built, the browser asks again anyway.
    await extendSession().catch(() => undefined);
    return getAccount(ctx.session.email);
  }),

  update: protectedProcedure
    .input(
      z.object({
        name: z
          .string()
          .trim()
          .max(200)
          .transform((name) => name.replace(/[\r\n<>"]+/g, " ")),
        signature: z.string().max(100_000),
        addresses: z.array(address).max(100),
        trusted: z.array(address).max(1000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { email } = ctx.session;
      const addresses = [...new Set(input.addresses)].filter(
        (one) => one !== email,
      );
      const before = await db.identity.findMany({ where: { email } });
      await db.$transaction([
        db.account.update({
          where: { email },
          data: { name: input.name, signature: input.signature },
        }),
        db.identity.deleteMany({ where: { email } }),
        db.identity.createMany({
          data: addresses.map((address) => ({ email, address })),
        }),
        db.trustedSender.deleteMany({
          where: { email, address: { notIn: input.trusted } },
        }),
      ]);
      const known = new Set(before.map(({ address }) => address));
      if (
        known.size !== addresses.length ||
        addresses.some((address) => !known.has(address))
      )
        void refreshFilters(ctx.session).catch(() => undefined);
    }),

  trust: protectedProcedure.input(address).mutation(async ({ ctx, input }) => {
    const key = { email: ctx.session.email, address: input };
    await db.trustedSender.upsert({
      where: { email_address: key },
      create: key,
      update: {},
    });
  }),
});
