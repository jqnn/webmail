"use client";

import { keepPreviousData } from "@tanstack/react-query";
import { useMemo } from "react";

import type { Row } from "~/lib/mail";
import { api } from "~/trpc/react";
import type { Nav } from "./use-nav";

/** The conversations of the list: a folder or the hits of a search. */
export function useRows({ folder, address, query }: Nav) {
  const list = api.mail.list.useInfiniteQuery(
    { folder, address: address ?? undefined },
    { enabled: !query, getNextPageParam: (page) => page.next },
  );
  // First what is known here, then what the mail server finds in the texts.
  const quick = api.mail.search.useQuery(query, {
    enabled: !!query,
    placeholderData: keepPreviousData,
  });
  const texts = api.mail.searchText.useQuery(query, {
    enabled: query.length > 2,
    retry: false,
    staleTime: 5 * 60_000,
  });

  const rows = useMemo<Row[]>(() => {
    if (!query) return list.data?.pages.flatMap((page) => page.rows) ?? [];
    const seen = new Set<string>();
    return [...(quick.data ?? []), ...(texts.data ?? [])]
      .sort((a, b) => b.date - a.date)
      .filter(({ thread }) => !seen.has(thread) && seen.add(thread));
  }, [query, list.data, quick.data, texts.data]);

  return query
    ? {
        rows,
        pending: quick.isPending,
        searching: texts.isFetching,
        partly: texts.isError,
        error: quick.error,
        retry: () => void quick.refetch(),
        more: null,
        loadingMore: false,
      }
    : {
        rows,
        pending: list.isPending,
        searching: false,
        partly: false,
        error: list.isLoadingError ? list.error : null,
        retry: () => void list.refetch(),
        more: list.hasNextPage ? () => void list.fetchNextPage() : null,
        loadingMore: list.isFetchingNextPage,
      };
}
export type Rows = ReturnType<typeof useRows>;
