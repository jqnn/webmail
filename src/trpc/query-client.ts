import {
  defaultShouldDehydrateQuery,
  QueryClient,
} from "@tanstack/react-query";
import SuperJSON from "superjson";

export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        // Changes are reported by the server, see use-events.ts.
        staleTime: 60_000,
        retry: typeof window === "undefined" ? false : 1,
      },
      dehydrate: {
        serializeData: SuperJSON.serialize,
        // The page does not wait for the mail server, answers follow.
        shouldDehydrateQuery: (query) =>
          defaultShouldDehydrateQuery(query) ||
          query.state.status === "pending",
      },
      hydrate: {
        deserializeData: SuperJSON.deserialize,
      },
    },
  });
