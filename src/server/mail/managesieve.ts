import "server-only";

import { connect as connectTcp, isIP, type Socket } from "node:net";
import { connect as connectTls } from "node:tls";

import { env } from "~/env";
import { explain, MailError } from "~/server/errors";
import { log } from "~/server/log";
import { shared } from "~/server/shared";
import { tls, type Credentials } from "./imap";

/** Shorter than for IMAP: a server without ManageSieve often stays silent. */
const TIMEOUT = 6_000;
/** No script comes close. Protects against a server that never stops. */
const MAX_ANSWER = 4_000_000;

type Token = string | { atom: string };
type Answer = { ok: boolean; code: string; text: string; lines: Token[][] };

/** "a\"b" or, if there is something unusual in it, {5+} and then the text. */
const quote = (text: string) =>
  /^[^\r\n\0"\\]{0,900}$/.test(text)
    ? `"${text}"`
    : `{${Buffer.byteLength(text)}+}\r\n${text}`;

/**
 * Reads one complete answer from the start of the buffer. Null while a part of
 * it is still missing.
 */
export function parseAnswer(
  buffer: Buffer,
): { answer: Answer; length: number } | null {
  const lines: Token[][] = [];
  let at = 0;
  for (;;) {
    const line: Token[] = [];
    for (;;) {
      const char = buffer[at];
      if (char === undefined) return null;
      if (char === 0x0d) {
        if (buffer[at + 1] === undefined) return null;
        at += 2;
        break;
      }
      if (char === 0x20) {
        at++;
      } else if (char === 0x22) {
        let text = at + 1;
        while (buffer[text] !== 0x22) {
          if (buffer[text] === 0x5c) text++;
          if (buffer[text] === undefined) return null;
          text++;
        }
        line.push(
          buffer
            .toString("utf8", at + 1, text)
            .replace(/\\(.)/gs, (_, escaped: string) => escaped),
        );
        at = text + 1;
      } else if (char === 0x7b) {
        const end = buffer.indexOf("}\r\n", at);
        if (end < 0) return null;
        const size = parseInt(buffer.toString("latin1", at + 1, end), 10);
        const start = end + 3;
        if (buffer.length < start + size) return null;
        line.push(buffer.toString("utf8", start, start + size));
        at = start + size;
      } else if (char === 0x28) {
        // A response code such as (QUOTA/MAXSIZE) or (TAG {3+}…).
        const end = buffer.indexOf(")", at);
        if (end < 0) return null;
        line.push({ atom: buffer.toString("utf8", at, end + 1) });
        at = end + 1;
      } else {
        const start = at;
        while (
          buffer[at] !== undefined &&
          ![0x20, 0x0d, 0x28].includes(buffer[at]!)
        )
          at++;
        if (buffer[at] === undefined) return null;
        line.push({ atom: buffer.toString("latin1", start, at).toUpperCase() });
      }
    }
    const [first, ...rest] = line;
    if (typeof first === "object" && /^(OK|NO|BYE)$/.test(first.atom)) {
      const code = rest.find((token) => typeof token === "object");
      return {
        answer: {
          ok: first.atom === "OK",
          code: code ? code.atom.replace(/^\(|\)$/g, "").toUpperCase() : "",
          text: rest.filter((token) => typeof token === "string").join(" "),
          lines,
        },
        length: at,
      };
    }
    lines.push(line);
  }
}

/** One connection to the mail server for reading and changing Sieve scripts. */
export class ManageSieve {
  private buffer: Buffer = Buffer.alloc(0);
  private waiting: {
    resolve: (answer: Answer) => void;
    reject: (error: Error) => void;
  } | null = null;
  private failure: Error | null = null;

  private constructor(private socket: Socket) {
    this.listen();
  }

  private listen() {
    this.socket.setTimeout(TIMEOUT);
    this.socket.on("data", (data: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, data]);
      if (this.buffer.length > MAX_ANSWER) this.fail(broken("answer too long"));
      else this.next();
    });
    this.socket.on("timeout", () => this.fail(broken("no answer in time")));
    this.socket.on("error", (error) => this.fail(error));
    this.socket.on("close", () => this.fail(broken("connection closed")));
  }

  private fail(error: Error) {
    this.failure ??= error;
    this.socket.destroy();
    this.waiting?.reject(this.failure);
    this.waiting = null;
  }

  private next() {
    if (!this.waiting) return;
    const found = parseAnswer(this.buffer);
    if (!found) return;
    this.buffer = this.buffer.subarray(found.length);
    this.waiting.resolve(found.answer);
    this.waiting = null;
  }

  private answer() {
    return new Promise<Answer>((resolve, reject) => {
      if (this.failure) return reject(this.failure);
      this.waiting = { resolve, reject };
      this.next();
    });
  }

  private async command(name: string, ...args: string[]): Promise<Answer> {
    const answer = this.answer();
    this.socket.write(`${[name, ...args.map(quote)].join(" ")}\r\n`);
    return answer;
  }

  /** The same, but a refusal is an error. */
  private async must(name: string, ...args: string[]) {
    const answer = await this.command(name, ...args);
    if (!answer.ok)
      throw new MailError("sieveRefused", { reason: answer.text || name });
    return answer;
  }

  static async open({ email, password }: Credentials): Promise<ManageSieve> {
    const host = env.SIEVE_HOST ?? env.IMAP_HOST ?? env.MAIL_HOST;
    const options = {
      ...tls,
      // A server name must not be an IP address.
      servername: tls.servername ?? (isIP(host) ? undefined : host),
      host,
    };
    const secure = env.SIEVE_SECURITY === "tls";
    const client = new ManageSieve(
      secure
        ? connectTls({ ...options, port: env.SIEVE_PORT })
        : connectTcp(env.SIEVE_PORT, host),
    );
    try {
      let greeting = await client.answer();
      if (!secure) {
        await client.must("STARTTLS");
        // Whatever arrived before the encryption could come from anyone.
        client.buffer = Buffer.alloc(0);
        client.socket.removeAllListeners();
        client.socket.setTimeout(0);
        client.socket = connectTls({ ...options, socket: client.socket });
        client.listen();
        greeting = await client.answer();
      }
      const sasl = greeting.lines.find(([name]) => name === "SASL")?.[1];
      if (typeof sasl !== "string" || !/\bPLAIN\b/i.test(sasl))
        throw broken("no way to sign in is offered");
      const login = await client.command(
        "AUTHENTICATE",
        "PLAIN",
        Buffer.from(`\0${email}\0${password}`).toString("base64"),
      );
      if (!login.ok) throw broken(login.text);
      return client;
    } catch (error) {
      client.close();
      report(error);
      const known = explain(error);
      // A refused sign-in is no reason to sign out: IMAP did accept it.
      throw known instanceof MailError && known.key === "certificate"
        ? known
        : new MailError("noSieve", {}, error);
    }
  }

  close() {
    if (!this.failure) this.socket.end("LOGOUT\r\n");
    this.failure ??= broken("closed");
  }

  async list(): Promise<{ name: string; active: boolean }[]> {
    const { lines } = await this.must("LISTSCRIPTS");
    return lines.flatMap(([name, state]) =>
      typeof name === "string"
        ? [{ name, active: typeof state === "object" }]
        : [],
    );
  }

  async get(name: string): Promise<string> {
    const { lines } = await this.must("GETSCRIPT", name);
    const script = lines[0]?.[0];
    return typeof script === "string" ? script : "";
  }

  /** The server checks the script and refuses it if there is a mistake. */
  put = (name: string, script: string) => this.must("PUTSCRIPT", name, script);
  /** An empty name turns all filters off. */
  activate = (name: string) => this.must("SETACTIVE", name);
}

/** Every page asks for the vacation notice, but one line in the log is enough. */
const reported = shared("sieve", () => ({ reason: "" }));
function report(error: unknown) {
  const reason = String(error);
  if (reported.reason === reason) return;
  reported.reason = reason;
  log.warn("sieve", "filters are not available", {
    host: env.SIEVE_HOST ?? env.IMAP_HOST ?? env.MAIL_HOST,
    port: env.SIEVE_PORT,
    security: env.SIEVE_SECURITY,
    reason: error,
  });
}

const broken = (reason: string) =>
  Object.assign(new Error(reason), { code: "ESIEVE" });

export async function withSieve<T>(
  credentials: Credentials,
  run: (client: ManageSieve) => Promise<T>,
): Promise<T> {
  const client = await ManageSieve.open(credentials);
  try {
    return await run(client);
  } catch (error) {
    if (!(error instanceof MailError))
      log.warn("sieve", "connection lost", { reason: error });
    throw explain(error);
  } finally {
    client.close();
  }
}
