import { z } from "zod";

import { isAddress } from "~/lib/address";
import { FIELDS, TESTS, type Filters } from "~/lib/filter";
import { MailError } from "~/server/errors";
import { ownAddresses } from "~/server/mail/account";
import { getFilters, saveFilters } from "~/server/mail/filters";
import { createTRPCRouter, protectedProcedure } from "../trpc";

const day = z.iso.date().nullable();
const line = z
  .string()
  .trim()
  .max(500)
  .regex(/^[^\r\n]*$/);

const rule = z.object({
  id: z.string().max(100),
  name: line,
  on: z.boolean(),
  match: z.enum(["all", "any"]),
  conditions: z
    .array(
      z.discriminatedUnion("field", [
        z.object({
          field: z.enum(FIELDS),
          test: z.enum(TESTS),
          value: line.min(1),
        }),
        z.object({ field: z.literal("newsletter") }),
        z.object({
          field: z.literal("larger"),
          megabytes: z.number().positive().max(10_000),
        }),
      ]),
    )
    .max(50),
  folder: z.string().min(1).max(1000).nullable(),
  seen: z.boolean(),
  flagged: z.boolean(),
  forward: z.string().trim().toLowerCase().max(320).nullable(),
});

export const filtersRouter = createTRPCRouter({
  get: protectedProcedure.query(({ ctx }) => getFilters(ctx.session)),

  save: protectedProcedure
    .input(
      z.object({
        rules: z.array(rule).max(200).optional(),
        vacation: z
          .object({
            on: z.boolean(),
            from: day,
            until: day,
            zone: z.string().max(100),
            subject: line,
            text: z.string().max(20_000),
          })
          .nullish(),
        include: z.array(z.string().max(500)).max(20).optional(),
      }) satisfies z.ZodType<Partial<Filters>>,
    )
    .mutation(async ({ ctx, input }) => {
      const own = await ownAddresses(ctx.session.email);
      for (const { forward } of input.rules ?? []) {
        if (forward === null) continue;
        if (!isAddress(forward))
          throw new MailError("badAddress", { text: forward });
        // It would arrive here again and again.
        if (own.includes(forward))
          throw new MailError("forwardLoop", { address: forward });
      }
      await saveFilters(ctx.session, input);
    }),
});
