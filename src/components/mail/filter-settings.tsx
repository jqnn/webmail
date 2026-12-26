"use client";

import { ArrowDown, ArrowUp, Loader2, Plus } from "lucide-react";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { Switch } from "~/components/ui/switch";
import { useI18n, type I18n } from "~/i18n";
import { isAddress } from "~/lib/address";
import { explainFailure } from "~/lib/failure";
import {
  FIELDS,
  TESTS,
  type Condition,
  type Filters,
  type Rule,
} from "~/lib/filter";
import type { Folder } from "~/lib/mail";
import { folderName } from "./folders";
import { IconButton } from "./icon-button";
import { Check, Failed, Hint, Notice, Remove } from "./settings-parts";
import { useFilters, useSaveFilters } from "./use-filters";

export const newRule = (conditions: Condition[]): Rule => ({
  id: crypto.randomUUID(),
  name: "",
  on: true,
  match: "all",
  conditions,
  folder: null,
  seen: false,
  flagged: false,
  forward: null,
});

const pathName = (path: string, folders: Folder[], i18n: I18n) => {
  const folder = folders.find((one) => one.path === path);
  if (!folder) return path;
  return folder.role
    ? folderName(folder, i18n)
    : [...folder.parents, folder.name].join(" / ");
};

const conditionText = (one: Condition, { t }: I18n) =>
  one.field === "newsletter"
    ? t("filters.newsletter")
    : one.field === "larger"
      ? t("filters.largerThan", { size: one.megabytes })
      : t("filters.condition", {
          field: t(`filters.${one.field}`),
          test: t(`filters.${one.test}`),
          value: one.value,
        });

/** A rule in one sentence, as its name and to recognise it. */
function describe(rule: Rule, folders: Folder[], i18n: I18n) {
  const { t, listing } = i18n;
  const when = rule.conditions.length
    ? rule.conditions
        .map((one) => conditionText(one, i18n))
        .join(` ${rule.match === "all" ? t("filters.and") : t("filters.or")} `)
    : t("filters.every");
  const what = listing([
    ...(rule.folder
      ? [t("filters.moves", { name: pathName(rule.folder, folders, i18n) })]
      : []),
    ...(rule.seen ? [t("filters.reads")] : []),
    ...(rule.flagged ? [t("filters.flags")] : []),
    ...(rule.forward ? [t("filters.forwards", { to: rule.forward })] : []),
  ]);
  return { when, what };
}

