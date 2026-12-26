"use client";

import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Paperclip,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { useI18n } from "~/i18n";
import { parsePeople } from "~/lib/address";
import { explainFailure, markShown, type Problem } from "~/lib/failure";
import { fromText, joined } from "~/lib/rich";
import { cn } from "~/lib/utils";
import { api, type RouterOutputs } from "~/trpc/react";
import {
  isBlank,
  isInside,
  mentionsAttachment,
  toLetter,
  withoutQuote,
  type Draft,
  type Upload,
} from "./draft";
import { IconButton } from "./icon-button";
import { Recipients } from "./recipients";
import type { RichTextHandle } from "./rich-text";
import { fromHtml, RichText } from "./rich-text-lazy";

const FIELDS = ["to", "cc", "bcc"] as const;
type Field = (typeof FIELDS)[number];
type Uploading = { key: string; name: string; share: number };

/**
 * Window for writing. Saves itself as a draft: shortly after every change, and
 * when it is closed.
 */
export function Composer({
  initial,
  onClose,
  onSent,
  onDiscarded,
}: {
  initial: Draft;
  onClose: () => void;
  onSent: (sent: RouterOutputs["compose"]["send"], draft: Draft) => void;
  onDiscarded: (draft: Draft) => void;
}) {
  const i18n = useI18n();
  const { t, bytes } = i18n;
  const account = api.account.get.useQuery().data;
  const addresses = account?.addresses ?? [initial.from];

  const [draft, setDraft] = useState(initial);
  const [typed, setTyped] = useState({ to: "", cc: "", bcc: "" });
  const [copies, setCopies] = useState(
    initial.cc.length > 0 || initial.bcc.length > 0,
  );
  const [small, setSmall] = useState(false);
  const [state, setState] = useState<"new" | "saving" | "saved" | "unsaved">(
    initial.draft ? "saved" : "new",
  );
  const [uploading, setUploading] = useState<Uploading[]>([]);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [question, setQuestion] = useState<"subject" | "attachment" | null>(
    null,
  );
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const editor = useRef<RichTextHandle>(null);
  /** The tools stand below everything that scrolls. */
  const [tools, setTools] = useState<HTMLElement | null>(null);

  const quiet = { meta: { quiet: true } };
  const { mutateAsync: save } = api.compose.save.useMutation(quiet);
  const { mutateAsync: send } = api.compose.send.useMutation(quiet);
  const { mutateAsync: adopt } = api.compose.adopt.useMutation(quiet);
  const removeUpload = api.compose.removeUpload.useMutation(quiet);

  // Saving runs besides React: always with the latest state, one at a time.
  const latest = useRef(initial);
  const dirty = useRef(false);
  const finished = useRef(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<number>(undefined);

  const persist = useCallback(() => {
    window.clearTimeout(timer.current);
    queue.current = queue.current.then(async () => {
      if (!dirty.current || finished.current) return;
      dirty.current = false;
      setState("saving");
      try {
        const { draft } = await save(toLetter(latest.current));
        latest.current = { ...latest.current, draft };
        setState(dirty.current ? "new" : "saved");
      } catch (error) {
        markShown(error);
        dirty.current = true;
        setState("unsaved");
      }
    });
    return queue.current;
  }, [save]);

  const change = useCallback(
    (
      part: Partial<Draft> | ((draft: Draft) => Partial<Draft>),
      // What was not typed by a person is no reason to keep a draft.
      typed = true,
    ) => {
      const next = {
        ...latest.current,
        ...(typeof part === "function" ? part(latest.current) : part),
      };
      latest.current = next;
      setDraft(next);
      if (!typed) return;
      dirty.current = true;
      setState("new");
      setProblem(null);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void persist(), 2000);
    },
    [persist],
  );

  // Whatever closes the window, the text is kept.
  useEffect(() => () => void persist(), [persist]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current && !finished.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const adopted = useRef(false);
  useEffect(() => {
    const { adopt: other } = initial;
    if (!other || adopted.current) return;
    adopted.current = true;
    const items = other.files.map(({ part, name }) => ({
      key: `adopt-${part}`,
      name,
      share: 0.5,
    }));
    setUploading((list) => [...list, ...items]);
    adopt(other)
      .then((uploads) =>
        change(
          (now) => ({
            attachments: [...now.attachments, ...uploads],
            adopt: undefined,
          }),
          // A draft that was saved in the meantime lacks these files.
          latest.current.draft !== undefined || dirty.current,
        ),
      )
      .catch((error: Problem) => {
        markShown(error);
        setProblem(explainFailure(error, i18n).text);
      })
      .finally(() =>
        setUploading((list) => list.filter((item) => !items.includes(item))),
      );
  }, [initial, adopt, change, i18n]);

  const upload = (files: Iterable<File>) => {
    for (const file of files) {
      const key = crypto.randomUUID();
      setUploading((list) => [...list, { key, name: file.name, share: 0 }]);
      // Only this older interface reports how far an upload has got.
      const request = new XMLHttpRequest();
      request.open("POST", `/api/upload?name=${encodeURIComponent(file.name)}`);
      request.setRequestHeader(
        "Content-Type",
        file.type || "application/octet-stream",
      );
      request.responseType = "json";
      request.upload.onprogress = ({ loaded, total }) =>
        setUploading((list) =>
          list.map((item) =>
            item.key === key ? { ...item, share: loaded / total } : item,
          ),
        );
      request.onloadend = () => {
        setUploading((list) => list.filter((item) => item.key !== key));
        const answer = request.response as (Upload & { error?: string }) | null;
        if (request.status === 200 && answer)
          change((now) => ({ attachments: [...now.attachments, answer] }));
        else
          setProblem(
            answer?.error ??
              (request.status === 413
                ? t("errors.mailTooLarge")
                : t("errors.uploadFailed", { name: file.name })),
          );
      };
      request.send(file);
    }
  };

  /** What was typed but not confirmed yet also counts. */
  const collect = (): boolean => {
    const wrong: string[] = [];
    const rest = { ...typed };
    const people = Object.fromEntries(
      FIELDS.map((field) => {
        const parsed = parsePeople(typed[field]);
        if (parsed.rest) wrong.push(parsed.rest);
        rest[field] = parsed.rest;
        return [field, [...draft[field], ...parsed.people]];
      }),
    ) as Pick<Draft, Field>;
    if (FIELDS.some((field) => people[field].length !== draft[field].length))
      change(people);
    setTyped(rest);
    if (wrong.length) {
      setProblem(t("errors.badAddress", { text: wrong.join(", ") }));
      return false;
    }
    if (FIELDS.every((field) => !people[field].length)) {
      setProblem(t("errors.noRecipient"));
      return false;
    }
    return true;
  };

  const submit = async (sure: { subject?: boolean; attachment?: boolean }) => {
    if (sending || uploading.length || !collect()) return;
    const now = latest.current;
    if (!now.subject.trim() && !sure.subject) return setQuestion("subject");
    if (
      !now.attachments.some((file) => !isInside(file, now)) &&
      !sure.attachment &&
      mentionsAttachment(now.text)
    )
      return setQuestion("attachment");
    setQuestion(null);
    setSending(true);
    window.clearTimeout(timer.current);
    // A version that is just being saved would otherwise remain as a draft.
    await queue.current;
    finished.current = true;
    try {
      const sent = await send(toLetter(latest.current));
      onSent(sent, { ...latest.current, draft: sent.draft });
    } catch (error) {
      markShown(error);
      finished.current = false;
      dirty.current = true;
      setProblem(explainFailure(error as Problem, i18n).text);
      setSending(false);
    }
  };

  const discard = async () => {
    window.clearTimeout(timer.current);
    finished.current = true;
    onClose();
    await queue.current;
    onDiscarded(latest.current);
  };
  const close = () => {
    if (isBlank(latest.current, account)) void discard();
    else onClose();
  };

  /** The quote becomes part of the text, as far as it consists of text. */
  const editQuote = async () => {
    const { quote } = latest.current;
    if (!quote || !editor.current) return;
    const text = quote.html ? await fromHtml(quote.html) : fromText(quote.text);
    editor.current.append(joined(fromText(""), text));
    change(withoutQuote);
  };
  const attached = draft.attachments.filter((file) => !isInside(file, draft));

  const title = draft.subject.trim() || t(`compose.${initial.kind}`);
  const status =
    state === "saving"
      ? t("compose.saving")
      : state === "saved"
        ? t("compose.saved")
        : state === "unsaved"
          ? t("compose.unsaved")
          : "";

  const recipients = (field: Field, extra?: React.ReactNode) => (
    <Recipients
      label={t(`compose.${field}`)}
      people={draft[field]}
      onPeople={(people) => change({ [field]: people })}
      text={typed[field]}
      onText={(text) => {
        setTyped((all) => ({ ...all, [field]: text }));
        setProblem(null);
      }}
      autoFocus={field === "to" && !initial.to.length}
    >
      {extra}
    </Recipients>
  );

  return (
    <>
      <div
        role="dialog"
        aria-label={title}
        className={cn(
          "bg-background fixed right-6 bottom-6 z-40 flex max-h-[calc(100dvh-3rem)] w-[min(600px,calc(100vw-3rem))] flex-col overflow-hidden rounded-[14px] border shadow-[0_18px_50px_-12px_#1d1a2466]",
          small
            ? "phone:right-3 phone:bottom-20 phone:w-[calc(100vw-1.5rem)]"
            : "phone:inset-0 phone:max-h-none phone:w-full phone:rounded-none phone:border-0",
        )}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          upload(event.dataTransfer.files);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            void submit({});
          } else if (event.key === "Escape" && !event.defaultPrevented) {
            event.stopPropagation();
            close();
          }
        }}
      >
        <header className="flex shrink-0 items-center gap-1 py-2 pr-2.5 pl-5">
          <h2 className="min-w-0 flex-1 truncate font-semibold">{title}</h2>
          <IconButton
            label={small ? t("compose.restore") : t("compose.minimize")}
            size="icon-sm"
            aria-expanded={!small}
            onClick={() => setSmall(!small)}
          >
            {small ? <ChevronUp /> : <ChevronDown />}
          </IconButton>
          <IconButton label={t("common.close")} size="icon-sm" onClick={close}>
            <X />
          </IconButton>
        </header>

        <div
          hidden={small}
          className={cn("min-h-0 flex-1 flex-col", !small && "flex")}
        >
          <div className="thin-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
            {addresses.length > 1 && (
              <div className="mx-5 flex min-h-11 shrink-0 items-center gap-3 border-b">
                <span className="text-muted-foreground w-16 shrink-0">
                  {t("compose.from")}
                </span>
                <Select
                  value={draft.from}
                  onValueChange={(from) => change({ from })}
                >
                  <SelectTrigger
                    aria-label={t("compose.from")}
                    className="-ml-3 h-10 min-w-0 border-transparent bg-transparent dark:bg-transparent"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent position="popper" align="start">
                    {[...new Set([...addresses, draft.from])].map((address) => (
                      <SelectItem key={address} value={address}>
                        {address}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {recipients(
              "to",
              !copies && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground mt-1.5"
                  onClick={() => setCopies(true)}
                >
                  {t("compose.addCc")}
                </Button>
              ),
            )}
            {copies && recipients("cc")}
            {copies && recipients("bcc")}
            <label className="focus-within:border-ring mx-5 flex min-h-11 shrink-0 items-center gap-3 border-b">
              <span className="text-muted-foreground w-16 shrink-0">
                {t("compose.subject")}
              </span>
              <input
                className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none md:text-[0.9375rem]"
                maxLength={900}
                value={draft.subject}
                onChange={(event) => change({ subject: event.target.value })}
              />
            </label>
            <RichText
              value={initial.text}
              label={t("compose.message")}
              placeholder={t("compose.placeholder")}
              autoFocus={initial.to.length > 0}
              className="min-h-60 flex-1 shrink-0 px-5 py-4 text-base leading-[1.6]"
              onChange={(text) => change({ text })}
              onFiles={upload}
              onReady={(handle) => {
                editor.current = handle;
              }}
              tools={tools}
            />
            {draft.quote && (
              <div className="mx-5 mb-3 flex flex-wrap items-center gap-x-1 text-sm">
                <button
                  type="button"
                  className="bg-secondary text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 min-w-0 flex-1 truncate rounded-lg px-3 py-2 text-left outline-none focus-visible:ring-3"
                  title={t("compose.quote")}
                  aria-label={t("compose.quote")}
                  onClick={() => void editQuote()}
                >
                  {draft.quote.text.replace(/\s+/g, " ").slice(0, 120)}
                </button>
                <IconButton
                  label={t("compose.removeQuote")}
                  size="icon-sm"
                  onClick={() => change(withoutQuote)}
                >
                  <X />
                </IconButton>
              </div>
            )}
            {(attached.length > 0 || uploading.length > 0) && (
              <ul className="mx-5 mb-3 flex flex-wrap gap-2">
                {attached.map((file) => (
                  <li
                    key={file.id}
                    className="flex h-9 max-w-full items-center gap-2 rounded-lg border pl-3 text-sm"
                  >
                    <span className="truncate">{file.name}</span>
                    <span className="text-muted-foreground shrink-0">
                      {bytes(file.size)}
                    </span>
                    <button
                      type="button"
                      aria-label={t("common.remove", { name: file.name })}
                      className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 grid size-8.5 shrink-0 place-items-center rounded-lg outline-none focus-visible:ring-3"
                      onClick={() => {
                        change((now) => ({
                          attachments: now.attachments.filter(
                            ({ id }) => id !== file.id,
                          ),
                        }));
                        // Only once no version refers to it any more.
                        void persist().then(() =>
                          removeUpload.mutate([file.id]),
                        );
                      }}
                    >
                      <X className="size-3.5" />
                    </button>
                  </li>
                ))}
                {uploading.map((file) => (
                  <li
                    key={file.key}
                    className="relative flex h-9 max-w-full items-center gap-2 overflow-hidden rounded-lg border px-3 text-sm"
                  >
                    <Loader2 className="size-3.5 shrink-0 animate-spin" />
                    <span className="truncate">{file.name}</span>
                    <span
                      role="progressbar"
                      aria-label={file.name}
                      aria-valuenow={Math.round(file.share * 100)}
                      className="bg-primary absolute bottom-0 left-0 h-0.5"
                      style={{ width: `${file.share * 100}%` }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </div>

          {problem && (
            <p
              role="alert"
              className="text-destructive bg-destructive/10 mx-5 mb-1 rounded-lg px-3 py-2 text-sm wrap-anywhere"
            >
              {problem}
            </p>
          )}
          <div ref={setTools} className="mx-4 shrink-0 pt-1.5" />
          <footer className="flex shrink-0 items-center gap-1 px-5 pt-2 pb-4">
            <Button
              className="mr-1 h-10"
              busy={sending}
              disabled={uploading.length > 0}
              aria-keyshortcuts="Control+Enter"
              onClick={() => void submit({})}
            >
              <Send />
              {t("compose.send")}
            </Button>
            <IconButton
              label={t("compose.attach")}
              onClick={() => picker.current?.click()}
            >
              <Paperclip />
            </IconButton>
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              onChange={(event) => {
                upload(event.target.files ?? []);
                event.target.value = "";
              }}
            />
            <span
              role="status"
              className={cn(
                "min-w-0 flex-1 truncate text-right text-sm",
                state === "unsaved"
                  ? "text-destructive"
                  : "text-muted-foreground",
              )}
            >
              {status}
            </span>
            <IconButton
              label={t("compose.discard")}
              onClick={() => void discard()}
            >
              <Trash2 />
            </IconButton>
          </footer>
        </div>
        {dragging && (
          <div className="bg-background/90 border-ring pointer-events-none absolute inset-2 grid place-items-center rounded-xl border-2 border-dashed font-medium">
            {t("compose.drop")}
          </div>
        )}
      </div>

      <Dialog
        open={question !== null}
        onOpenChange={(open) => !open && setQuestion(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {question === "attachment"
                ? t("compose.forgotten")
                : t("compose.noSubject")}
            </DialogTitle>
            <DialogDescription>
              {question === "attachment"
                ? t("compose.forgottenHint")
                : t("compose.noSubjectHint")}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setQuestion(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={() =>
                void submit({
                  subject: true,
                  attachment: question === "attachment",
                })
              }
            >
              {t("compose.noSubjectSend")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Accompanies a sent mail: offers to take it back, and says what became of it
 * even if the window was closed long ago.
 */
export function useOutbox(
  reopen: (draft: Draft) => void,
  openDraft: (uid: number) => void,
) {
  const i18n = useI18n();
  const utils = api.useUtils();
  const quiet = { meta: { quiet: true } };
  const { mutateAsync: outcome } = api.compose.outcome.useMutation(quiet);
  const { mutateAsync: cancel } = api.compose.cancel.useMutation();
  return useCallback(
    async (
      { id, draft, seconds }: RouterOutputs["compose"]["send"],
      written: Draft,
    ) => {
      const { t } = i18n;
      const show = { id, duration: Infinity };
      toast.loading(t("compose.sending"), {
        ...show,
        action: seconds
          ? {
              label: t("common.undo"),
              onClick: (event) => {
                event.preventDefault();
                void cancel(id).then((result) => {
                  if (!result.cancelled) return;
                  toast.dismiss(id);
                  reopen({ ...written, draft: result.draft });
                });
              },
            }
          : undefined,
      });
      const late = window.setTimeout(
        () =>
          toast.loading(t("compose.sending"), { ...show, action: undefined }),
        seconds * 1000,
      );
      const done = { id, action: undefined, duration: 4000 };
      try {
        const { state, refused } = await outcome(id);
        window.clearTimeout(late);
        if (state === "cancelled") return;
        if (refused)
          toast.warning(t("compose.sent"), {
            ...done,
            description: refused,
            duration: 20_000,
          });
        else toast.success(t("compose.sent"), done);
      } catch (error) {
        window.clearTimeout(late);
        toast.error(t("compose.notSent"), {
          ...done,
          description: explainFailure(error as Problem, i18n).text,
          duration: Infinity,
          closeButton: true,
          action: draft
            ? {
                label: t("compose.openDraft"),
                onClick: () => openDraft(draft),
              }
            : undefined,
        });
      } finally {
        void utils.mail.list.invalidate();
        void utils.mail.folders.invalidate();
      }
    },
    [i18n, utils, outcome, cancel, reopen, openDraft],
  );
}
