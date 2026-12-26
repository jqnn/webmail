import type { Attachment, InlineImage } from "./mail";

/** The parts of a mail as described by IMAP (BODYSTRUCTURE). */
export type Structure = {
  part?: string;
  type: string;
  parameters?: Record<string, string>;
  id?: string;
  encoding?: string;
  size?: number;
  disposition?: string;
  dispositionParameters?: Record<string, string>;
  childNodes?: Structure[];
};

export type Parts = {
  text: string | null;
  html: string | null;
  attachments: Attachment[];
  inline: InlineImage[];
};

const ENDINGS: Record<string, string> = {
  "message/rfc822": "eml",
  "text/calendar": "ics",
  "text/plain": "txt",
  "text/html": "html",
  "image/jpeg": "jpg",
  "image/svg+xml": "svg",
};

const nameOf = (node: Structure, n: number) => {
  const given =
    node.dispositionParameters?.filename ?? node.parameters?.name ?? "";
  if (given.trim()) return given.trim();
  const ending = ENDINGS[node.type] ?? node.type.split("/")[1] ?? "bin";
  return `${n}.${ending.replace(/[^a-z0-9]/gi, "") || "bin"}`;
};

/** Decides what is shown as text and what is offered as an attachment. */
export function partsOf(root: Structure | undefined): Parts {
  const parts: Parts = { text: null, html: null, attachments: [], inline: [] };
  if (!root) return parts;
  const htmlExists = (node: Structure): boolean =>
    node.type === "text/html" || !!node.childNodes?.some(htmlExists);
  const hasHtml = htmlExists(root);

  const visit = (node: Structure) => {
    const type = node.type.toLowerCase();
    // A forwarded mail stays closed, it is one attachment.
    if (node.childNodes?.length && type !== "message/rfc822") {
      node.childNodes.forEach(visit);
      return;
    }
    if (type.startsWith("multipart/")) return;
    // A mail with only one part has no number for it.
    const part = node.part ?? "1";
    const named =
      node.dispositionParameters?.filename ?? node.parameters?.name ?? "";
    if (node.disposition !== "attachment" && !named) {
      if (type === "text/plain" && parts.text === null) {
        parts.text = part;
        return;
      }
      if (type === "text/html" && parts.html === null) {
        parts.html = part;
        return;
      }
    }
    const file = {
      part,
      name: nameOf(node, parts.attachments.length + 1),
      type,
      // Base64 needs a third more space than the file itself.
      size: Math.round(
        (node.size ?? 0) *
          (node.encoding?.toLowerCase() === "base64" ? 0.73 : 1),
      ),
    };
    const cid = node.id?.replace(/^<|>$/g, "");
    if (
      cid &&
      hasHtml &&
      type.startsWith("image/") &&
      node.disposition !== "attachment"
    ) {
      parts.inline.push({ ...file, cid });
      return;
    }
    // Signatures and delivery notes would only be confusing as files.
    if (
      type === "application/pgp-signature" ||
      type === "application/pkcs7-signature" ||
      type === "application/x-pkcs7-signature"
    )
      return;
    parts.attachments.push(file);
  };
  visit(root);
  return parts;
}
