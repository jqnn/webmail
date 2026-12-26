"use client";

import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { httpLink, loggerLink } from "@trpc/client";
import { createTRPCReact } from "@trpc/react-query";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import SuperJSON from "superjson";

import { useI18n } from "~/i18n";
import { explainFailure, wasShown, type Problem } from "~/lib/failure";
import { loadPage } from "~/lib/load-page";
import type { AppRouter } from "~/server/api/root";
import { createQueryClient } from "./query-client";

let browserClient: QueryClient | undefined;
const getQueryClient = () =>
  typeof window === "undefined"
    ? createQueryClient()
    : (browserClient ??= createQueryClient());

export const api = createTRPCReact<AppRouter>();

export type RouterInputs = inferRouterInputs<AppRouter>;
export type RouterOutputs = inferRouterOutputs<AppRouter>;

export function TRPCReactProvider(props: { children: React.ReactNode }) {
  const queryClient = getQueryClient();
  const [trpcClient] = useState(() =>
    api.createClient({
      links: [
        loggerLink({
          enabled: (op) =>
            process.env.NODE_ENV === "development" &&
            op.direction === "down" &&
            op.result instanceof Error,
        }),
        // No batching: a list from the cache would otherwise wait for a mail
        // text that still has to be fetched.
        httpLink({
          transformer: SuperJSON,
          url: `${typeof window === "undefined" ? "http://localhost" : window.location.origin}/api/trpc`,
        }),
      ],
    }),
  );
  useFailures(queryClient);

  return (
    <QueryClientProvider client={queryClient}>
      <api.Provider client={trpcClient} queryClient={queryClient}>
        {props.children}
      </api.Provider>
    </QueryClientProvider>
  );
}

/**
 * Every failed action reports itself, even if the place that triggered it does
 * nothing about it. Forms that show errors themselves turn this off with
 * meta.quiet. When the session is over, only signing in again helps.
 */
function useFailures(queryClient: QueryClient) {
  const i18n = useI18n();
  useEffect(() => {
    const stopQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error")
        if (explainFailure(event.action.error as Problem, i18n).signIn)
          loadPage("/login");
    });
    const stopMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "error") return;
      const { meta } = event.mutation.options;
      const error: unknown = event.action.error;
      const { text, id, signIn } = explainFailure(error as Problem, i18n);
      if (signIn) return loadPage("/login");
      if (meta?.quiet) return;
      // Only afterwards is it clear whether someone shows the error in place.
      setTimeout(() => {
        if (wasShown(error)) return;
        toast.error(meta?.undone ? i18n.t("failure.undone") : text, {
          description: meta?.undone ? text : undefined,
          duration: 10_000,
          action: id
            ? {
                label: i18n.t("failure.copyId"),
                onClick: () => void navigator.clipboard?.writeText(id),
              }
            : undefined,
        });
      });
    });
    return () => {
      stopQueries();
      stopMutations();
    };
  }, [queryClient, i18n]);
}
