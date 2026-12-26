"use client";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import { useI18n } from "~/i18n";
import type { Folder } from "~/lib/mail";
import { FolderIcon, folderName } from "./folders";

/** All folders into which a mail can be moved. */
export function FolderItems({
  folders,
  current,
  onMove,
}: {
  folders: Folder[];
  current: string | undefined;
  onMove: (to: { path: string; name: string }) => void;
}) {
  const i18n = useI18n();
  return folders
    .filter(
      ({ path, role }) =>
        path !== current && role !== "drafts" && role !== "sent",
    )
    .map((folder) => {
      const name = folderName(folder, i18n);
      return (
        <DropdownMenuItem
          key={folder.path}
          onSelect={() => onMove({ path: folder.path, name })}
        >
          <FolderIcon folder={folder} />
          <span className="truncate">
            {folder.role ? name : [...folder.parents, name].join(" / ")}
          </span>
        </DropdownMenuItem>
      );
    });
}

export function MoveMenu({
  children,
  ...props
}: React.ComponentProps<typeof FolderItems> & { children: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-52">
        <DropdownMenuLabel>{t("reader.move")}</DropdownMenuLabel>
        <FolderItems {...props} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
