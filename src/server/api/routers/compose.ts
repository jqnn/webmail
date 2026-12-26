import { z } from "zod";

import { suggestContacts } from "~/server/mail/contacts";
import {
  adoptAttachments,
  letterInput,
  openDraft,
  removeDraft,
  saveDraft,
} from "~/server/mail/compose";
import { MailError } from "~/server/errors";
import { cancel, outcomeOf, send } from "~/server/mail/outbox";
import { deleteUploads } from "~/server/mail/uploads";
import { createTRPCRouter, protectedProcedure } from "../trpc";

const uid = z.number().int().positive();
const ids = z.array(z.string().uuid()).max(100);

export const composeRouter = createTRPCRouter({
  contacts: protectedProcedure
    .input(z.string().max(200))
    .query(({ ctx, input }) => suggestContacts(ctx.session.email, input)),

  openDraft: protectedProcedure
    .input(uid)
    .mutation(({ ctx, input }) => openDraft(ctx.session, input)),
  /** For forwarding: the new mail gets copies of the attachments. */
  adopt: protectedProcedure
    .input(
      z.object({
        folder: z.string().max(1000),
        uid,
        files: z
          .array(
            z.object({
              part: z.string().regex(/^[\d.]+$/),
              name: z.string().max(200),
              type: z.string().max(200),
              cid: z.string().max(500).optional(),
            }),
          )
          .max(100),
      }),
    )
    .mutation(({ ctx, input }) =>
      adoptAttachments(ctx.session, input.folder, input.uid, input.files),
    ),

  save: protectedProcedure
    .input(letterInput)
    .mutation(({ ctx, input }) => saveDraft(ctx.session, input)),
  discard: protectedProcedure
    .input(z.object({ draft: uid.optional(), attachments: ids }))
    .mutation(async ({ ctx, input }) => {
      if (input.draft) await removeDraft(ctx.session, input.draft);
      await deleteUploads(ctx.session.email, input.attachments);
    }),
  removeUpload: protectedProcedure
    .input(ids)
    .mutation(async ({ ctx, input }) => {
      await deleteUploads(ctx.session.email, input);
    }),

  send: protectedProcedure
    .input(letterInput)
    .mutation(({ ctx, input }) => send(ctx.session, input)),
  cancel: protectedProcedure
    .input(z.string().uuid())
    .mutation(({ ctx, input }) => cancel(ctx.session, input)),
  /** Answers only when the mail has been sent, refused or taken back. */
  outcome: protectedProcedure
    .input(z.string().uuid())
    .mutation(async ({ ctx, input }) => {
      const outcome = await outcomeOf(ctx.session, input);
      if (outcome?.state !== "failed")
        return {
          state: outcome?.state ?? ("unknown" as const),
          refused:
            outcome?.state === "sent" && outcome.refused
              ? outcome.refused.text(ctx.i18n)
              : null,
        };
      throw outcome.error instanceof MailError
        ? outcome.error
        : new MailError("sendFailed", {
            reason:
              outcome.error instanceof Error ? outcome.error.message : "?",
          });
    }),
});
