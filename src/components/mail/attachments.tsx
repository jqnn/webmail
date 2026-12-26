"use client";

import { Download, File, FileText, ImageIcon } from "lucide-react";

import { useI18n } from "~/i18n";
import { fileUrl, isImage, isViewable } from "~/lib/file-url";
import type { Attachment } from "~/lib/mail";

/** Larger pictures are only fetched after a click. */
const PREVIEW = 12_000_000;

export function Attachments({
  mail,
  files,
}: {
  mail: { folder: string; uid: number };
  files: Attachment[];
}) {
  const { t, bytes } = useI18n();
  if (!files.length) return null;
  return (
    <ul
      aria-label={t("reader.saveAll")}
      className="mt-4 flex flex-wrap items-end gap-2.5"
    >
      {files.map((file) => {
        const view = isViewable(file.type);
        const picture = isImage(file.type) && file.size < PREVIEW;
        const Icon = isImage(file.type)
          ? ImageIcon
          : file.type === "application/pdf" || file.type.startsWith("text/")
            ? FileText
            : File;
        return (
          <li
            key={file.part}
            className={`hover:border-control relative overflow-hidden rounded-[10px] border ${picture ? "phone:w-[calc(50%-5px)] w-44" : "max-w-full"}`}
          >
            <a
              href={fileUrl(mail, { ...file, show: view })}
              target={view ? "_blank" : undefined}
              rel="noopener"
              download={view ? undefined : file.name}
              aria-label={
                view
                  ? t("reader.openAttachment", { name: file.name })
                  : t("reader.saveAttachment", { name: file.name })
              }
              className="focus-visible:ring-ring/50 block rounded-[10px] outline-none focus-visible:ring-3 focus-visible:ring-inset"
            >
              {picture && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={fileUrl(mail, { ...file, show: true })}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="bg-muted h-[118px] w-full object-cover"
                />
              )}
              <span className="flex items-center gap-2.5 py-2 pr-11 pl-3">
                {!picture && (
                  <Icon className="text-muted-foreground size-[18px] shrink-0" />
                )}
                <span className="grid min-w-0 leading-tight">
                  <span className="truncate text-sm font-medium">
                    {file.name}
                  </span>
                  <span className="text-muted-foreground text-[13px]">
                    {bytes(file.size)}
                  </span>
                </span>
              </span>
            </a>
            <a
              href={fileUrl(mail, file)}
              download={file.name}
              aria-label={t("reader.saveAttachment", { name: file.name })}
              title={t("reader.saveAttachment", { name: file.name })}
              className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 absolute right-1.5 bottom-2 grid size-8 place-items-center rounded-lg outline-none focus-visible:ring-3"
            >
              <Download className="size-4" />
            </a>
          </li>
        );
      })}
    </ul>
  );
}
