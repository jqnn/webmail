import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

const port = z.coerce.number().int().min(1).max(65535);

export const env = createEnv({
  server: {
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    /** SQLite file with sessions, settings and the cache of the mail lists. */
    DATABASE_URL: z.string().min(1),
    /** Attachments are kept here until their mail has been sent. */
    DATA_DIR: z.string().default("./data"),
    LOG_FORMAT: z.enum(["text", "json"]).default("text"),

    /** Shown above the folders and in the browser tab. */
    APP_NAME: z.string().default("Mail"),
    /** How long a sign-in lasts without being used. */
    SESSION_DAYS: z.coerce.number().positive().default(30),
    /** Largest attachment. docker-mailserver itself refuses more than 25 MB. */
    MAX_UPLOAD_MB: z.coerce.number().positive().default(25),
    /** For this long a mail can be taken back after sending. */
    UNDO_SECONDS: z.coerce.number().min(0).max(60).default(8),

    /** Address of the mail server, e.g. the name of its container. */
    MAIL_HOST: z.string().min(1),
    IMAP_HOST: z.string().optional(),
    IMAP_PORT: port.default(993),
    /** Without it, 993 uses TLS and every other port STARTTLS. */
    IMAP_SECURITY: z.enum(["tls", "starttls"]).optional(),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: port.default(465),
    /** Without it, 465 uses TLS and every other port STARTTLS. */
    SMTP_SECURITY: z.enum(["tls", "starttls"]).optional(),
    /** Filter rules and vacation notices need ManageSieve. */
    SIEVE_HOST: z.string().optional(),
    SIEVE_PORT: port.default(4190),
    SIEVE_SECURITY: z.enum(["tls", "starttls"]).default("starttls"),
    /** Name in the certificate, if it differs from the address above. */
    MAIL_TLS_NAME: z.string().optional(),
    /** Only turn off for a self-signed certificate in your own network. */
    MAIL_TLS_VERIFY: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
  },
  client: {},
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL: process.env.DATABASE_URL,
    DATA_DIR: process.env.DATA_DIR,
    LOG_FORMAT: process.env.LOG_FORMAT,
    APP_NAME: process.env.APP_NAME,
    SESSION_DAYS: process.env.SESSION_DAYS,
    MAX_UPLOAD_MB: process.env.MAX_UPLOAD_MB,
    UNDO_SECONDS: process.env.UNDO_SECONDS,
    MAIL_HOST: process.env.MAIL_HOST,
    IMAP_HOST: process.env.IMAP_HOST,
    IMAP_PORT: process.env.IMAP_PORT,
    IMAP_SECURITY: process.env.IMAP_SECURITY,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PORT: process.env.SMTP_PORT,
    SMTP_SECURITY: process.env.SMTP_SECURITY,
    SIEVE_HOST: process.env.SIEVE_HOST,
    SIEVE_PORT: process.env.SIEVE_PORT,
    SIEVE_SECURITY: process.env.SIEVE_SECURITY,
    MAIL_TLS_NAME: process.env.MAIL_TLS_NAME,
    MAIL_TLS_VERIFY: process.env.MAIL_TLS_VERIFY,
  },
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  emptyStringAsUndefined: true,
});
