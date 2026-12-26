<img src="assets/icon.svg" width="64" height="64" alt="">

# webmail

[![CI](https://github.com/jqnn/webmail/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/jqnn/webmail/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/jqnn/webmail)](https://github.com/jqnn/webmail/releases/latest)
[![License](https://img.shields.io/github/license/jqnn/webmail)](LICENSE)

A fast, self-hosted webmail for [docker-mailserver](https://github.com/docker-mailserver/docker-mailserver). It talks to the mail server over IMAP, SMTP, and ManageSieve, needs no changes to it apart from [one Fail2ban exception](#fail2ban) and, for filter rules, [one setting](#filter-rules-and-vacation-notice), and comes as a single container of about 55 MB.

![Inbox with an open conversation](docs/screenshots/inbox.png)

> [!NOTE]
> The interface is available in English and German. It follows the language settings of the browser and falls back to English.

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Installation](#installation)
- [Configuration](#configuration)
- [Security](#security)
- [Operations](#operations)
- [Troubleshooting](#troubleshooting)
- [Development](#development)
- [License](#license)

## Features

- **Conversations.** Mails that belong together are shown together, including your own answers from the sent folder.
- **Live.** New mail appears by itself while a tab is open.
- **Aliases.** docker-mailserver aliases show up as filters next to your folders, and a reply is sent from the address the mail was written to.
- **Search** over all folders: sender and subject at once, the text of the mails right after.
- **Undo** for archiving, moving, deleting, and sending.
- **Writing** with automatic drafts, attachments by drag and drop, address suggestions, signature, and a reminder if you mention an attachment but forgot it.
- **Formatting** with headings, lists, quotes, and links. Quoted and forwarded mails keep their look and their images. A mail without any formatting is still sent as plain text.
- **Filter rules** that sort, mark, or forward incoming mail, and a **vacation notice** for certain days. The mail server applies them, even if nobody is signed in.
- **Privacy.** Images from the internet stay blocked until you allow them, per mail or per sender.
- **Keyboard shortcuts**, light and dark appearance, and a layout for phones and tablets.

| Writing, dark                                                 | Phone                                                                     |
| ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| ![Reply to a mail in dark mode](docs/screenshots/compose.png) | <img src="docs/screenshots/phone.png" width="260" alt="Inbox on a phone"> |

![Filter rules in the settings](docs/screenshots/filters.png)

Not included: calendars and an address book. The suggestions in the recipient fields come from the mails in your mailbox.

## How it works

Your mail stays on the mail server. The webmail keeps a small SQLite database with sessions, settings, and a cache of the mail lists (sender, recipients, subject, date, flags), so that lists open without waiting for IMAP. Mail texts and attachments are never cached; they are fetched when you open a mail. The database can be deleted at any time: only settings such as aliases and signatures are lost, and everyone has to sign in again.

Built with Next.js, tRPC, Prisma, Tailwind CSS, and shadcn/ui.

## Installation

### Docker Compose

```sh
mkdir webmail && cd webmail
curl -fsSL -o compose.yaml https://raw.githubusercontent.com/jqnn/webmail/main/compose.example.yaml
# Set MAIL_HOST to the name of your mail server
docker compose up -d
```

Add the [Fail2ban exception](#fail2ban) before others use it. Then open <http://127.0.0.1:3000> and sign in with the address and password of a mailbox. There are no separate accounts.

Under **Settings**, enter your name and confirm the aliases that were found in your mails.

### Fail2ban

> [!IMPORTANT]
> For the mail server, every sign-in comes from the webmail container. By default, docker-mailserver blocks an address for a week after six wrong passwords. Without an exception, a few typing mistakes could lock out everyone who uses the webmail.

If you use docker-mailserver with `ENABLE_FAIL2BAN=1`, create `docker-data/dms/config/fail2ban-jail.cf` with the address from which the webmail reaches the mail server:

```ini
[DEFAULT]
ignoreip = 127.0.0.1/8 172.16.0.0/12
```

`172.16.0.0/12` covers the default networks of Docker. If you know the subnet of the shared network, enter only that one. Restart docker-mailserver afterwards. The webmail limits failed sign-ins itself, see [Security](#security).

### Filter rules and vacation notice

Both are stored on the mail server as a Sieve script. The webmail needs access to it over ManageSieve, which docker-mailserver only offers with this setting:

```yaml
environment:
  ENABLE_MANAGESIEVE: 1
ports:
  - "4190:4190" # Not needed if both containers share a network
```

Everything else works without it. Three things to know:

- Only one script can be active per mailbox. If there already is one, from another program or a `.dovecot.sieve` file, it stays and runs before the rules of the webmail. Its name is shown above the rules, where you can also turn it off.
- If you place a `<mailbox>.dovecot.sieve` file in the config directory of docker-mailserver, it replaces the active script whenever it changes. Use either this file or the webmail.
- Forwarded mails keep their original sender, so other servers may take them for forged. `ENABLE_SRS=1` in docker-mailserver prevents some of these refusals.

### In the same network as the mail server

If both containers share a Docker network, the webmail can reach the mail server by its container name. The certificate is still issued for the public name, so give that as well:

```yaml
environment:
  MAIL_HOST: mailserver
  MAIL_TLS_NAME: mail.example.com
```

### Reverse proxy

Never expose the webmail to the internet without HTTPS. The proxy in front of it should:

- set `X-Forwarded-Proto` and `X-Forwarded-Host` (or keep `Host`), and overwrite values sent by clients. The session cookie is only marked as secure if the proxy reports `https`.
- allow uploads of at least 25 MB, for example `client_max_body_size 30m` in nginx.
- not buffer `/api/events`, which reports new mail and stays open. nginx, Caddy, and Traefik need no setting for this.

### Faster text search

Searching sender and subject is always fast. For the text of the mails, the mail server does the work. With large mailboxes, turn on its index as described under [Full-Text Search](https://docker-mailserver.github.io/docker-mailserver/latest/config/advanced/full-text-search/) in the docker-mailserver documentation.

## Configuration

| Variable                               | Description                                                                                                      | Default                              |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| `MAIL_HOST`                            | Address of the mail server. Required                                                                             |                                      |
| `MAIL_TLS_NAME`                        | Name in its certificate, if it differs from `MAIL_HOST`                                                          |                                      |
| `MAIL_TLS_VERIFY`                      | `false` accepts any certificate. Only for a self-signed one in your own network                                  | `true`                               |
| `IMAP_PORT`                            | Port for reading                                                                                                 | `993`                                |
| `IMAP_SECURITY`                        | `tls` or `starttls`. Unprotected connections are not possible                                                    | `tls` on 993, otherwise `starttls`   |
| `SMTP_PORT`                            | Port for sending                                                                                                 | `465`                                |
| `SMTP_SECURITY`                        | `tls` or `starttls`                                                                                              | `tls` on 465, otherwise `starttls`   |
| `SIEVE_PORT`                           | Port for filter rules and the vacation notice                                                                    | `4190`                               |
| `SIEVE_SECURITY`                       | `tls` or `starttls`                                                                                              | `starttls`                           |
| `IMAP_HOST`, `SMTP_HOST`, `SIEVE_HOST` | Only if these are different servers                                                                              | `MAIL_HOST`                          |
| `APP_NAME`                             | Shown on the sign-in page, above the folders, and in the browser tab                                             | `Mail`                               |
| `SESSION_DAYS`                         | How long a sign-in lasts without being used                                                                      | `30`                                 |
| `UNDO_SECONDS`                         | How long a sent mail can be taken back. `0` sends at once                                                        | `8`                                  |
| `MAX_UPLOAD_MB`                        | Largest attachment. docker-mailserver itself refuses mails above 25 MB by default (`POSTFIX_MESSAGE_SIZE_LIMIT`) | `25`                                 |
| `LOG_FORMAT`                           | `text` or `json`                                                                                                 | `text`                               |
| `DATABASE_URL`                         | SQLite database                                                                                                  | `file:/data/webmail.db` in the image |
| `DATA_DIR`                             | Attachments of mails that are being written                                                                      | `/data` in the image                 |

## Security

- **Passwords.** The mail server checks them. For the time of a session, the password is stored encrypted with a key that only exists in the cookie of the browser. A stolen database contains neither passwords nor valid sessions, but it does contain senders and subjects of the cached lists. Signing out from the last browser deletes that cache.
- **Guessing.** After five wrong passwords for a mailbox, or 100 overall, further attempts are refused for ten minutes. Existing sessions are not affected.
- **HTML mails** are written by strangers. They are cleaned with DOMPurify, shown in a sandboxed frame that runs no scripts, and a Content Security Policy forbids everything else. Attachments that could contain scripts are only offered for download.
- **Sender addresses.** Set `SPOOF_PROTECTION=1` in docker-mailserver, so that it only lets people send from their own mailbox and aliases.
- **Rights.** The container starts as root only to take over `/data`, and then continues as user 1000. With `user:` in the compose file, it never has root rights; the directory must then be writable for that user.

Report vulnerabilities privately as described in the [security policy](SECURITY.md), not in a public issue.

## Operations

- **Health.** `GET /api/health` answers `{"status":"ok"}`. The image uses it for its own health check. It does not test the mail server.
- **Updates.** `docker compose pull && docker compose up -d`. The database is migrated on startup. Mails that are waiting for the end of the undo time are sent before the container stops.
- **Backup.** Only `/data/webmail.db` matters, and only for the settings.
- **Logs** contain errors and refused sign-ins, but no subjects or texts.

### Image tags

| Tag                       | Content                                           |
| ------------------------- | ------------------------------------------------- |
| `latest`                  | Latest release                                    |
| `0.1.1`                   | A fixed release, built from the Git tag `v0.1.1`  |
| `nightly`                 | Current state of `main`, checked every four hours |
| `nightly-<commit>-<time>` | One particular nightly                            |

All images are built for `linux/amd64` and `linux/arm64`.

## Troubleshooting

| Message                                                       | Reason                                                                                                                                  |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| The certificate of the mail server does not match its address | `MAIL_HOST` is not the name in the certificate. Set `MAIL_TLS_NAME`                                                                     |
| The mail server does not answer                               | Wrong host or port, or Fail2ban has blocked the webmail. `docker logs webmail` shows the reason, `setup fail2ban` the blocked addresses |
| The mail server does not allow … as the sender                | The address is not an alias of this mailbox. Create it with `setup alias add`                                                           |
| The mail server does not offer access to filters              | `ENABLE_MANAGESIEVE=1` is missing in docker-mailserver, or port 4190 cannot be reached. The log names the reason                        |
| New mail only shows up after a minute                         | The proxy buffers or closes `/api/events`                                                                                               |

For other problems, check `docker compose logs webmail` and open an [issue](https://github.com/jqnn/webmail/issues). Remove mail addresses and other private data from the logs first.

## Development

Requires [Bun](https://bun.sh), Node.js 26 as in the image, and Docker. Node.js 27 prereleases do not work with Next.js yet.

```sh
bun install
cp .env.example .env
server/test-mailserver.sh       # a docker-mailserver with test mailboxes, prints the values for .env
bun run dev
```

| Command                          | Purpose                                           |
| -------------------------------- | ------------------------------------------------- |
| `bun run check`                  | Lint, types, and unit tests                       |
| `bun run test:mailserver`        | Integration tests. **Empties the test mailboxes** |
| `bun run format:write`           | Formats the code                                  |
| `bun run db:generate`            | Creates a migration after a change to the schema  |
| `docker build -t webmail .`      | Builds the image                                  |
| `server/test-mailserver.sh stop` | Removes the test mail server                      |

Pushing a tag such as `v0.1.1` publishes a release. Pre-releases such as `v0.2.0-beta.1` do not become `latest`.

## License

Copyright 2026 Jan Scherping. Licensed under the [Apache License 2.0](LICENSE).

webmail is an independent project and is not affiliated with docker-mailserver.
