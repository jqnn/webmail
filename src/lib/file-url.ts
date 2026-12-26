import type { Attachment } from "./mail";

/** Address under which one part of a mail, or all of it, can be fetched. */
export function fileUrl(
  mail: { folder: string; uid: number },
  file?: Partial<Attachment> & { show?: boolean },
): string {
  const params = new URLSearchParams({
    folder: mail.folder,
    uid: `${mail.uid}`,
  });
  if (file?.part) params.set("part", file.part);
  if (file?.name) params.set("name", file.name);
  if (file?.type) params.set("type", file.type);
  if (file?.show) params.set("show", "1");
  return `/api/file?${params}`;
}

/** What the browser can show by itself. Matches HARMLESS in api/file. */
export const isImage = (type: string) =>
  /^image\/(png|jpeg|gif|webp|avif)$/.test(type);
export const isViewable = (type: string) =>
  isImage(type) || type === "application/pdf";
