import { z } from "zod";

import { ROLES } from "~/lib/mail";
import {
  deleteMails,
  emptyFolder,
  moveMails,
  setFlag,
} from "~/server/mail/actions";
import { withImap } from "~/server/mail/imap";
import {
  conversation,
  listFolder,
  listFolders,
  quickSearch,
  textSearch,
} from "~/server/mail/list";
import { readBody } from "~/server/mail/read";
import { createTRPCRouter, protectedProcedure } from "../trpc";

const path = z.string().min(1).max(1000);
const uid = z.number().int().positive();
const uids = z.array(uid).min(1).max(5000);
const query = z.string().trim().min(1).max(200);

export const mailRouter = createTRPCRouter({
  folders: protectedProcedure.query(async ({ ctx }) =>
    (await listFolders(ctx.session)).map(
      ({ path, name, parents, role, unread, total }) => ({
        path,
        name,
        parents,
        role,
        unread,
        total,
      }),
    ),
  ),

  quota: protectedProcedure.query(async ({ ctx }) => {
    const quota = await withImap(ctx.session, (client) => client.getQuota());
    const { usage, limit } = (quota && quota.storage) || {};
    return limit ? { used: usage ?? 0, total: limit } : null;
  }),

  list: protectedProcedure
    .input(
      z.object({
        folder: path,
        address: z.string().max(320).optional(),
        cursor: z.object({ date: z.number(), uid }).nullish(),
      }),
    )
    .query(({ ctx, input }) => listFolder(ctx.session, input)),

  search: protectedProcedure
    .input(query)
    .query(({ ctx, input }) => quickSearch(ctx.session, input)),
  searchText: protectedProcedure
    .input(query)
    .query(({ ctx, input }) => textSearch(ctx.session, input)),

  conversation: protectedProcedure
    .input(z.object({ folder: path, uid }))
    .query(({ ctx, input }) =>
      conversation(ctx.session, input.folder, input.uid),
    ),
  body: protectedProcedure
    .input(z.object({ folder: path, uid }))
    .query(({ ctx, input }) => readBody(ctx.session, input.folder, input.uid)),

  setFlag: protectedProcedure
    .input(
      z.object({
        folder: path,
        uids,
        flag: z.enum(["seen", "flagged"]),
        on: z.boolean(),
      }),
    )
    .mutation(({ ctx, input }) =>
      setFlag(ctx.session, input.folder, input.uids, input.flag, input.on),
    ),
  move: protectedProcedure
    .input(
      z.object({
        folder: path,
        uids,
        to: z.union([z.object({ role: z.enum(ROLES) }), z.object({ path })]),
      }),
    )
    .mutation(({ ctx, input }) =>
      moveMails(ctx.session, input.folder, input.uids, input.to),
    ),
  delete: protectedProcedure
    .input(z.object({ folder: path, uids }))
    .mutation(({ ctx, input }) =>
      deleteMails(ctx.session, input.folder, input.uids),
    ),
  empty: protectedProcedure
    .input(z.enum(["trash", "junk"]))
    .mutation(({ ctx, input }) => emptyFolder(ctx.session, input)),
});
