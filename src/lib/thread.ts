/** Message-IDs from a header such as "References". */
export const messageIds = (header: string | undefined): string[] =>
  header?.match(/<[^<>\s]+>/g) ?? [];

/**
 * All mails of a conversation carry the ID of the first one: at the start of
 * "References", or in "In-Reply-To" if a program leaves the former out. Only
 * needing the mail itself, it does not matter in which order or from which
 * folder mails arrive.
 */
export const threadKey = (mail: {
  messageId: string;
  inReplyTo?: string;
  references?: string;
}): string =>
  messageIds(mail.references)[0] ??
  messageIds(mail.inReplyTo)[0] ??
  mail.messageId;
