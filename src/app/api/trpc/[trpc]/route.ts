import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import { env } from "~/env";
import { errorId } from "~/server/api/error-id";
import { appRouter } from "~/server/api/root";
import { createTRPCContext } from "~/server/api/trpc";
import { isForeign } from "~/server/foreign";
import { log } from "~/server/log";

const handler = (req: Request) => {
  if (req.method === "POST" && isForeign(req))
    return new Response("Foreign origin", { status: 403 });
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createTRPCContext({ headers: req.headers }),
    onError: ({ path, error }) => {
      if (
        error.code === "INTERNAL_SERVER_ERROR" ||
        env.NODE_ENV === "development"
      )
        log.error("api", "request failed", {
          id: errorId(error) ?? undefined,
          path,
          error: error.cause ?? error,
        });
    },
  });
};

export { handler as GET, handler as POST };
