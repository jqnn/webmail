"use client";

import { Plus } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { useI18n } from "~/i18n";
import { isAddress } from "~/lib/address";
import { explainFailure } from "~/lib/failure";
import type { Rule } from "~/lib/filter";
import type { Folder } from "~/lib/mail";
import { parseRich, toText } from "~/lib/rich";
import { cn } from "~/lib/utils";
import { api, type RouterOutputs } from "~/trpc/react";
import { FilterSettings } from "./filter-settings";
import { RichText } from "./rich-text-lazy";
import { Failed, Hint, Remove } from "./settings-parts";
import { VacationSettings } from "./vacation-settings";

type Account = RouterOutputs["account"]["get"];

const TABS = ["general", "filters", "vacation"] as const;
export type SettingsStart = {
  tab: (typeof TABS)[number];
  /** A rule that was started from a mail. */
  rule?: Rule;
};

export function Settings({
  account,
  folders,
  start,
  onClose,
}: {
  account: Account;
  folders: Folder[];
  start: SettingsStart;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState(start.tab);
  // Right after the first sign-in, the mails with the aliases in them had not
  // been fetched yet.
  const utils = api.useUtils();
  useEffect(() => void utils.account.get.invalidate(), [utils]);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="top-4 translate-y-0 sm:top-[max(1rem,8vh)] sm:max-h-[calc(100dvh-max(2rem,16vh))] sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("settings.title")}</DialogTitle>
          <DialogDescription>{account.email}</DialogDescription>
        </DialogHeader>
        <Tabs value={tab} onValueChange={(next) => setTab(next as typeof tab)}>
          <TabsList aria-label={t("settings.title")}>
            {TABS.map((one) => (
              <TabsTrigger key={one} value={one}>
                {t(`settings.${one}`)}
              </TabsTrigger>
            ))}
          </TabsList>
          {/* What was typed stays while looking at another tab. */}
          <TabsContent value="general" forceMount>
            <General account={account} onClose={onClose} />
          </TabsContent>
          <TabsContent value="filters" forceMount>
            <FilterSettings folders={folders} first={start.rule ?? null} />
          </TabsContent>
          <TabsContent value="vacation" forceMount>
            <VacationSettings onClose={onClose} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function General({
  account,
  onClose,
}: {
  account: Account;
  onClose: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const { theme = "system", setTheme } = useTheme();
  const utils = api.useUtils();
  const [name, setName] = useState(account.name);
  const [signature, setSignature] = useState(() =>
    parseRich(account.signature),
  );
  const [addresses, setAddresses] = useState(
    account.addresses.filter((address) => address !== account.email),
  );
  const [trusted, setTrusted] = useState(account.trusted);
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  const update = api.account.update.useMutation({
    meta: { quiet: true },
    onSuccess: async () => {
      await utils.account.get.invalidate();
      toast.success(t("settings.saved"));
      onClose();
    },
  });

  const all = [account.email, ...addresses];
  /** Returns the list including what is still in the field, or null. */
  const withTyped = () => {
    const address = typed.trim().toLowerCase();
    if (!address) return addresses;
    if (!isAddress(address)) {
      setWrong(true);
      return null;
    }
    setTyped("");
    const next = all.includes(address) ? addresses : [...addresses, address];
    setAddresses(next);
    return next;
  };
  const suggested = account.suggested.filter((one) => !all.includes(one));

  return (
    <form
      className="space-y-6"
      onSubmit={(event) => {
        event.preventDefault();
        const list = withTyped();
        if (list)
          update.mutate({
            name,
            signature: toText(signature).trim()
              ? JSON.stringify(signature)
              : "",
            addresses: list,
            trusted,
          });
      }}
    >
      {update.error && (
        <Failed>{explainFailure(update.error, i18n).text}</Failed>
      )}

      <div className="space-y-2">
        <Label htmlFor="set-name">{t("settings.name")}</Label>
        <Input
          id="set-name"
          autoComplete="name"
          aria-describedby="set-name-hint"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Hint id="set-name-hint">{t("settings.nameHint")}</Hint>
      </div>

      <div className="space-y-2">
        <Label htmlFor="set-address">{t("settings.addresses")}</Label>
        <Hint id="set-address-hint">{t("settings.addressesHint")}</Hint>
        <ul className="divide-y rounded-[9px] border">
          {all.map((address) => (
            <li
              key={address}
              className="flex min-h-10 items-center gap-2 pr-1 pl-3"
            >
              <span className="min-w-0 flex-1 truncate">{address}</span>
              {address === account.email ? (
                <span className="text-muted-foreground pr-2 text-sm">
                  {t("settings.main")}
                </span>
              ) : (
                <Remove
                  name={address}
                  onClick={() =>
                    setAddresses(addresses.filter((a) => a !== address))
                  }
                />
              )}
            </li>
          ))}
        </ul>
        {suggested.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            <span className="text-muted-foreground mr-1">
              {t("settings.suggested")}
            </span>
            {suggested.map((address) => (
              <Button
                key={address}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAddresses([...addresses, address])}
              >
                <Plus />
                {address}
              </Button>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <Input
            id="set-address"
            type="email"
            autoCapitalize="none"
            placeholder={t("settings.addAddress")}
            aria-describedby="set-address-hint"
            aria-invalid={wrong || undefined}
            value={typed}
            onChange={(event) => {
              setTyped(event.target.value);
              setWrong(false);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              withTyped();
            }}
          />
          <Button type="button" variant="outline" onClick={withTyped}>
            {t("common.add")}
          </Button>
        </div>
        {wrong && (
          <p role="alert" className="text-destructive text-sm">
            {t("errors.badAddress", { text: typed })}
          </p>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-medium">{t("settings.signature")}</p>
        <div className="border-input bg-card focus-within:border-ring focus-within:ring-ring/50 rounded-[9px] border transition-colors focus-within:ring-3">
          <RichText
            value={signature}
            label={t("settings.signature")}
            aria-describedby="set-signature-hint"
            className="min-h-20 px-3 py-2 text-base md:text-[0.9375rem]"
            onChange={setSignature}
          />
        </div>
        <Hint id="set-signature-hint">{t("settings.signatureHint")}</Hint>
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">
          {t("settings.theme")}
        </legend>
        <div className="bg-secondary inline-flex rounded-[9px] p-1">
          {(["system", "light", "dark"] as const).map((option) => (
            <label
              key={option}
              className={cn(
                "has-focus-visible:ring-ring/50 cursor-pointer rounded-md px-3 py-1 text-sm has-focus-visible:ring-3",
                theme === option && "bg-background font-medium shadow-xs",
              )}
            >
              <input
                type="radio"
                name="theme"
                className="sr-only"
                checked={theme === option}
                onChange={() => setTheme(option)}
              />
              {t(`settings.${option}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2">
        <h3 className="text-sm font-medium">{t("settings.images")}</h3>
        {trusted.length ? (
          <ul className="max-h-40 divide-y overflow-y-auto rounded-[9px] border">
            {trusted.map((address) => (
              <li
                key={address}
                className="flex min-h-10 items-center gap-2 pr-1 pl-3"
              >
                <span className="min-w-0 flex-1 truncate">{address}</span>
                <Remove
                  name={address}
                  onClick={() =>
                    setTrusted(trusted.filter((a) => a !== address))
                  }
                />
              </li>
            ))}
          </ul>
        ) : (
          <Hint>{t("settings.imagesNone")}</Hint>
        )}
      </div>

      <Shortcuts />
      {account.version && <Hint>webmail {account.version}</Hint>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" busy={update.isPending}>
          {t("common.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Shortcuts() {
  const { t } = useI18n();
  const keys: [string, string][] = [
    ["J", t("shortcuts.next")],
    ["K", t("shortcuts.previous")],
    ["X", t("shortcuts.select")],
    ["R", t("reader.reply")],
    ["A", t("reader.replyAll")],
    ["F", t("reader.forward")],
    ["E", t("reader.archive")],
    ["#", t("reader.delete")],
    ["S", t("reader.flag")],
    ["U", t("reader.markUnread")],
    ["C", t("nav.compose")],
    ["/", t("shortcuts.search")],
    ["Esc", t("shortcuts.close")],
  ];
  return (
    <details className="pointer-coarse:hidden">
      <summary className="focus-visible:ring-ring/50 w-fit cursor-pointer rounded text-sm font-medium outline-none focus-visible:ring-3">
        {t("settings.shortcuts")}
      </summary>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm sm:grid-cols-[auto_1fr_auto_1fr]">
        {keys.map(([key, label]) => (
          <div key={key} className="contents">
            <dt>
              <kbd className="bg-secondary inline-block min-w-7 rounded-md px-1.5 py-0.5 text-center font-sans">
                {key}
              </kbd>
            </dt>
            <dd className="text-muted-foreground">{label}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
