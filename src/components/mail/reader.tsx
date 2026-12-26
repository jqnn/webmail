"use client";

import {
  Archive,
  ArrowLeft,
  Ban,
  Download,
  Ellipsis,
  Forward,
  Inbox,
  ListFilter,
  MailOpen,
  PenLine,
  Reply,
  ReplyAll,
  Star,
  Trash2,
} from "lucide-react";
import { useEffect, useRef } from "react";

import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { useI18n } from "~/i18n";
import { fileUrl } from "~/lib/file-url";
import {
  isOwn,
  personText,
  type Folder,
  type Head,
  type Row,
} from "~/lib/mail";
import { bareSubject } from "~/lib/reply";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { IconButton } from "./icon-button";
import { Message } from "./message";
import { FolderItems } from "./move-menu";
import type { Actions, Target } from "./use-actions";

export type ReplyMode = "reply" | "all" | "forward";

/** The mails of a conversation that lie in the folder being looked at. */
export const targetOf = (folder: string, heads: Head[]): Target => {
  const here = heads.filter((head) => head.folder === folder);
  return {
    folder,
    uids: here.map(({ uid }) => uid),
    seen: here.every(({ seen }) => seen),
  };
};

export function Reader({
  mail,
  row,
  folders,
  actions,
  onClose,
  onArchive,
  onDelete,
  onReply,
  onDraft,
  onMailto,
  onRule,
}: {
  mail: { folder: string; uid: number };
  /** From the list, so that the subject is there at once. */
  row: Row | undefined;
  folders: Folder[];
  actions: Actions;
  onClose: () => void;
  onArchive: (targets: Target[]) => void;
  onDelete: (targets: Target[]) => void;
  onReply: (mail: Head, mode: ReplyMode) => void;
  onDraft: (uid: number) => void;
  onMailto: (href: string) => void;
  /** Starts a filter rule for mails from this address. */
  onRule: (address: string) => void;
}) {
  const { t } = useI18n();
  const conversation = api.mail.conversation.useQuery(mail, {
    staleTime: 60_000,
  });
  const account = api.account.get.useQuery();
  const own = account.data?.addresses ?? [];
  const heads = conversation.data;
  const last = heads?.at(-1);
  const role = folders.find(({ path }) => path === mail.folder)?.role ?? null;
  const box = useRef<HTMLElement>(null);
  useMarkSeen(heads, actions);

  // Someone else has moved or deleted the mail in the meantime.
  const gone =
    heads && !heads.some(({ folder }) => folder === mail.folder) && !row;
  useEffect(() => {
    if (gone) onClose();
  }, [gone, onClose]);

  const target: Target = heads
    ? targetOf(mail.folder, heads)
    : { folder: mail.folder, uids: row?.uids ?? [mail.uid], seen: true };
  const subject = row?.subject ?? heads?.[0]?.subject;
  const flagged = row?.flagged ?? heads?.some((head) => head.flagged) ?? false;
  const people = new Set(
    [last?.from, ...(last?.to ?? [])].flatMap((p) =>
      p && !isOwn(p.address, own) ? [p.address] : [],
    ),
  );
  const sender = heads?.findLast((head) => !head.own)?.from.address;
  const many = people.size > 1;
  const final = role === "trash" || role === "junk" || role === "drafts";

  return (
    <main
      ref={box}
      className="thin-scroll bg-background relative min-h-0 min-w-0 overflow-y-auto"
    >
      <div
        role="toolbar"
        className="bg-background phone:px-3 phone:py-2 wide:px-10 sticky top-0 z-10 flex items-center gap-1 px-6 pt-4 pb-2"
      >
        <IconButton
          label={t("common.back")}
          className="min-[760px]:hidden"
          onClick={onClose}
        >
          <ArrowLeft />
        </IconButton>
        {role === "drafts" ? (
          <Button variant="outline" onClick={() => onDraft(mail.uid)}>
            <PenLine />
            {t("reader.editDraft")}
          </Button>
        ) : (
          <Button
            variant="outline"
            className="h-10"
            aria-keyshortcuts="R"
            disabled={!last}
            onClick={() => last && onReply(last, "reply")}
          >
            <Reply />
            {t("reader.reply")}
          </Button>
        )}
        {many && role !== "drafts" && (
          <IconButton
            label={t("reader.replyAll")}
            shortcut="A"
            className="phone:hidden size-10"
            onClick={() => last && onReply(last, "all")}
          >
            <ReplyAll />
          </IconButton>
        )}
        {role === "junk" || role === "trash" ? (
          <Button
            variant="outline"
            className="h-10"
            aria-label={
              role === "junk" ? t("reader.notSpam") : t("reader.toInbox")
            }
            onClick={() => {
              void actions.move([target], { role: "inbox" });
              onClose();
            }}
          >
            <Inbox />
            <span className="phone:hidden">
              {role === "junk" ? t("reader.notSpam") : t("reader.toInbox")}
            </span>
          </Button>
        ) : (
          role !== "archive" &&
          role !== "drafts" &&
          role !== "sent" && (
            <Button
              variant="outline"
              className="max-wide:w-10 max-wide:px-0 h-10"
              aria-label={t("reader.archive")}
              title={t("reader.archive")}
              aria-keyshortcuts="E"
              onClick={() => onArchive([target])}
            >
              <Archive />
              <span className="max-wide:hidden">{t("reader.archive")}</span>
            </Button>
          )
        )}
        <span className="flex-1" />
        <IconButton
          label={flagged ? t("reader.unflag") : t("reader.flag")}
          shortcut="S"
          aria-pressed={flagged}
          onClick={() => actions.flag([target], "flagged", !flagged)}
        >
          <Star
            className={cn("size-[18px]", flagged && "fill-star text-star")}
          />
        </IconButton>
        {(role === "inbox" || role === null || role === "archive") && (
          <IconButton
            label={t("reader.spam")}
            className="phone:hidden"
            onClick={() => {
              void actions.move([target], { role: "junk" });
              onClose();
            }}
          >
            <Ban className="size-[18px]" />
          </IconButton>
        )}
        <IconButton
          label={final ? t("reader.deleteForever") : t("reader.delete")}
          shortcut="#"
          onClick={() => onDelete([target])}
        >
          <Trash2 className="size-[18px]" />
        </IconButton>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("reader.more")}
              title={t("reader.more")}
            >
              <Ellipsis className="size-[18px]" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-60">
            {role !== "drafts" && last && (
              <>
                {many && (
                  <DropdownMenuItem onSelect={() => onReply(last, "all")}>
                    <ReplyAll />
                    {t("reader.replyAll")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => onReply(last, "forward")}>
                  <Forward />
                  {t("reader.forward")}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem
              onSelect={() => {
                // Left open, it would immediately be marked as read again.
                onClose();
                actions.flag(
                  [{ ...target, uids: target.uids.slice(-1), seen: true }],
                  "seen",
                  false,
                );
              }}
            >
              <MailOpen />
              {t("reader.markUnread")}
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Inbox />
                {t("reader.move")}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="min-w-48">
                <FolderItems
                  folders={folders}
                  current={mail.folder}
                  onMove={(to) => {
                    void actions.move([target], to);
                    onClose();
                  }}
                />
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {role === "inbox" && (
              <DropdownMenuItem
                className="min-[760px]:hidden"
                onSelect={() => {
                  void actions.move([target], { role: "junk" });
                  onClose();
                }}
              >
                <Ban />
                {t("reader.spam")}
              </DropdownMenuItem>
            )}
            {sender && role !== "junk" && (
              <DropdownMenuItem onSelect={() => onRule(sender)}>
                <ListFilter />
                {t("filters.fromMail")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem asChild>
              <a
                href={fileUrl(last ?? mail, {
                  name: `${(subject || "mail").slice(0, 80)}.eml`,
                })}
                download
              >
                <Download />
                {t("reader.download")}
              </a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <article className="phone:px-4.5 wide:px-10 max-w-[760px] px-6 pt-3 pb-24">
        <h2 className="phone:text-[23px] text-[26px] leading-tight font-semibold tracking-tight wrap-anywhere">
          {subject === undefined
            ? ""
            : bareSubject(subject) || t("list.noSubject")}
        </h2>
        {heads?.map((head, i) => (
          <Message
            key={`${head.folder}/${head.uid}`}
            mail={head}
            own={own}
            trusted={account.data?.trusted ?? []}
            startOpen={heads.length < 4 || i === heads.length - 1 || !head.seen}
            onMailto={onMailto}
          />
        ))}
        {last && role !== "drafts" && role !== "junk" && (
          <button
            type="button"
            className="border-input text-muted-foreground hover:border-ring focus-visible:ring-ring/50 mt-2 flex min-h-14 w-full items-center gap-3 rounded-xl border px-4.5 text-left outline-none focus-visible:ring-3"
            onClick={() => onReply(last, "reply")}
          >
            <Reply className="size-[18px] shrink-0" />
            <span className="truncate">
              {t("reader.replyTo", {
                name: last.own
                  ? personText(last.to[0] ?? last.from)
                  : personText(last.from),
              })}
            </span>
          </button>
        )}
      </article>
    </main>
  );
}

/** Whoever opens a mail has read it. */
function useMarkSeen(heads: Head[] | undefined, actions: Actions) {
  useEffect(() => {
    if (!heads) return;
    const fresh = heads.filter(({ seen }) => !seen);
    if (!fresh.length) return;
    // Skipping over mails with the keyboard does not count as reading.
    const timer = window.setTimeout(() => {
      actions.flag(
        [...Map.groupBy(fresh, ({ folder }) => folder)].map(
          ([folder, mails]) => ({
            folder,
            uids: mails.map(({ uid }) => uid),
            seen: false,
          }),
        ),
        "seen",
        true,
      );
    }, 400);
    return () => window.clearTimeout(timer);
  }, [heads, actions]);
}

export function NoMail() {
  const { t } = useI18n();
  return (
    <main className="text-muted-foreground phone:hidden grid place-content-center gap-1 p-6 text-center">
      <p className="text-foreground font-semibold">{t("reader.none")}</p>
      <p>{t("reader.noneHint")}</p>
    </main>
  );
}
