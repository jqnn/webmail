"use client";

import { LogOut, PenLine, Plane, Settings } from "lucide-react";

import { Button } from "~/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { useI18n } from "~/i18n";
import { loadPage } from "~/lib/load-page";
import { isAway } from "~/lib/filter";
import type { Folder } from "~/lib/mail";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { FolderIcon, folderName } from "./folders";
import { useFilters } from "./use-filters";
import type { Nav } from "./use-nav";

type Props = {
  title: string;
  folders: Folder[];
  nav: Nav;
  onCompose: () => void;
  onSettings: (tab: "general" | "vacation") => void;
};

/**
 * Folders, own addresses and account. `narrow`: only symbols when there is
 * little space; in the menu of the phone everything is always written out.
 */
export function Sidebar({
  title,
  folders,
  nav,
  onCompose,
  onSettings,
  narrow = true,
}: Props & { narrow?: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const account = api.account.get.useQuery();
  const filters = useFilters();
  const addresses = account.data?.addresses ?? [];
  const own = folders.filter(({ role }) => role);
  const others = folders.filter(({ role }) => !role);
  /** Hides words where only symbols fit. */
  const words = narrow && "hidden wide:block";

  return (
    <nav
      aria-label={t("folders.label")}
      className={cn(
        "bg-sidebar text-sidebar-foreground thin-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pt-5 pb-4",
        narrow && "max-wide:px-2.5",
      )}
    >
      <p
        className={cn(
          "text-foreground mb-4 truncate px-3 text-[17px] font-semibold tracking-tight",
          words,
        )}
      >
        {title}
      </p>
      <Button
        className="mb-4 h-10 w-full shrink-0 px-0"
        aria-label={t("nav.compose")}
        aria-keyshortcuts="C"
        onClick={onCompose}
      >
        <PenLine />
        <span className={cn(words)}>{t("nav.compose")}</span>
      </Button>

      <ul className="space-y-0.5">
        {own.map((folder) => (
          <FolderItem key={folder.path} {...{ folder, nav, words }} />
        ))}
      </ul>

      {others.length > 0 && (
        <>
          <Heading className={cn(words)}>{t("folders.more")}</Heading>
          <ul className={cn("space-y-0.5", narrow && "max-wide:mt-2")}>
            {others.map((folder) => (
              <FolderItem key={folder.path} {...{ folder, nav, words }} />
            ))}
          </ul>
        </>
      )}

      {addresses.length > 1 && (
        <div className={cn(words)}>
          <Heading>{t("nav.addresses")}</Heading>
          <ul className="space-y-0.5">
            {addresses.map((address) => {
              const active = nav.address === address;
              return (
                <li key={address}>
                  <button
                    type="button"
                    aria-pressed={active}
                    title={t("nav.only", { address })}
                    className={item(active)}
                    onClick={() =>
                      nav.go({
                        address: active ? null : address,
                        query: "",
                        mail: null,
                      })
                    }
                  >
                    <span className="truncate">
                      {shorten(address, addresses)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {isAway(filters.data?.off ? null : (filters.data?.vacation ?? null)) && (
        <button
          type="button"
          aria-label={t("vacation.running")}
          title={t("vacation.running")}
          className={cn(
            "bg-highlight text-foreground focus-visible:ring-ring/50 mt-6 flex min-h-10 w-full shrink-0 items-center gap-2.5 rounded-[9px] px-3 py-2 text-left text-sm outline-none focus-visible:ring-3",
            narrow && "max-wide:justify-center max-wide:px-0",
          )}
          onClick={() => onSettings("vacation")}
        >
          <Plane className="size-4 shrink-0" />
          <span className={cn(words)}>{t("vacation.running")}</span>
        </button>
      )}

      <Account
        name={account.data?.name || account.data?.email || ""}
        words={words}
        onSettings={() => onSettings("general")}
      />
    </nav>
  );
}

const Heading = ({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) => (
  <h2 className={cn("text-muted-foreground mt-6 mb-1 px-3 text-sm", className)}>
    {children}
  </h2>
);

const item = (active: boolean) =>
  cn(
    "flex h-10 w-full items-center gap-3 rounded-[9px] border border-transparent px-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
    active
      ? "bg-sidebar-accent border-sidebar-border text-sidebar-accent-foreground font-medium"
      : "hover:bg-foreground/5",
  );

/** The domain only if the addresses differ in it. */
const shorten = (address: string, all: string[]) => {
  const domain = (one: string) => one.slice(one.indexOf("@"));
  return all.every((one) => domain(one) === domain(address))
    ? address.slice(0, address.indexOf("@") + 1)
    : address;
};

function FolderItem({
  folder,
  nav,
  words,
}: {
  folder: Folder;
  nav: Nav;
  words: string | false;
}) {
  const i18n = useI18n();
  const active = !nav.query && nav.folder === folder.path;
  const name = folderName(folder, i18n);
  // Everything in the drafts is unfinished, so there the total counts.
  const count = folder.role === "drafts" ? folder.total : folder.unread;
  return (
    <li>
      <button
        type="button"
        aria-current={active ? "page" : undefined}
        aria-label={
          folder.unread
            ? `${name}, ${i18n.t("folders.unread", { count: folder.unread })}`
            : name
        }
        title={[...folder.parents, name].join(" / ")}
        className={cn(
          item(active),
          words && "max-wide:justify-center max-wide:px-0",
        )}
        onClick={() => nav.toFolder(folder.path)}
      >
        <span className="relative">
          <FolderIcon
            folder={folder}
            className={cn("size-[18px]", active && "text-primary")}
          />
          {words && folder.role === "inbox" && folder.unread > 0 && (
            <span className="bg-primary wide:hidden absolute -top-1 -right-1 size-2 rounded-full" />
          )}
        </span>
        <span className={cn("truncate", words)}>
          {folder.role
            ? name
            : [...folder.parents.filter((p) => p !== "INBOX"), name].join(
                " / ",
              )}
        </span>
        {count > 0 && folder.role !== "junk" && folder.role !== "trash" && (
          <span
            className={cn(
              "text-muted-foreground ml-auto font-medium tabular-nums",
              words,
            )}
          >
            {count}
          </span>
        )}
      </button>
    </li>
  );
}

function Account({
  name,
  words,
  onSettings,
}: {
  name: string;
  words: string | false;
  onSettings: () => void;
}) {
  const { t, bytes } = useI18n();
  const quota = api.mail.quota.useQuery(undefined, { staleTime: 5 * 60_000 });
  const signOut = api.account.signOut.useMutation({
    onSuccess: () => loadPage("/login"),
  });
  const share = quota.data ? quota.data.used / quota.data.total : 0;
  return (
    <div className="mt-auto pt-6">
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={t("nav.account")}
          className={cn(
            "hover:bg-foreground/5 aria-expanded:bg-foreground/5 focus-visible:ring-ring/50 flex min-h-10 w-full items-center gap-2 rounded-[9px] px-3 py-2 text-left text-sm outline-none focus-visible:ring-3",
            words && "max-wide:justify-center max-wide:px-0",
          )}
        >
          <Settings
            className={cn(
              "text-muted-foreground size-[18px] shrink-0",
              words && "wide:hidden",
              !words && "hidden",
            )}
          />
          <span className={cn("min-w-0 flex-1", words)}>
            <span className="text-foreground block truncate text-[0.9375rem] font-medium">
              {name}
            </span>
            {quota.data && (
              <>
                <span className="text-muted-foreground block">
                  {t("nav.quota", {
                    used: bytes(quota.data.used),
                    total: bytes(quota.data.total),
                  })}
                </span>
                <span className="bg-input mt-2 block h-1 overflow-hidden rounded-full">
                  <span
                    className={cn(
                      "block h-full rounded-full",
                      share > 0.9 ? "bg-destructive" : "bg-sidebar-foreground",
                    )}
                    style={{ width: `${Math.min(100, share * 100)}%` }}
                  />
                </span>
              </>
            )}
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="min-w-52">
          <DropdownMenuItem onSelect={onSettings}>
            <Settings />
            {t("nav.settings")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => signOut.mutate()}>
            <LogOut />
            {t("nav.signOut")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
