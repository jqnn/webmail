"use client";

import { Loader2 } from "lucide-react";
import { useCallback, useState } from "react";

import { Button } from "~/components/ui/button";
import { useI18n } from "~/i18n";
import { explainFailure } from "~/lib/failure";
import { fileUrl } from "~/lib/file-url";
import { hasRemoteImages } from "~/lib/html";
import { isOwn, personText, type Head, type Person } from "~/lib/mail";
import { api } from "~/trpc/react";
import { Attachments } from "./attachments";
import { Avatar } from "./avatar";
import { HtmlBody } from "./html-body";
import { TextBody } from "./text-body";

/** Texts of mails never change, so they are only fetched once. */
export const BODY = { staleTime: Infinity, gcTime: 15 * 60_000 };

const full = ({ name, address }: Person) =>
  name ? `${name} <${address}>` : address;

/** One mail of a conversation. */
export function Message({
  mail,
  own,
  trusted,
  startOpen,
  onMailto,
}: {
  mail: Head;
  own: string[];
  /** Senders whose images are always loaded. */
  trusted: string[];
  startOpen: boolean;
  onMailto: (href: string) => void;
}) {
  const i18n = useI18n();
  const { t, listing } = i18n;
  const [open, setOpen] = useState(startOpen);
  const [details, setDetails] = useState(false);
  const name = mail.own ? t("reader.you") : personText(mail.from);
  const others = mail.to
    .filter(({ address }) => !isOwn(address, own))
    .map(personText);
  const recipients = mail.own
    ? t("reader.toNames", {
        names: listing(mail.to.map(personText)) || t("list.noRecipient"),
      })
    : others.length
      ? t("reader.toNames", {
          names: listing([
            ...(others.length < mail.to.length ? [t("reader.youToo")] : []),
            ...others.slice(0, 3),
            ...(others.length > 3 ? [`+${others.length - 3}`] : []),
          ]),
        })
      : null;
  const time = (
    <time
      dateTime={new Date(mail.date).toISOString()}
      title={i18n.fullTime(mail.date)}
      className="text-muted-foreground shrink-0 text-sm whitespace-nowrap"
    >
      {i18n.mailTime(mail.date)}
    </time>
  );

  if (!open)
    return (
      <section className="border-b last-of-type:border-0">
        <button
          type="button"
          aria-label={t("reader.expand", { name })}
          className="focus-visible:ring-ring/50 hover:bg-muted/70 -mx-3 flex w-[calc(100%+1.5rem)] items-center gap-3 rounded-[10px] px-3 py-3 text-left outline-none focus-visible:ring-3"
          onClick={() => setOpen(true)}
        >
          <Avatar name={mail.from.name} address={mail.from.address} />
          <span className="min-w-0 flex-1 truncate font-semibold">{name}</span>
          {time}
        </button>
      </section>
    );

  return (
    <section className="border-b py-5.5 last-of-type:border-0">
      <header className="mb-3 flex items-center gap-3">
        <Avatar name={mail.from.name} address={mail.from.address} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-3">
            <h3 className="min-w-0 flex-1 truncate font-semibold">{name}</h3>
            {time}
          </div>
          <button
            type="button"
            aria-expanded={details}
            title={t("reader.details")}
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 block max-w-full truncate rounded text-left text-sm outline-none focus-visible:ring-3"
            onClick={() => setDetails(!details)}
          >
            {recipients ?? mail.from.address}
          </button>
        </div>
      </header>
      <div className="wide:pl-12">
        <Content
          mail={mail}
          details={details}
          trusted={trusted}
          onMailto={onMailto}
        />
      </div>
    </section>
  );
}

function Content({
  mail,
  details,
  trusted,
  onMailto,
}: {
  mail: Head;
  details: boolean;
  trusted: string[];
  onMailto: (href: string) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const utils = api.useUtils();
  const { folder, uid } = mail;
  const body = api.mail.body.useQuery({ folder, uid }, BODY);
  const [shown, setShown] = useState(false);
  const trust = api.account.trust.useMutation({
    onSettled: () => utils.account.get.invalidate(),
  });
  const inline = body.data?.inline;
  const cidUrl = useCallback(
    (cid: string) => {
      const part = inline?.find((image) => image.cid === cid)?.part;
      return part
        ? // Without a known type the browser would refuse to show it.
          fileUrl({ folder, uid }, { part, type: "image/png", show: true })
        : null;
    },
    [folder, uid, inline],
  );

  if (body.isPending)
    return (
      <p
        role="status"
        aria-label={t("app.loading")}
        className="appear-late text-muted-foreground py-3"
      >
        <Loader2 className="size-4 animate-spin" />
      </p>
    );
  if (body.error)
    return (
      <div className="space-y-3">
        <p>
          {t("reader.failed")} {explainFailure(body.error, i18n).text}
        </p>
        <Button variant="outline" onClick={() => void body.refetch()}>
          {t("common.retry")}
        </Button>
      </div>
    );

  const { html, text, attachments, cc, cut } = body.data;
  const sender = mail.from.address;
  const images = shown || trusted.includes(sender);
  const readable = html !== null && !!html.trim();
  return (
    <>
      {details && (
        <dl className="text-muted-foreground mb-4 space-y-0.5 text-sm wrap-anywhere">
          <Line label={t("compose.from")} people={[body.data.from]} />
          <Line label={t("compose.to")} people={body.data.to} />
          <Line label={t("compose.cc")} people={cc} />
        </dl>
      )}
      {readable && !images && hasRemoteImages(html) && (
        <div className="bg-highlight mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[10px] px-3.5 py-2.5 text-sm">
          <p className="min-w-56 flex-1">{t("reader.blocked")}</p>
          <span className="flex flex-wrap gap-x-4">
            <Button
              variant="link"
              className="h-8 px-0 text-sm font-semibold"
              onClick={() => setShown(true)}
            >
              {t("reader.showImages")}
            </Button>
            {sender && (
              <Button
                variant="link"
                className="h-auto min-h-8 px-0 text-left text-sm wrap-anywhere whitespace-normal"
                onClick={() => {
                  setShown(true);
                  trust.mutate(sender);
                }}
              >
                {t("reader.trust", { address: sender })}
              </Button>
            )}
          </span>
        </div>
      )}
      {cut && (
        <p className="text-muted-foreground mb-3 text-sm">{t("reader.cut")}</p>
      )}
      {readable ? (
        <HtmlBody
          html={html}
          images={images}
          fileUrl={cidUrl}
          onMailto={onMailto}
        />
      ) : text?.trim() ? (
        <TextBody text={text} onMailto={onMailto} />
      ) : (
        <p className="text-muted-foreground">{t("reader.empty")}</p>
      )}
      <Attachments mail={mail} files={attachments} />
    </>
  );
}

const Line = ({ label, people }: { label: string; people: Person[] }) =>
  people.length > 0 && (
    <div className="flex gap-2">
      <dt className="shrink-0">{label}:</dt>
      <dd className="text-foreground">{people.map(full).join(", ")}</dd>
    </div>
  );
