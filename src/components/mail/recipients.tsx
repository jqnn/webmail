"use client";

import { keepPreviousData } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useId, useRef, useState } from "react";

import { useI18n } from "~/i18n";
import { parsePeople } from "~/lib/address";
import type { Person } from "~/lib/mail";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { Avatar } from "./avatar";

/**
 * Addresses as small tags, with suggestions from earlier mails. What is being
 * typed (`text`) belongs to the form, so that it is not lost when sending.
 */
export function Recipients({
  label,
  people,
  onPeople,
  text,
  onText,
  autoFocus,
  children,
}: {
  label: string;
  people: Person[];
  onPeople: (people: Person[]) => void;
  text: string;
  onText: (text: string) => void;
  autoFocus?: boolean;
  children?: React.ReactNode;
}) {
  const { t } = useI18n();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const query = text.trim();
  const contacts = api.compose.contacts.useQuery(query, {
    enabled: open && query.length > 0,
    placeholderData: keepPreviousData,
  });
  const taken = new Set(people.map(({ address }) => address.toLowerCase()));
  const found = query
    ? (contacts.data ?? []).filter(({ address }) => !taken.has(address))
    : [];
  const shown = open && found.length > 0;
  const at = Math.min(active, found.length - 1);

  const add = (more: Person[]) => {
    onPeople([
      ...people,
      ...more.filter(({ address }) => !taken.has(address.toLowerCase())),
    ]);
    setActive(0);
  };
  const commit = () => {
    const { people: more, rest } = parsePeople(text);
    if (more.length) add(more);
    onText(rest);
  };

  return (
    <div
      className="focus-within:border-ring relative mx-5 flex min-h-11 items-start gap-3 border-b"
      onMouseDown={(event) => {
        // Clicking next to the field also means the field.
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        input.current?.focus();
      }}
    >
      <label
        htmlFor={id}
        className="text-muted-foreground w-16 shrink-0 leading-11"
      >
        {label}
      </label>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 py-1.5">
        {people.map((person) => (
          <span
            key={person.address}
            title={person.address}
            className="bg-secondary flex h-8 max-w-full items-center rounded-lg pl-2.5 text-sm"
          >
            <span className="truncate">{person.name || person.address}</span>
            <button
              type="button"
              aria-label={t("common.remove", {
                name: person.name || person.address,
              })}
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 grid size-8 shrink-0 place-items-center rounded-lg outline-none focus-visible:ring-3"
              onClick={() => {
                onPeople(people.filter((p) => p !== person));
                input.current?.focus();
              }}
            >
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          ref={input}
          id={id}
          type="text"
          inputMode="email"
          role="combobox"
          aria-expanded={shown}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={shown ? `${id}-${at}` : undefined}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus={autoFocus}
          className="h-8 min-w-32 flex-1 bg-transparent text-base outline-none md:text-[0.9375rem]"
          value={text}
          onChange={({ target: { value } }) => {
            setOpen(true);
            setActive(0);
            // Whole lists are often pasted.
            if (/[,;\n]/.test(value)) {
              const { people: more, rest } = parsePeople(value);
              if (more.length) add(more);
              onText(more.length ? rest : value);
            } else onText(value);
          }}
          onBlur={() => {
            setOpen(false);
            commit();
          }}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && !text && people.length)
              onPeople(people.slice(0, -1));
            else if (event.key === "Enter" || (event.key === "Tab" && shown)) {
              if (event.metaKey || event.ctrlKey) return;
              event.preventDefault();
              if (shown) {
                add([found[at]!]);
                onText("");
              } else commit();
            } else if (event.key === " " && parsePeople(text).people.length) {
              event.preventDefault();
              commit();
            } else if (shown && event.key === "ArrowDown") {
              event.preventDefault();
              setActive((at + 1) % found.length);
            } else if (shown && event.key === "ArrowUp") {
              event.preventDefault();
              setActive((at - 1 + found.length) % found.length);
            } else if (shown && event.key === "Escape") {
              event.stopPropagation();
              setOpen(false);
            }
          }}
        />
      </div>
      {children}
      {shown && (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label={label}
          className="bg-popover ring-foreground/10 absolute top-full right-0 left-0 z-10 mt-1 max-h-72 overflow-y-auto rounded-lg p-1 shadow-md ring-1"
        >
          {found.map((person, i) => (
            <li
              key={person.address}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === at}
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5",
                i === at && "bg-accent",
              )}
              onPointerMove={() => setActive(i)}
              onMouseDown={(event) => {
                event.preventDefault();
                add([person]);
                onText("");
              }}
            >
              <Avatar {...person} className="size-8 text-xs" />
              <span className="grid min-w-0 leading-tight">
                <span className="truncate">
                  {person.name || person.address}
                </span>
                {person.name && (
                  <span className="text-muted-foreground truncate text-sm">
                    {person.address}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
