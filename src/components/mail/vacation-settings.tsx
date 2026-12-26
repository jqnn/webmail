"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { Switch } from "~/components/ui/switch";
import { Textarea } from "~/components/ui/textarea";
import { useI18n } from "~/i18n";
import { explainFailure } from "~/lib/failure";
import type { Vacation } from "~/lib/filter";
import { Failed, Hint } from "./settings-parts";
import { useFilters, useSaveFilters } from "./use-filters";

export function VacationSettings({ onClose }: { onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const filters = useFilters();
  if (filters.isPending)
    return (
      <p role="status" aria-label={t("app.loading")} className="appear-late">
        <Loader2 className="size-4 animate-spin" />
      </p>
    );
  if (!filters.data)
    return (
      <div className="space-y-4">
        <p>{explainFailure(filters.error, i18n).text}</p>
        <Button variant="outline" onClick={() => void filters.refetch()}>
          {t("common.retry")}
        </Button>
      </div>
    );
  const { vacation, off } = filters.data;
  return (
    <VacationForm
      initial={vacation && { ...vacation, on: vacation.on && !off }}
      onClose={onClose}
    />
  );
}

function VacationForm({
  initial,
  onClose,
}: {
  initial: Vacation | null;
  onClose: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const save = useSaveFilters();
  const [form, setForm] = useState<Vacation>(
    initial ?? {
      on: false,
      from: null,
      until: null,
      zone: "",
      subject: t("vacation.defaultSubject"),
      text: "",
    },
  );
  const [wrong, setWrong] = useState<"text" | "days" | null>(null);
  const change = (part: Partial<Vacation>) => {
    setForm((now) => ({ ...now, ...part }));
    setWrong(null);
  };
  const submit = () => {
    if (form.on && !form.text.trim()) return setWrong("text");
    if (form.from && form.until && form.until < form.from)
      return setWrong("days");
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    save.mutate(
      { vacation: { ...form, zone: timeZone } },
      {
        onSuccess: () => {
          toast.success(t("settings.saved"));
          onClose();
        },
      },
    );
  };
  return (
    <form
      noValidate
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex items-center gap-3">
        <Switch
          id="away-on"
          checked={form.on}
          onCheckedChange={(on) => change({ on })}
        />
        <Label htmlFor="away-on" className="text-[0.9375rem]">
          {t("vacation.on")}
        </Label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {(["from", "until"] as const).map((day) => (
          <div key={day} className="space-y-2">
            <Label htmlFor={`away-${day}`}>{t(`vacation.${day}`)}</Label>
            <Input
              id={`away-${day}`}
              type="date"
              aria-describedby="away-days"
              aria-invalid={(wrong === "days" && day === "until") || undefined}
              min={day === "until" ? (form.from ?? undefined) : undefined}
              value={form[day] ?? ""}
              onChange={(event) =>
                change({ [day]: event.target.value || null })
              }
            />
          </div>
        ))}
        <Hint id="away-days" className="sm:col-span-2">
          {t("vacation.days")}
        </Hint>
        {wrong === "days" && (
          <div className="sm:col-span-2">
            <Failed>{t("vacation.wrongDays")}</Failed>
          </div>
        )}
      </div>
      <div className="space-y-2">
        <Label htmlFor="away-subject">{t("compose.subject")}</Label>
        <Input
          id="away-subject"
          maxLength={200}
          value={form.subject}
          onChange={(event) => change({ subject: event.target.value })}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="away-text">{t("compose.message")}</Label>
        <Textarea
          id="away-text"
          rows={6}
          className="min-h-36"
          maxLength={20_000}
          placeholder={t("vacation.example")}
          aria-describedby="away-who"
          aria-invalid={wrong === "text" || undefined}
          value={form.text}
          onChange={(event) => change({ text: event.target.value })}
        />
        {wrong === "text" && <Failed>{t("vacation.noText")}</Failed>}
        <Hint id="away-who">{t("vacation.who")}</Hint>
      </div>
      {save.error && <Failed>{explainFailure(save.error, i18n).text}</Failed>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" busy={save.isPending}>
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}
