# Security policy

webmail handles the passwords of mailboxes and shows mails written by strangers. Security reports are therefore handled with priority.

## Supported versions

Security fixes are released for the latest version only. Update to the latest release before reporting an issue, if possible.

| Version                    | Supported                   |
| -------------------------- | --------------------------- |
| Latest release             | Yes                         |
| Older releases             | No                          |
| `nightly` and pre-releases | No, but reports are welcome |

## Reporting a vulnerability

**Do not report vulnerabilities in public issues, discussions, or pull requests.**

Use [GitHub's private vulnerability reporting](https://github.com/jqnn/webmail/security/advisories/new) instead. Please include:

- the versions of webmail and docker-mailserver
- how webmail is deployed (Docker or from source, reverse proxy)
- the steps to reproduce the issue, or a proof of concept; for problems with a mail, its source if possible
- the impact you expect, and what an attacker needs, for example a mailbox on the same server

Remove passwords, mail addresses, and other private data from logs, mails, and configuration files before sending them.

## What to expect

| Step                             | Target                                         |
| -------------------------------- | ---------------------------------------------- |
| First response                   | Within 7 days                                  |
| Fix for critical vulnerabilities | Within 30 days of confirmation, where possible |

You will be kept informed about the progress. Once a fix is available, a security advisory is published, and you are credited in it unless you prefer to remain anonymous. Please keep the details confidential until then.

## Scope

In scope is the code in this repository and the Docker images published from it. Examples:

- bypassing the sign-in or taking over a session
- reading or changing the mails, rules, or settings of another mailbox
- a mail that runs scripts, breaks out of its frame, or loads remote content without being asked to
- disclosure of passwords, or decrypting them from the database alone

Not in scope:

- vulnerabilities in docker-mailserver, Dovecot, or Postfix, which should be reported to those projects
- attacks that require access to the host, to `DATA_DIR` together with a session cookie, or to the memory of the process
- risks described in the [README](README.md#security), such as a mail server without `SPOOF_PROTECTION`
- installations that are exposed to the internet without HTTPS
