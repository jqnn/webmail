"use client";

import { Menu, PenLine } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "~/components/ui/sheet";
import { useMedia } from "~/hooks/use-media";
import { useI18n } from "~/i18n";
import type { Head, Row } from "~/lib/mail";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { Composer, useOutbox } from "./composer";
import {
  answerDraft,
  emptyDraft,
  mailtoDraft,
  openedDraft,
  type Draft,
} from "./draft";
import { FolderIcon, folderName } from "./folders";
import { MailList, rowKey, type ListHandle } from "./list";
import { BODY } from "./message";
import { NoMail, Reader, type ReplyMode } from "./reader";
import { loadEditor } from "./rich-text-lazy";
import { newRule } from "./filter-settings";
import { Settings, type SettingsStart } from "./settings";
import { Sidebar } from "./sidebar";
import { useActions, type Target } from "./use-actions";
import { useEvents } from "./use-events";
import { useNav } from "./use-nav";
import { useRows } from "./use-rows";

export function MailApp({ title }: { title: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const nav = useNav();
  const utils = api.useUtils();
  const actions = useActions();
  useEvents();
  const phone = useMedia("(max-width: 759px)");

  // The numbers of all folders except the inbox are not reported.
  const folderQuery = api.mail.folders.useQuery(undefined, {
    refetchInterval: 60_000,
    refetchOnWindowFocus: "always",
  });
  const folders = useMemo(() => folderQuery.data ?? [], [folderQuery.data]);
  const folder = folders.find(({ path }) => path === nav.folder);
  const account = api.account.get.useQuery().data;
  const data = useRows(nav);
  const { rows } = data;

  const { mail } = nav;
  const row = mail
    ? rows.find((r) => r.folder === mail.folder && r.uids.includes(mail.uid))
    : undefined;
  const current = row ? rowKey(row) : null;

  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState<SettingsStart | null>(null);
  const [draft, setDraft] = useState<{ key: number; draft: Draft } | null>(
    null,
  );
  const list = useRef<ListHandle>(null);

  const place = `${nav.folder}\n${nav.address}\n${nav.query}`;
  const [knownPlace, setKnownPlace] = useState(place);
  if (knownPlace !== place) {
    setKnownPlace(place);
    setSelected(new Set());
  }

  const unread = folders.find(({ role }) => role === "inbox")?.unread ?? 0;
  useEffect(() => {
    document.title = unread ? `(${unread}) ${title}` : title;
  }, [unread, title]);

  /* Writing */

  // In good time before someone writes, but after everything that is visible.
  useEffect(() => {
    const timer = window.setTimeout(
      () => void loadEditor().catch(() => undefined),
      1500,
    );
    return () => window.clearTimeout(timer);
  }, []);

  const compose = useCallback(
    (next: Draft) => setDraft({ key: Date.now(), draft: next }),
    [setDraft],
  );
  const openDraftMutation = api.compose.openDraft.useMutation();
  const { mutateAsync: openDraftAsync } = openDraftMutation;
  const openDraft = useCallback(
    (uid: number) => {
      void openDraftAsync(uid).then(
        async (found) => compose(await openedDraft(found)),
        () => undefined,
      );
    },
    [openDraftAsync, compose],
  );
  const accompany = useOutbox(compose, openDraft);
  const discard = api.compose.discard.useMutation({
    onSettled: () => utils.mail.invalidate(),
  });

  const composeNew = () => {
    if (account) compose(emptyDraft(account));
  };
  const onMailto = (href: string) => {
    if (account) compose(mailtoDraft(href, account));
  };
  // Whoever types on while the window is still opening means the text, not
  // the keyboard shortcuts.
  const opening = useRef(false);
  const reply = async (find: Head | Promise<Head>, mode: ReplyMode) => {
    if (!account || opening.current) return;
    opening.current = true;
    try {
      const head = await find;
      const { folder, uid } = head;
      const body = await utils.mail.body.fetch({ folder, uid }, BODY);
      compose(answerDraft(head, body, mode, account, i18n));
    } catch {
      toast.error(t("reader.failed"));
    } finally {
      opening.current = false;
    }
  };

  /* Mails */

  const open = (next: Row) => {
    setSelected(new Set());
    if (folders.find(({ path }) => path === next.folder)?.role === "drafts")
      openDraft(next.uid);
    else nav.open({ folder: next.folder, uid: next.uid });
  };
  /** Fetches a mail in advance, because the pointer is already on it. */
  const hover = useRef<number>(undefined);
  const prefetch = (next: Row | undefined) => {
    if (!next) return;
    const { folder, uid } = next;
    void utils.mail.conversation.prefetch({ folder, uid });
    void utils.mail.body.prefetch({ folder, uid }, BODY);
  };
  const onHover = (next: Row) => {
    window.clearTimeout(hover.current);
    hover.current = window.setTimeout(() => prefetch(next), 80);
  };
  // Whoever reads one mail often reads the next one.
  const nextRow = row && rows[rows.indexOf(row) + 1];
  const nextKey =
    nextRow && !nav.query ? `${nextRow.folder} ${nextRow.uid}` : "";
  useEffect(() => {
    if (!nextKey) return;
    const timer = window.setTimeout(() => {
      const at = nextKey.lastIndexOf(" ");
      const input = {
        folder: nextKey.slice(0, at),
        uid: Number(nextKey.slice(at + 1)),
      };
      void utils.mail.conversation.prefetch(input);
      void utils.mail.body.prefetch(input, BODY);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [nextKey, utils]);

  /** After moving the open mail, the next one takes its place. */
  const leave = (targets: Target[]) => {
    setSelected(new Set());
    if (!mail) return;
    const affected = (r: { folder: string; uids: number[] }) =>
      targets.some(
        (target) =>
          target.folder === r.folder &&
          target.uids.some((uid) => r.uids.includes(uid)),
      );
    if (!affected({ folder: mail.folder, uids: row?.uids ?? [mail.uid] }))
      return;
    const at = row ? rows.indexOf(row) : -1;
    const next =
      phone || at < 0
        ? undefined
        : (rows.slice(at + 1).find((r) => !affected(r)) ??
          rows.slice(0, at).findLast((r) => !affected(r)));
    if (next) nav.open({ folder: next.folder, uid: next.uid });
    else nav.close();
  };
  const roleOf = (path: string) =>
    folders.find((f) => f.path === path)?.role ?? null;
  const archive = (targets: Target[]) => {
    const some = targets.filter(
      (target) => !["archive", "drafts"].includes(roleOf(target.folder) ?? ""),
    );
    if (!some.length) return;
    leave(some);
    void actions.move(some, { role: "archive" });
  };
  const remove = (targets: Target[]) => {
    leave(targets);
    const [forever, trash] = [true, false].map((final) =>
      targets.filter(
        ({ folder }) =>
          ["trash", "junk", "drafts"].includes(roleOf(folder) ?? "") === final,
      ),
    ) as [Target[], Target[]];
    if (trash.length) void actions.move(trash, { role: "trash" });
    if (forever.length) void actions.remove(forever);
  };

  /* Keyboard */

  const shortcut = (event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey
    )
      return;
    const { target } = event;
    if (
      settings ||
      menu ||
      opening.current ||
      (target instanceof Element &&
        target.closest(
          "input, textarea, select, [contenteditable], [role=menu], [role=dialog], [role=listbox]",
        ))
    )
      return;
    const chosen = rows.filter((r) => selected.has(rowKey(r)));
    const targets: Target[] = chosen.length ? chosen : row ? [row] : [];
    const step = (by: number) => {
      const at = row ? rows.indexOf(row) + by : 0;
      const next = rows[at];
      if (!next) return;
      nav.open({ folder: next.folder, uid: next.uid });
      if (by > 0 && at > rows.length - 5) data.more?.();
    };
    const answer = (mode: ReplyMode) => {
      if (!mail || roleOf(mail.folder) === "drafts") return;
      void reply(
        utils.mail.conversation
          .fetch(mail, { staleTime: 60_000 })
          .then((heads) => heads.at(-1)!),
        mode,
      );
    };
    const run: Record<string, () => void> = {
      j: () => step(1),
      k: () => step(-1),
      c: composeNew,
      "/": () => list.current?.focusSearch(),
      r: () => answer("reply"),
      a: () => answer("all"),
      f: () => answer("forward"),
      e: () => archive(targets),
      "#": () => targets.length && remove(targets),
      Delete: () => targets.length && remove(targets),
      s: () => {
        if (!targets.length) return;
        const on = !(chosen.length
          ? chosen.every((r) => r.flagged)
          : row?.flagged);
        actions.flag(targets, "flagged", on);
      },
      u: () => {
        if (!targets.length) return;
        if (!chosen.length) nav.close();
        actions.flag(
          targets,
          "seen",
          chosen.length ? chosen.some((r) => !r.seen) : false,
        );
        setSelected(new Set());
      },
      x: () => {
        if (!row) return;
        const next = new Set(selected);
        if (!next.delete(rowKey(row))) next.add(rowKey(row));
        setSelected(next);
      },
      Escape: () => {
        if (selected.size) setSelected(new Set());
        else if (mail) nav.close();
        else if (nav.query) nav.go({ query: "" }, true);
      },
    };
    const action =
      run[event.key.length === 1 ? event.key.toLowerCase() : event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };
  const onKey = useRef(shortcut);
  useEffect(() => {
    onKey.current = shortcut;
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey.current(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const { close } = nav;
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });
  const closeMail = useCallback(() => closeRef.current(), []);

  return (
    <div className="wide:grid-cols-[216px_minmax(320px,384px)_minmax(0,1fr)] phone:grid-cols-1 phone:grid-rows-[minmax(0,1fr)_auto] grid h-dvh grid-cols-[64px_minmax(260px,340px)_minmax(0,1fr)] grid-rows-1">
      <div className="phone:hidden flex min-h-0">
        <Sidebar
          {...{ title, folders, nav }}
          onCompose={composeNew}
          onSettings={(tab) => setSettings({ tab })}
        />
      </div>
      <div
        className={cn("grid min-h-0 min-w-0 *:min-h-0", mail && "phone:hidden")}
      >
        <MailList
          ref={list}
          {...{ nav, folder, folders, data, current, selected, actions }}
          onSelect={setSelected}
          onOpen={open}
          onHover={onHover}
          onArchive={archive}
          onDelete={remove}
        />
      </div>
      {mail ? (
        <Reader
          key={`${mail.folder}/${row?.thread ?? mail.uid}`}
          {...{ mail, row, folders, actions, onMailto }}
          onClose={closeMail}
          onArchive={archive}
          onDelete={remove}
          onReply={(head, mode) => void reply(head, mode)}
          onDraft={openDraft}
          onRule={(address) =>
            setSettings({
              tab: "filters",
              rule: newRule([{ field: "from", test: "is", value: address }]),
            })
          }
        />
      ) : (
        <NoMail />
      )}

      <nav
        aria-label={t("folders.label")}
        className="bg-sidebar flex items-center justify-around border-t px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] min-[760px]:hidden"
      >
        {folders
          .filter(
            ({ role }) =>
              role === "inbox" || role === "sent" || role === "archive",
          )
          .map((f) => {
            const active = f.path === nav.folder && !nav.query;
            return (
              <button
                key={f.path}
                type="button"
                aria-label={folderName(f, i18n)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "focus-visible:ring-ring/50 relative grid h-11 w-12 place-items-center rounded-[9px] outline-none focus-visible:ring-3",
                  active
                    ? "bg-sidebar-accent text-primary"
                    : "text-sidebar-foreground",
                )}
                onClick={() => nav.toFolder(f.path)}
              >
                <FolderIcon folder={f} className="size-5" />
                {f.role === "inbox" && f.unread > 0 && (
                  <span className="bg-primary absolute top-2 right-2.5 size-2 rounded-full" />
                )}
              </button>
            );
          })}
        <button
          type="button"
          aria-label={t("reader.more")}
          className="text-sidebar-foreground focus-visible:ring-ring/50 grid h-11 w-12 place-items-center rounded-[9px] outline-none focus-visible:ring-3"
          onClick={() => setMenu(true)}
        >
          <Menu className="size-5" />
        </button>
        <button
          type="button"
          aria-label={t("nav.compose")}
          className="bg-primary text-primary-foreground focus-visible:ring-ring/50 grid h-11 w-12 place-items-center rounded-[9px] outline-none focus-visible:ring-3"
          onClick={composeNew}
        >
          <PenLine className="size-5" />
        </button>
      </nav>

      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent
          side="left"
          className="bg-sidebar gap-0 text-[0.9375rem]"
          // Choosing something in it is why it was opened.
          onClick={(event) => {
            const button = (event.target as Element).closest("button");
            if (button && !button.hasAttribute("aria-haspopup")) setMenu(false);
          }}
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{t("folders.label")}</SheetTitle>
            <SheetDescription>{title}</SheetDescription>
          </SheetHeader>
          <Sidebar
            {...{ title, folders, nav }}
            narrow={false}
            onCompose={composeNew}
            onSettings={(tab) => {
              setMenu(false);
              setSettings({ tab });
            }}
          />
        </SheetContent>
      </Sheet>

      {settings && account && (
        <Settings
          {...{ account, folders }}
          start={settings}
          onClose={() => setSettings(null)}
        />
      )}
      {draft && (
        <Composer
          key={draft.key}
          initial={draft.draft}
          onClose={() => setDraft(null)}
          onSent={(sent, written) => {
            setDraft(null);
            void accompany(sent, written);
          }}
          onDiscarded={(gone) => {
            const { draft: uid, attachments } = gone;
            if (!uid && !attachments.length) return;
            const finish = () =>
              discard.mutate({
                draft: uid,
                attachments: attachments.map(({ id }) => id),
              });
            let undone = false;
            toast(t("compose.discarded"), {
              duration: 6000,
              action: {
                label: t("common.undo"),
                onClick: () => {
                  undone = true;
                  compose(gone);
                },
              },
              // Until then the draft is still there, even if the tab closes.
              onAutoClose: finish,
              onDismiss: () => !undone && finish(),
            });
          }}
        />
      )}
    </div>
  );
}
