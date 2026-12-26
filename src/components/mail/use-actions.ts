"use client";

import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { useMemo } from "react";
import { toast } from "sonner";

import { useI18n } from "~/i18n";
import type { Folder, Role, Row } from "~/lib/mail";
import { api, type RouterOutputs } from "~/trpc/react";

type Page = RouterOutputs["mail"]["list"];
/** Mails of a conversation that lie in the same folder. */
export type Target = Pick<Row, "folder" | "uids"> & { seen: boolean };

const matches = (row: Row, { folder, uids }: Target) =>
  row.folder === folder && row.uids.some((uid) => uids.includes(uid));

/**
 * What can be done with mails. Everything is visible at once and is taken back
 * if the mail server refuses it.
 */
export function useActions() {
  const client = useQueryClient();
  const utils = api.useUtils();
  const { t } = useI18n();
  const setFlag = api.mail.setFlag.useMutation({ meta: { undone: true } });
  const move = api.mail.move.useMutation({ meta: { undone: true } });
  const remove = api.mail.delete.useMutation({ meta: { undone: true } });
  const { mutateAsync: setFlagAsync } = setFlag;
  const { mutateAsync: moveAsync } = move;
  const { mutateAsync: removeAsync } = remove;

  return useMemo(() => {
    const lists = getQueryKey(api.mail.list);
    const searches = [
      getQueryKey(api.mail.search),
      getQueryKey(api.mail.searchText),
    ];

    /** Changes rows wherever they are shown. null: the row disappears. */
    const patch = (targets: Target[], change: (row: Row) => Row | null) => {
      const apply = (rows: Row[]) =>
        rows.flatMap((row) =>
          targets.some((target) => matches(row, target))
            ? (change(row) ?? [])
            : [row],
        );
      // An answer that is still on its way would show the old state again.
      for (const queryKey of [lists, ...searches])
        void client.cancelQueries({ queryKey }, { silent: true });
      client.setQueriesData<InfiniteData<Page>>({ queryKey: lists }, (data) =>
        data
          ? {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                rows: apply(page.rows),
              })),
            }
          : data,
      );
      for (const queryKey of searches)
        client.setQueriesData<Row[]>({ queryKey }, (rows) =>
          rows ? apply(rows) : rows,
        );
    };
    const countUnread = (targets: Target[], by: 1 | -1) =>
      utils.mail.folders.setData(undefined, (folders) =>
        folders?.map((folder): Folder => {
          const n = targets.filter(({ folder: f }) => f === folder.path).length;
          return n
            ? { ...folder, unread: Math.max(0, folder.unread + by * n) }
            : folder;
        }),
      );
    const settle = () =>
      void utils.mail.invalidate(undefined, {
        // Texts of mails never change, and searching them takes long.
        predicate: ({ queryKey }) =>
          !(queryKey[0] as string[] | undefined)?.some((part) =>
            ["body", "searchText"].includes(part),
          ),
      });
    const attempt = async <T>(run: () => Promise<T>) => {
      try {
        return await run();
      } catch {
        // The message is shown centrally, see trpc/react.tsx.
        return null;
      } finally {
        settle();
      }
    };
    /** Selected mails can come from several folders, for example in a search. */
    const perFolder = (
      targets: Target[],
    ): { folder: string; uids: number[] }[] =>
      [...Map.groupBy(targets, ({ folder }) => folder)].map(
        ([folder, list]) => ({ folder, uids: list.flatMap((l) => l.uids) }),
      );

    const flag = (targets: Target[], name: "seen" | "flagged", on: boolean) => {
      if (name === "seen") {
        const changing = targets.filter(({ seen }) => seen !== on);
        if (!changing.length) return;
        countUnread(changing, on ? -1 : 1);
      }
      patch(targets, (row) => ({ ...row, [name]: on }));
      void attempt(() =>
        Promise.all(
          perFolder(targets).map((part) =>
            setFlagAsync({ ...part, flag: name, on }),
          ),
        ),
      );
    };

    return {
      flag,
      move: async (
        targets: Target[],
        to: { role: Role } | { path: string; name: string },
      ) => {
        const parts = perFolder(targets);
        const count = targets.length;
        countUnread(
          targets.filter(({ seen }) => !seen),
          -1,
        );
        patch(targets, () => null);
        const key =
          "role" in to
            ? to.role === "trash" ||
              to.role === "junk" ||
              to.role === "archive" ||
              to.role === "inbox"
              ? to.role
              : "folder"
            : "folder";
        const id = toast(
          t(`moved.${key}`, {
            count,
            name: "name" in to ? to.name : "",
          }),
          {
            duration: 7000,
            action: {
              label: t("common.undo"),
              onClick: () => {
                void moved.then((results) =>
                  attempt(() =>
                    Promise.all(
                      (results ?? []).map(({ from, now }) =>
                        moveAsync({ ...now, to: { path: from } }),
                      ),
                    ),
                  ),
                );
              },
            },
          },
        );
        const moved = attempt(() =>
          Promise.all(
            parts.map(async ({ folder, uids }) => ({
              from: folder,
              now: await moveAsync({
                folder,
                uids,
                to: "role" in to ? to : { path: to.path },
              }),
            })),
          ),
        );
        if (!(await moved)) toast.dismiss(id);
      },
      remove: async (targets: Target[]) => {
        countUnread(
          targets.filter(({ seen }) => !seen),
          -1,
        );
        patch(targets, () => null);
        const done = await attempt(() =>
          Promise.all(perFolder(targets).map((part) => removeAsync(part))),
        );
        if (done) toast(t("moved.deleted", { count: targets.length }));
      },
    };
  }, [client, utils, t, setFlagAsync, moveAsync, removeAsync]);
}
export type Actions = ReturnType<typeof useActions>;
