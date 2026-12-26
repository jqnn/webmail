import { accountRouter } from "~/server/api/routers/account";
import { composeRouter } from "~/server/api/routers/compose";
import { filtersRouter } from "~/server/api/routers/filters";
import { mailRouter } from "~/server/api/routers/mail";
import { createCallerFactory, createTRPCRouter } from "~/server/api/trpc";

export const appRouter = createTRPCRouter({
  account: accountRouter,
  mail: mailRouter,
  compose: composeRouter,
  filters: filtersRouter,
});

export type AppRouter = typeof appRouter;

export const createCaller = createCallerFactory(appRouter);
