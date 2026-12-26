/** Shapes that server and browser share. */

export type Person = { name: string; address: string };

export const ROLES = [
  "inbox",
  "drafts",
  "sent",
  "archive",
  "junk",
  "trash",
] as const;
export type Role = (typeof ROLES)[number];

export type Folder = {
  path: string;
  /** Last part of the path, for folders without a role. */
  name: string;
  /** Names of the folders above it. */
  parents: string[];
  role: Role | null;
  unread: number;
  total: number;
};

/** One conversation in a list. */
export type Row = {
  /** Stays the same when a new mail joins the conversation. */
  thread: string;
  folder: string;
  /** Newest mail of the conversation in this folder. */
  uid: number;
  /** All its mails in this folder, for actions on the whole conversation. */
  uids: number[];
  from: Person;
  to: Person[];
  subject: string;
  /** Milliseconds, so that it can also be the start of the next page. */
  date: number;
  seen: boolean;
  flagged: boolean;
  answered: boolean;
  attachment: boolean;
};

/** One mail of a conversation, without its text. */
export type Head = Omit<Row, "uids"> & {
  /** Sent by the account itself. */
  own: boolean;
};

export type Attachment = {
  part: string;
  name: string;
  type: string;
  size: number;
};

export type InlineImage = Attachment & { cid: string };

export type Body = {
  text: string | null;
  html: string | null;
  /** The text did not fit completely. */
  cut: boolean;
  attachments: Attachment[];
  /** Images inside the text: Content-ID and part. */
  inline: InlineImage[];
  from: Person;
  to: Person[];
  cc: Person[];
  replyTo: Person[];
  messageId: string;
  references: string[];
};

export const personText = ({ name, address }: Person) => name || address;

const withoutSubaddress = (address: string) =>
  address.toLowerCase().replace(/\+[^@]*(?=@)/, "");

/** Whether two addresses reach the same mailbox. me+shop@ is me@. */
export const sameAddress = (a: string, b: string) =>
  withoutSubaddress(a) === withoutSubaddress(b);

export const isOwn = (address: string, own: string[]) =>
  own.some((mine) => sameAddress(mine, address));
