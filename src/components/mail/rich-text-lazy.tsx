"use client";

import { useEffect, useRef, useState } from "react";

import { fromText, joined } from "~/lib/rich";
import { cn } from "~/lib/utils";
import type * as RichTextModule from "./rich-text";

type Module = typeof RichTextModule;
let loaded: Module | null = null;
let loading: Promise<Module> | null = null;

/** The editor is large. Whoever only reads mails does not have to load it. */
export const loadEditor = () =>
  (loading ??= import("./rich-text").then(
    (found) => (loaded = found),
    (error: unknown) => {
      // The next attempt may succeed.
      loading = null;
      throw error;
    },
  ));

export const fromHtml = async (html: string) =>
  (await loadEditor()).fromHtml(html);

/**
 * Until the editor is there, a simple text field takes its place. Otherwise
 * the first words would get lost or, worse, count as keyboard shortcuts.
 */
export function RichText(
  props: React.ComponentProps<typeof RichTextModule.RichText>,
) {
  const [module, setModule] = useState(loaded);
  const [typed, setTyped] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (module) return;
    let gone = false;
    loadEditor().then(
      (found) => {
        if (gone) return;
        setFocused(document.activeElement === field.current);
        setModule(found);
      },
      // Then this mail is written without formatting.
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [module]);

  const { value, label, placeholder, autoFocus, className, onChange } = props;
  // A new line would otherwise push the signature away from the text.
  const withTyped = (text: string) =>
    text ? joined(fromText(text), value) : value;
  if (module)
    return (
      <module.RichText
        {...props}
        value={withTyped(typed)}
        autoFocus={autoFocus ?? focused}
        // Behind what has been typed so far.
        cursor={
          typed.split("\n").reduce((at, line) => at + line.length + 2, 0) - 1
        }
      />
    );
  return (
    <textarea
      ref={field}
      aria-label={label}
      placeholder={placeholder}
      autoFocus={autoFocus}
      className={cn(
        "w-full resize-none bg-transparent outline-none",
        className,
      )}
      value={typed}
      onChange={(event) => {
        setTyped(event.target.value);
        onChange(withTyped(event.target.value));
      }}
    />
  );
}
