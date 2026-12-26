"use client";

import {
  Archive,
  Ban,
  Check,
  FolderInput,
  Loader2,
  MailOpen,
  Paperclip,
  Reply,
  Search,
  Star,
  Trash2,
  X,
} from "lucide-react";
import {
  forwardRef,
  Fragment,
  memo,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { useI18n } from "~/i18n";
import { explainFailure } from "~/lib/failure";
import { ageOf } from "~/lib/format";
import { personText, type Folder, type Row } from "~/lib/mail";
import { bareSubject } from "~/lib/reply";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { Avatar } from "./avatar";
import { FolderIcon, folderName } from "./folders";
import { IconButton } from "./icon-button";
import { Rows as Placeholder } from "./loader";
import { MoveMenu } from "./move-menu";
import type { Actions } from "./use-actions";
import type { Nav } from "./use-nav";
import type { Rows } from "./use-rows";

export const rowKey = (row: Row) => `${row.folder}\n${row.thread}`;

export type ListProps = {
  nav: Nav;
  folder: Folder | undefined;
  folders: Folder[];
  data: Rows;
  /** Key of the row whose mail is open. */
  current: string | null;
  selected: ReadonlySet<string>;
  onSelect: (keys: ReadonlySet<string>) => void;
  onOpen: (row: Row) => void;
  onHover: (row: Row) => void;
  onArchive: (rows: Row[]) => void;
  onDelete: (rows: Row[]) => void;
  actions: Actions;
};
export type ListHandle = { focusSearch: () => void };

export const MailList = forwardRef<ListHandle, ListProps>(
  function MailList(props, ref) {
    const { nav, folder, data, current, selected, onSelect } = props;
    const i18n = useI18n();
    const { t } = i18n;
    const { rows } = data;
    const box = useRef<HTMLDivElement>(null);
    const search = useRef<HTMLInputElement>(null);
    useImperativeHandle(ref, () => ({
      focusSearch: () => {
        search.current?.focus();
        search.current?.select();
      },
    }));

    // A new folder or search starts at the top again.
    const place = `${nav.folder}\n${nav.address}\n${nav.query}`;
    useEffect(() => {
      box.current?.scrollTo(0, 0);
    }, [place]);
    // With the keyboard, the open row must stay in view.
    useEffect(() => {
      box.current
        ?.querySelector('[data-current="true"]')
        ?.scrollIntoView({ block: "nearest" });
    }, [current]);

    const lastPicked = useRef<string | null>(null);
    const pick = (row: Row, range: boolean) => {
      const keys = rows.map(rowKey);
      const key = rowKey(row);
      const next = new Set(selected);
      const from = lastPicked.current ? keys.indexOf(lastPicked.current) : -1;
      const to = keys.indexOf(key);
      if (range && from >= 0)
        for (const one of keys.slice(
          Math.min(from, to),
          Math.max(from, to) + 1,
        ))
          next.add(one);
      else if (!next.delete(key)) next.add(key);
      lastPicked.current = key;
      onSelect(next);
    };

    const outgoing = folder?.role === "sent" || folder?.role === "drafts";
    const chosen = rows.filter((row) => selected.has(rowKey(row)));
    let age = "";

    return (
      <section
        aria-label={t("list.label")}
        className="phone:border-r-0 flex min-h-0 min-w-0 flex-col border-r"
      >
        {chosen.length ? (
          <SelectionBar {...props} chosen={chosen} />
        ) : (
          <SearchField nav={nav} ref={search} />
        )}
        <h1 className="wide:sr-only px-5 pt-1 text-xl font-semibold tracking-tight">
          {nav.query
            ? t("list.results", { count: rows.length })
            : folder
              ? folderName(folder, i18n)
              : nav.folder}
        </h1>
        <div
          ref={box}
          className="thin-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-6"
          aria-busy={data.pending}
        >
          {data.searching && (
            <p
              role="status"
              className="text-muted-foreground flex items-center gap-2 px-3 pt-3 text-sm"
            >
              <Loader2 className="size-3.5 animate-spin" />
              {t("list.searching")}
            </p>
          )}
          {data.partly && (
            <p role="status" className="text-warning px-3 pt-3 text-sm">
              {t("list.searchPartly")}
            </p>
          )}
          {(folder?.role === "trash" || folder?.role === "junk") &&
            !nav.query &&
            rows.length > 0 && (
              <EmptyButton role={folder.role} folder={folder} />
            )}

          {data.pending ? (
            <div className="appear-late">
              <Placeholder />
            </div>
          ) : data.error ? (
            <Notice
              title={explainFailure(data.error, i18n).text}
              action={
                <Button variant="outline" onClick={data.retry}>
                  {t("common.retry")}
                </Button>
              }
            />
          ) : rows.length ? (
            rows.map((row) => {
              const now = ageOf(row.date);
              const heading = now !== age ? (age = now) : null;
              const key = rowKey(row);
              return (
                <Fragment key={key}>
                  {heading && (
                    <h2 className="mx-3 mt-4 mb-1.5 text-sm font-semibold">
                      {t(`list.${now}`)}
                    </h2>
                  )}
                  <RowItem
                    row={row}
                    outgoing={outgoing}
                    current={key === current}
                    selected={selected.has(key)}
                    selecting={chosen.length > 0}
                    place={
                      nav.query
                        ? props.folders.find(({ path }) => path === row.folder)
                        : undefined
                    }
                    onOpen={props.onOpen}
                    onHover={props.onHover}
                    onPick={pick}
                    onArchive={props.onArchive}
                    onDelete={props.onDelete}
                  />
                </Fragment>
              );
            })
          ) : (
            !data.searching && <Empty nav={nav} folder={folder} />
          )}
          {data.more && <More load={data.more} busy={data.loadingMore} />}
        </div>
      </section>
    );
  },
);

const SearchField = forwardRef<HTMLInputElement, { nav: Nav }>(
  function SearchField({ nav }, ref) {
    const { t } = useI18n();
    const [text, setText] = useState(nav.query);
    const [known, setKnown] = useState(nav.query);
    // The search can also end from outside, by choosing a folder.
    if (known !== nav.query) {
      setKnown(nav.query);
      if (nav.query !== text.trim()) setText(nav.query);
    }
    const timer = useRef<number>(undefined);
    const apply = (query: string) => {
      window.clearTimeout(timer.current);
      if (query.trim() !== nav.query)
        nav.go({ query: query.trim(), address: null, mail: null }, !!nav.query);
    };
    useEffect(() => () => window.clearTimeout(timer.current), []);
    return (
      <form
        role="search"
        className="px-4 pt-4 pb-2"
        onSubmit={(event) => {
          event.preventDefault();
          apply(text);
        }}
      >
        <label className="border-input focus-within:border-ring focus-within:ring-ring/50 bg-card text-muted-foreground flex h-10 items-center gap-2.5 rounded-[9px] border pr-1 pl-3 focus-within:ring-3">
          <Search className="size-[18px] shrink-0" />
          <input
            ref={ref}
            type="search"
            enterKeyHint="search"
            aria-label={t("list.search")}
            aria-keyshortcuts="/"
            placeholder={t("list.search")}
            className="text-foreground placeholder:text-muted-foreground h-full min-w-0 flex-1 bg-transparent text-base outline-none md:text-[0.9375rem] [&::-webkit-search-cancel-button]:hidden"
            value={text}
            onChange={({ target: { value } }) => {
              setText(value);
              window.clearTimeout(timer.current);
              timer.current = window.setTimeout(() => apply(value), 250);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.stopPropagation();
              setText("");
              apply("");
              event.currentTarget.blur();
            }}
          />
          {text && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t("list.clear")}
              onClick={() => {
                setText("");
                apply("");
              }}
            >
              <X />
            </Button>
          )}
        </label>
      </form>
    );
  },
);

