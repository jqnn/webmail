"use client";

import type { Filters } from "~/lib/filter";
import { api } from "~/trpc/react";

/** Rules and vacation notice. They live on the mail server, not here. */
export const useFilters = () =>
  api.filters.get.useQuery(undefined, {
    staleTime: 10 * 60_000,
    // The settings say why there are none. Asking again would not change it.
    retry: false,
    meta: { quiet: true },
  });

/** Shows a change at once and takes it back if the server refuses it. */
export function useSaveFilters() {
  const utils = api.useUtils();
  return api.filters.save.useMutation({
    meta: { quiet: true },
    onMutate: async (change: Partial<Filters>) => {
      await utils.filters.get.cancel();
      const before = utils.filters.get.getData();
      utils.filters.get.setData(
        undefined,
        (now) => now && { ...now, ...change, off: false },
      );
      return { before };
    },
    onError: (_error, _change, context) =>
      utils.filters.get.setData(undefined, context?.before),
    onSettled: () => utils.filters.get.invalidate(),
  });
}
