import {
  Archive,
  Ban,
  FileText,
  Folder as PlainFolder,
  Inbox,
  Send,
  Trash2,
  type LucideIcon,
} from "lucide-react";

import type { I18n } from "~/i18n";
import type { Folder, Role } from "~/lib/mail";

const ICONS: Record<Role, LucideIcon> = {
  inbox: Inbox,
  drafts: FileText,
  sent: Send,
  archive: Archive,
  junk: Ban,
  trash: Trash2,
};
export function FolderIcon({
  folder: { role },
  label,
  className,
}: {
  folder: Pick<Folder, "role">;
  /** Only where the name is not next to it. */
  label?: string;
  className?: string;
}) {
  const Icon = role ? ICONS[role] : PlainFolder;
  return (
    <Icon
      className={className}
      {...(label && { role: "img", "aria-label": label })}
    />
  );
}

export const folderName = (
  { role, name }: Pick<Folder, "role" | "name">,
  { t }: I18n,
) => (role ? t(`folders.${role}`) : name);