/** What can be done with several mails takes the place of the search. */
function SelectionBar({
  chosen,
  data,
  folder,
  folders,
  onSelect,
  onArchive,
  onDelete,
  actions,
}: ListProps & { chosen: Row[] }) {
  const { t } = useI18n();
  const unread = chosen.some(({ seen }) => !seen);
  const clear = () => onSelect(new Set());
  const all = chosen.length === data.rows.length;
  return (
    <div
      role="toolbar"
      aria-label={t("list.selected", { count: chosen.length })}
      className="flex h-16 shrink-0 items-center gap-0.5 px-3 pt-2"
    >
      <IconButton
        label={t("list.clearSelection")}
        shortcut="Esc"
        onClick={clear}
      >
        <X />
      </IconButton>
      <button
        type="button"
        className="focus-visible:ring-ring/50 mr-auto truncate rounded-md px-1 text-left font-medium outline-none focus-visible:ring-3"
        title={all ? undefined : t("list.selectAll")}
        onClick={() => onSelect(new Set(data.rows.map(rowKey)))}
      >
        {t("list.selected", { count: chosen.length })}
      </button>
      {folder?.role !== "archive" && folder?.role !== "drafts" && (
        <IconButton
          label={t("reader.archive")}
          shortcut="E"
          onClick={() => onArchive(chosen)}
        >
          <Archive />
        </IconButton>
      )}
      <IconButton
        label={
          folder?.role === "trash" || folder?.role === "junk"
            ? t("reader.deleteForever")
            : t("reader.delete")
        }
        shortcut="#"
        onClick={() => onDelete(chosen)}
      >
        <Trash2 />
      </IconButton>
      <IconButton
        label={unread ? t("reader.markRead") : t("reader.markUnread")}
        shortcut="U"
        onClick={() => {
          actions.flag(chosen, "seen", unread);
          clear();
        }}
      >
        <MailOpen />
      </IconButton>
      <MoveMenu
        folders={folders}
        current={folder?.path}
        onMove={(to) => {
          void actions.move(chosen, to);
          clear();
        }}
      >
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("reader.move")}
          title={t("reader.move")}
        >
          <FolderInput />
        </Button>
      </MoveMenu>
      {folder?.role === "inbox" && (
        <IconButton
          label={t("reader.spam")}
          onClick={() => {
            void actions.move(chosen, { role: "junk" });
            clear();
          }}
        >
          <Ban />
        </IconButton>
      )}
    </div>
  );
}