export function FilterSettings({
  folders,
  first,
}: {
  folders: Folder[];
  /** A rule that was started from a mail. */
  first: Rule | null;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const filters = useFilters();
  const save = useSaveFilters();
  const [edited, setEdited] = useState<Rule | null>(first);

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

  const { rules, include, off } = filters.data;
  const known = edited && rules.some(({ id }) => id === edited.id);
  const change = (next: Partial<Filters>, done?: () => void) =>
    save.mutate(next, { onSuccess: done });
  const problem = save.error && (
    <Failed>{explainFailure(save.error, i18n).text}</Failed>
  );

  if (edited)
    return (
      <RuleEditor
        key={edited.id}
        initial={edited}
        folders={folders}
        busy={save.isPending}
        problem={problem}
        onCancel={() => {
          save.reset();
          setEdited(null);
        }}
        onDelete={
          known
            ? () =>
                change(
                  { rules: rules.filter(({ id }) => id !== edited.id) },
                  () => setEdited(null),
                )
            : undefined
        }
        onSave={(rule) =>
          change(
            {
              rules: known
                ? rules.map((one) => (one.id === rule.id ? rule : one))
                : [...rules, rule],
            },
            () => setEdited(null),
          )
        }
      />
    );

  const move = (from: number, to: number) => {
    const next = [...rules];
    next.splice(to, 0, ...next.splice(from, 1));
    change({ rules: next });
  };
  return (
    <div className="space-y-4">
      <Hint>{t("filters.hint")}</Hint>
      {problem}
      {off && (
        <Notice
          action={t("filters.turnOn")}
          busy={save.isPending}
          onAction={() => change({})}
        >
          {t("filters.off")}
        </Notice>
      )}
      {include.map((name) => (
        <Notice
          key={name}
          action={t("filters.dropScript")}
          busy={save.isPending}
          onAction={() =>
            change({ include: include.filter((one) => one !== name) })
          }
        >
          {t("filters.script", { name })}
        </Notice>
      ))}
      {rules.length > 0 && (
        <ul className="divide-y rounded-[9px] border">
          {rules.map((rule, i) => {
            const { when, what } = describe(rule, folders, i18n);
            const title = rule.name || when;
            return (
              <li
                key={rule.id}
                className="flex items-center gap-3 py-1 pr-1 pl-3"
              >
                <Switch
                  size="sm"
                  aria-label={t("filters.active", { name: title })}
                  checked={rule.on}
                  onCheckedChange={(on) =>
                    change({
                      rules: rules.map((one) =>
                        one.id === rule.id ? { ...one, on } : one,
                      ),
                    })
                  }
                />
                <button
                  type="button"
                  className="focus-visible:ring-ring/50 min-w-0 flex-1 rounded-lg py-2 text-left outline-none focus-visible:ring-3"
                  onClick={() => setEdited(rule)}
                >
                  <span className="block font-medium wrap-anywhere">
                    {title}
                  </span>
                  <span className="text-muted-foreground block text-sm wrap-anywhere">
                    {rule.name ? `${when}: ${what}` : what}
                  </span>
                </button>
                {rules.length > 1 && (
                  <span className="flex">
                    <IconButton
                      label={t("filters.up", { name: title })}
                      size="icon-sm"
                      disabled={i === 0 || save.isPending}
                      onClick={() => move(i, i - 1)}
                    >
                      <ArrowUp />
                    </IconButton>
                    <IconButton
                      label={t("filters.down", { name: title })}
                      size="icon-sm"
                      disabled={i === rules.length - 1 || save.isPending}
                      onClick={() => move(i, i + 1)}
                    >
                      <ArrowDown />
                    </IconButton>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Button
        variant={rules.length ? "outline" : "default"}
        onClick={() =>
          setEdited(newRule([{ field: "from", test: "contains", value: "" }]))
        }
      >
        <Plus />
        {t("filters.new")}
      </Button>
    </div>
  );
}

const KINDS = [...FIELDS, "newsletter", "larger"] as const;
const STAY = "stay";
const OTHER = "other";

function RuleEditor({
  initial,
  folders,
  busy,
  problem,
  onCancel,
  onDelete,
  onSave,
}: {
  initial: Rule;
  folders: Folder[];
  busy: boolean;
  problem: React.ReactNode;
  onCancel: () => void;
  onDelete?: () => void;
  onSave: (rule: Rule) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const [rule, setRule] = useState(initial);
  const [forwards, setForwards] = useState(initial.forward !== null);
  const [created, setCreated] = useState(
    initial.folder !== null &&
      !folders.some(({ path }) => path === initial.folder),
  );
  const [wrong, setWrong] = useState<"value" | "forward" | "action" | null>(
    null,
  );
  const change = (part: Partial<Rule>) => {
    setRule((now) => ({ ...now, ...part }));
    setWrong(null);
  };
  const setCondition = (at: number, one: Condition) =>
    change({ conditions: rule.conditions.map((c, i) => (i === at ? one : c)) });
  const targets = folders.filter(
    ({ role }) => role !== "inbox" && role !== "drafts" && role !== "sent",
  );

  const submit = () => {
    const next: Rule = {
      ...rule,
      name: rule.name.trim(),
      folder: rule.folder?.trim() ? rule.folder.trim() : null,
      forward: forwards ? (rule.forward ?? "").trim() : null,
    };
    if (next.conditions.some((one) => "value" in one && !one.value.trim()))
      return setWrong("value");
    if (next.forward !== null && !isAddress(next.forward))
      return setWrong("forward");
    if (!next.folder && !next.seen && !next.flagged && !next.forward)
      return setWrong("action");
    onSave(next);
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
      <fieldset className="space-y-3">
        <legend className="mb-2 font-medium">{t("filters.if")}</legend>
        {rule.conditions.length > 1 && (
          <Choice
            label={t("filters.match")}
            value={rule.match}
            options={[
              ["all", t("filters.all")],
              ["any", t("filters.any")],
            ]}
            onChange={(match) => change({ match })}
          />
        )}
        {!rule.conditions.length && <Hint>{t("filters.noConditions")}</Hint>}
        {rule.conditions.map((one, i) => (
          <div
            // Rows only have their place.
            key={i}
            className="phone:rounded-[9px] phone:border phone:p-2 flex flex-wrap items-center gap-2"
          >
            <Choice
              label={t("filters.field")}
              value={one.field}
              options={KINDS.map((kind) => [kind, t(`filters.${kind}`)])}
              onChange={(field) =>
                setCondition(
                  i,
                  field === "newsletter"
                    ? { field }
                    : field === "larger"
                      ? { field, megabytes: 5 }
                      : {
                          field,
                          test: "test" in one ? one.test : "contains",
                          value: "value" in one ? one.value : "",
                        },
                )
              }
            />
            {"value" in one && (
              <>
                <Choice
                  label={t("filters.test")}
                  value={one.test}
                  options={TESTS.map((test) => [test, t(`filters.${test}`)])}
                  onChange={(test) => setCondition(i, { ...one, test })}
                />
                <Input
                  className="min-w-40 flex-1 basis-0"
                  aria-label={t("filters.value")}
                  aria-invalid={
                    (wrong === "value" && !one.value.trim()) || undefined
                  }
                  autoCapitalize="none"
                  maxLength={500}
                  value={one.value}
                  onChange={(event) =>
                    setCondition(i, { ...one, value: event.target.value })
                  }
                />
              </>
            )}
            {one.field === "larger" && (
              <label className="flex items-center gap-2">
                <Input
                  className="w-24"
                  type="number"
                  min={1}
                  max={10_000}
                  aria-label={t("filters.larger")}
                  value={one.megabytes}
                  onChange={(event) =>
                    setCondition(i, {
                      ...one,
                      megabytes: Math.min(
                        10_000,
                        Math.max(
                          1,
                          Math.round(event.target.valueAsNumber) || 1,
                        ),
                      ),
                    })
                  }
                />
                MB
              </label>
            )}
            {one.field === "newsletter" && <span className="flex-1" />}
            {one.field === "larger" && <span className="flex-1" />}
            <Remove
              name={conditionText(one, i18n)}
              onClick={() =>
                change({
                  conditions: rule.conditions.filter((_, at) => at !== i),
                })
              }
            />
          </div>
        ))}
        {wrong === "value" && <Failed>{t("filters.valueMissing")}</Failed>}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            change({
              conditions: [
                ...rule.conditions,
                { field: "subject", test: "contains", value: "" },
              ],
            })
          }
        >
          <Plus />
          {t("filters.addCondition")}
        </Button>
      </fieldset>

      <fieldset className="space-y-1">
        <legend className="mb-2 font-medium">{t("filters.then")}</legend>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Choice
            label={t("filters.folder")}
            value={created ? OTHER : (rule.folder ?? STAY)}
            options={[
              [STAY, t("filters.stay")],
              ...targets.map(({ path }): [string, string] => [
                path,
                t("filters.moveTo", { name: pathName(path, folders, i18n) }),
              ]),
              [OTHER, t("filters.newFolder")],
            ]}
            onChange={(path) => {
              setCreated(path === OTHER);
              change({ folder: path === STAY || path === OTHER ? null : path });
            }}
          />
          {created && (
            <Input
              // Chosen just now, and not in a rule that already names it.
              autoFocus={rule.folder === null}
              className="min-w-40 flex-1 basis-0"
              aria-label={t("filters.folderName")}
              placeholder={t("filters.folderName")}
              maxLength={200}
              value={rule.folder ?? ""}
              onChange={(event) => change({ folder: event.target.value })}
            />
          )}
        </div>
        <Check
          checked={rule.seen}
          onChange={(event) => change({ seen: event.target.checked })}
        >
          {t("reader.markRead")}
        </Check>
        <Check
          checked={rule.flagged}
          onChange={(event) => change({ flagged: event.target.checked })}
        >
          {t("reader.flag")}
        </Check>
        <div className="flex flex-wrap items-center gap-x-3">
          <Check
            checked={forwards}
            onChange={(event) => {
              setForwards(event.target.checked);
              setWrong(null);
            }}
          >
            {t("filters.forward")}
          </Check>
          {forwards && (
            <Input
              type="email"
              className="min-w-52 flex-1 basis-0"
              aria-label={t("filters.forward")}
              aria-invalid={wrong === "forward" || undefined}
              autoCapitalize="none"
              value={rule.forward ?? ""}
              onChange={(event) => change({ forward: event.target.value })}
            />
          )}
        </div>
        {wrong === "forward" && (
          <Failed>
            {t("errors.badAddress", { text: rule.forward?.trim() ?? "" })}
          </Failed>
        )}
        {wrong === "action" && <Failed>{t("filters.actionMissing")}</Failed>}
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="rule-name">{t("filters.name")}</Label>
        <Input
          id="rule-name"
          maxLength={200}
          placeholder={t("filters.optional")}
          value={rule.name}
          onChange={(event) => change({ name: event.target.value })}
        />
      </div>

      {problem}
      <div className="flex flex-wrap justify-end gap-2">
        {onDelete && (
          <Button
            type="button"
            variant="destructive"
            className="mr-auto"
            disabled={busy}
            onClick={onDelete}
          >
            {t("filters.delete")}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" busy={busy}>
          {t("filters.save")}
        </Button>
      </div>
    </form>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [value: T, name: string][];
  onChange: (value: T) => void;
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as T)}>
      <SelectTrigger aria-label={label} className="max-w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent position="popper" align="start">
        {options.map(([option, name]) => (
          <SelectItem key={option} value={option}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