const RowItem = memo(function RowItem({
  row,
  outgoing,
  current,
  selected,
  selecting,
  place,
  onOpen,
  onHover,
  onPick,
  onArchive,
  onDelete,
}: {
  row: Row;
  outgoing: boolean;
  current: boolean;
  selected: boolean;
  selecting: boolean;
  /** The folder, in search results. */
  place: Folder | undefined;
  onOpen: (row: Row) => void;
  onHover: (row: Row) => void;
  onPick: (row: Row, range: boolean) => void;
  onArchive: (rows: Row[]) => void;
  onDelete: (rows: Row[]) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const shown = outgoing ? (row.to[0] ?? { name: "", address: "" }) : row.from;
  const name = outgoing
    ? row.to.length
      ? t("list.to", { names: row.to.map(personText).join(", ") })
      : t("list.noRecipient")
    : personText(row.from);
  return (
    <div
      data-current={current}
      className={cn(
        "group/row lazy-row relative rounded-[10px]",
        current || selected ? "bg-secondary" : "hover:bg-muted/70",
      )}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") onHover(row);
      }}
    >
      <button
        type="button"
        aria-current={current || undefined}
        className="focus-visible:ring-ring/50 grid w-full grid-cols-[36px_minmax(0,1fr)_auto] gap-x-3 rounded-[10px] px-3 py-[11px] text-left outline-none focus-visible:ring-3 focus-visible:ring-inset"
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey)
            onPick(row, event.shiftKey);
          else onOpen(row);
        }}
      >
        <span className="row-span-2" />
        <span className="flex min-w-0 items-baseline gap-1.5">
          <span
            className={cn(
              "truncate leading-[1.4]",
              !row.seen && "font-semibold",
            )}
          >
            {!row.seen && <span className="sr-only">{t("list.unread")}: </span>}
            {name}
          </span>
          {row.uids.length > 1 && (
            <span
              className="text-muted-foreground text-[13px] tabular-nums"
              title={t("list.count", { count: row.uids.length })}
            >
              {row.uids.length}
            </span>
          )}
        </span>
        <time
          className="text-muted-foreground text-sm whitespace-nowrap"
          dateTime={new Date(row.date).toISOString()}
        >
          {i18n.listTime(row.date)}
        </time>
        <span
          className={cn(
            "truncate text-sm",
            row.seen ? "text-muted-foreground" : "font-semibold",
          )}
        >
          {bareSubject(row.subject) || t("list.noSubject")}
        </span>
        <span className="text-muted-foreground flex h-[21px] items-center justify-end gap-1.5 [&>svg]:size-[15px]">
          {place && (
            <FolderIcon folder={place} label={folderName(place, i18n)} />
          )}
          {row.flagged && (
            <Star
              role="img"
              aria-label={t("list.flagged")}
              className="fill-star text-star"
            />
          )}
          {row.answered && !outgoing && (
            <Reply role="img" aria-label={t("list.answered")} />
          )}
          {row.attachment && (
            <Paperclip role="img" aria-label={t("list.attachment")} />
          )}
          {!row.seen && <span className="bg-primary size-[9px] rounded-full" />}
        </span>
      </button>
      <button
        type="button"
        role="checkbox"
        aria-checked={selected}
        aria-label={t("list.select", { name })}
        className="group/pick focus-visible:ring-ring/50 absolute top-0 left-0 rounded-[10px] py-[11px] pr-1.5 pl-3 outline-none focus-visible:ring-3 focus-visible:ring-inset"
        onClick={(event) => onPick(row, event.shiftKey)}
      >
        {selected ? (
          <span className="bg-primary text-primary-foreground grid size-9 place-items-center rounded-full">
            <Check className="size-[18px]" />
          </span>
        ) : (
          <span className="relative block">
            <Avatar name={shown.name} address={shown.address} />
            <span
              className={cn(
                "bg-card border-control absolute inset-0 rounded-full border-2",
                selecting
                  ? ""
                  : "opacity-0 group-hover/pick:opacity-100 group-focus-visible/pick:opacity-100",
              )}
            />
          </span>
        )}
      </button>
      {!selecting && !outgoing && (
        <span className="bg-background absolute top-1/2 right-2 hidden -translate-y-1/2 gap-0.5 rounded-[9px] border p-0.5 group-has-focus-visible/row:flex group-hover/row:pointer-fine:flex">
          {place?.role !== "archive" && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("reader.archive")}
              title={t("reader.archive")}
              onClick={() => onArchive([row])}
            >
              <Archive />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("reader.delete")}
            title={t("reader.delete")}
            onClick={() => onDelete([row])}
          >
            <Trash2 />
          </Button>
        </span>
      )}
    </div>
  );
});

/** Loads older mails shortly before the end comes into view. */
function More({ load, busy }: { load: () => void; busy: boolean }) {
  const { t } = useI18n();
  const mark = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (busy || !mark.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) load();
      },
      { rootMargin: "600px" },
    );
    observer.observe(mark.current);
    return () => observer.disconnect();
  }, [load, busy]);
  return (
    <div
      ref={mark}
      role="status"
      aria-label={t("app.loading")}
      className="text-muted-foreground grid h-14 place-items-center"
    >
      {busy && <Loader2 className="size-4 animate-spin" />}
    </div>
  );
}

function Notice({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="text-muted-foreground flex flex-col items-center gap-1 px-4 py-12 text-center">
      <p className="text-foreground font-semibold wrap-anywhere">{title}</p>
      {hint && <p className="text-sm">{hint}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

function Empty({ nav, folder }: { nav: Nav; folder: Folder | undefined }) {
  const { t } = useI18n();
  if (nav.query)
    return (
      <Notice
        title={t("list.noResults", { query: nav.query })}
        hint={t("list.noResultsHint")}
      />
    );
  if (nav.address)
    return <Notice title={t("list.emptyAddress", { address: nav.address })} />;
  return folder?.role === "inbox" ? (
    <Notice title={t("list.emptyInbox")} hint={t("list.emptyInboxHint")} />
  ) : (
    <Notice title={t("list.empty")} hint={t("list.emptyFolder")} />
  );
}

function EmptyButton({
  role,
  folder,
}: {
  role: "trash" | "junk";
  folder: Folder;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const utils = api.useUtils();
  const empty = api.mail.empty.useMutation({
    onSettled: () => {
      setOpen(false);
      void utils.mail.list.invalidate();
      void utils.mail.folders.invalidate();
    },
  });
  const label = role === "trash" ? t("list.emptyTrash") : t("list.emptyJunk");
  return (
    <>
      <Button
        variant="outline"
        className="mx-3 mt-3"
        onClick={() => setOpen(true)}
      >
        <Trash2 />
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>
              {t("list.emptyConfirm", { count: folder.total })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              variant="destructive"
              busy={empty.isPending}
              onClick={() => empty.mutate(role)}
            >
              {t("list.emptyAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
