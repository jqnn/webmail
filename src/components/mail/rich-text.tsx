"use client";

import { createNodeFromContent, getSchema, type Editor } from "@tiptap/core";
import { Blockquote } from "@tiptap/extension-blockquote";
import { Bold } from "@tiptap/extension-bold";
import { Document } from "@tiptap/extension-document";
import { HardBreak } from "@tiptap/extension-hard-break";
import { Heading } from "@tiptap/extension-heading";
import { Italic } from "@tiptap/extension-italic";
import { Link } from "@tiptap/extension-link";
import {
  BulletList,
  ListItem,
  ListKeymap,
  OrderedList,
} from "@tiptap/extension-list";
import { Paragraph } from "@tiptap/extension-paragraph";
import { Strike } from "@tiptap/extension-strike";
import { Text } from "@tiptap/extension-text";
import { Underline } from "@tiptap/extension-underline";
import { Placeholder, Selection, UndoRedo } from "@tiptap/extensions";
import { Fragment, Slice, type Node } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import {
  Bold as BoldIcon,
  Check,
  Heading as HeadingIcon,
  Italic as ItalicIcon,
  Link as LinkIcon,
  List,
  ListOrdered,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Underline as UnderlineIcon,
  Unlink,
} from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useI18n } from "~/i18n";
import { isAddress } from "~/lib/address";
import { fromText, type Rich, type RichNode } from "~/lib/rich";
import { cn } from "~/lib/utils";
import { IconButton } from "./icon-button";

const extensions = [
  Document,
  Paragraph,
  Text,
  HardBreak,
  Bold,
  Italic,
  Underline,
  Strike,
  Heading.configure({ levels: [1, 2, 3] }),
  Blockquote,
  BulletList,
  OrderedList,
  ListItem,
  ListKeymap,
  Link.configure({
    openOnClick: false,
    protocols: ["http", "https", "mailto", "tel"],
    // "Rechnung.pdf" and "Plan.md" are no addresses.
    shouldAutoLink: (url) => /^(?:https?:\/\/|www\.)/i.test(url),
    HTMLAttributes: { target: null, rel: null, class: null },
  }),
  UndoRedo,
  // Shows what is about to become a link while its address is typed.
  Selection.configure({ className: "selected" }),
];

/** Empty lines contain a line break in HTML, or they would have no height. */
const withoutFillers = (node: RichNode): RichNode =>
  node.type === "paragraph" &&
  node.content?.length === 1 &&
  node.content[0]!.type === "hardBreak"
    ? { type: "paragraph" }
    : node.content
      ? { ...node, content: node.content.map(withoutFillers) }
      : node;

/** What of an HTML text the editor can work with. */
export function fromHtml(html: string): Rich {
  // Paragraphs of other programs have space in between, ours do not.
  const spaced = html.replace(
    /<\/p>\s*(?=<p\b(?![^>]*margin:\s*0))/gi,
    "</p><p></p>",
  );
  const doc = createNodeFromContent(spaced, getSchema(extensions), {
    slice: false,
  }) as Node;
  return withoutFillers(doc.toJSON() as Rich) as Rich;
}

/** "a.example" → "https://a.example", or null if it cannot be a link. */
function toHref(typed: string): string | null {
  const text = typed.trim();
  if (/^(?:https?:\/\/|mailto:|tel:)\S+$/i.test(text)) return text;
  if (isAddress(text)) return `mailto:${text}`;
  return /^[^\s:/]+\.[^\s:/]{2,}(?:[/:?#]\S*)?$/.test(text)
    ? `https://${text}`
    : null;
}

export type RichTextHandle = {
  /** Adds lines below everything that is there. */
  append: (doc: Rich) => void;
};

/** Text field with formatting. */
export function RichText({
  value,
  label,
  placeholder,
  autoFocus = false,
  cursor = 1,
  onChange,
  onFiles,
  onReady,
  className,
  tools,
  ...describedBy
}: {
  /** Only the first one counts. After that, the editor knows it better. */
  value: Rich;
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
  /** Where it starts then, usually at the beginning of the text. */
  cursor?: number;
  onChange: (doc: Rich) => void;
  /** Files from the clipboard. */
  onFiles?: (files: FileList) => void;
  onReady?: (handle: RichTextHandle) => void;
  className?: string;
  /** Where the tools appear. Without it, below the text. */
  tools?: HTMLElement | null;
  "aria-describedby"?: string;
}) {
  const [link, setLink] = useState(false);
  // The editor is created once, but has to call what is current by then.
  const files = useRef(onFiles);
  useEffect(() => {
    files.current = onFiles;
  });
  const [options] = useState(() => ({
    extensions: [
      ...extensions,
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
    content: value,
    autofocus: autoFocus && cursor,
    coreExtensionOptions: {
      clipboardTextSerializer: { blockSeparator: "\n" },
    },
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        ...(describedBy["aria-describedby"] && {
          "aria-describedby": describedBy["aria-describedby"],
        }),
      },
      // Otherwise empty lines would get lost.
      clipboardTextParser: (
        text: string,
        _context: unknown,
        _plain: boolean,
        view: Editor["view"],
      ) =>
        new Slice(
          Fragment.from(
            (fromText(text.replace(/\n$/, "")).content ?? []).map((node) =>
              view.state.schema.nodeFromJSON(node),
            ),
          ),
          1,
          1,
        ),
      handlePaste: (_view: unknown, event: ClipboardEvent) => {
        const data = event.clipboardData;
        // Office programs add a picture of the text to the text.
        if (!files.current || !data?.files.length || data.getData("text/plain"))
          return false;
        files.current(data.files);
        return true;
      },
    },
  }));
  const editor = useEditor({
    ...options,
    immediatelyRender: true,
    onUpdate: ({ editor }) => onChange(editor.getJSON() as Rich),
  });

  const ready = useEffectEvent(() => {
    onReady?.({
      append: ({ content = [] }) => {
        editor
          .chain()
          .insertContentAt(editor.state.doc.content.size, content, {
            applyInputRules: false,
            applyPasteRules: false,
          })
          .run();
      },
    });
  });
  useEffect(() => {
    ready();
  }, [editor]);

  const bar = link ? (
    <LinkField
      editor={editor}
      onDone={() => {
        // At once, or the next letters would go nowhere.
        editor.view.focus();
        setLink(false);
      }}
    />
  ) : (
    <Tools editor={editor} onLink={() => setLink(true)} />
  );

  return (
    <>
      <EditorContent
        editor={editor}
        className={cn("rich-text", className)}
        // Next to the text, but still meant for it.
        onMouseDown={(event) => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          editor.commands.focus("end");
        }}
        onKeyDown={(event) => {
          if (
            event.key.toLowerCase() === "k" &&
            (event.metaKey || event.ctrlKey)
          ) {
            event.preventDefault();
            setLink(true);
          }
        }}
      />
      {tools === undefined ? bar : tools && createPortal(bar, tools)}
    </>
  );
}

const BAR = "flex shrink-0 items-center gap-0.5";

function Tools({ editor, onLink }: { editor: Editor; onLink: () => void }) {
  const { t } = useI18n();
  const active = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor.isActive("bold"),
      italic: editor.isActive("italic"),
      underline: editor.isActive("underline"),
      strike: editor.isActive("strike"),
      heading: editor.isActive("heading"),
      bulletList: editor.isActive("bulletList"),
      orderedList: editor.isActive("orderedList"),
      blockquote: editor.isActive("blockquote"),
      link: editor.isActive("link"),
    }),
  });
  const mac = /Mac|iP(hone|ad)/.test(navigator.platform);
  const keys = (letter: string) =>
    [
      `Control+${letter}`,
      `${mac ? "⌘" : t("format.control")} ${letter}`,
    ] as const;
  const run = () => editor.chain().focus();
  const tools: [
    label: string,
    Icon: typeof BoldIcon,
    onClick: () => void,
    pressed?: boolean,
    shortcut?: readonly [technical: string, shown: string],
  ][] = [
    [
      t("format.bold"),
      BoldIcon,
      () => run().toggleBold().run(),
      active.bold,
      keys("B"),
    ],
    [
      t("format.italic"),
      ItalicIcon,
      () => run().toggleItalic().run(),
      active.italic,
      keys("I"),
    ],
    [
      t("format.underline"),
      UnderlineIcon,
      () => run().toggleUnderline().run(),
      active.underline,
      keys("U"),
    ],
    [
      t("format.strike"),
      Strikethrough,
      () => run().toggleStrike().run(),
      active.strike,
    ],
    [
      t("format.heading"),
      HeadingIcon,
      () =>
        active.heading
          ? run().setParagraph().run()
          : run().toggleHeading({ level: 2 }).run(),
      active.heading,
    ],
    [
      t("format.list"),
      List,
      () => run().toggleBulletList().run(),
      active.bulletList,
    ],
    [
      t("format.numbers"),
      ListOrdered,
      () => run().toggleOrderedList().run(),
      active.orderedList,
    ],
    [
      t("format.quote"),
      Quote,
      () => run().toggleBlockquote().run(),
      active.blockquote,
    ],
    [t("format.link"), LinkIcon, onLink, active.link, keys("K")],
    [
      t("format.clear"),
      RemoveFormatting,
      () => run().unsetAllMarks().clearNodes().run(),
    ],
  ];
  return (
    <div
      role="toolbar"
      aria-label={t("format.label")}
      className={cn(BAR, "flex-wrap")}
    >
      {tools.map(([label, Icon, onClick, pressed, shortcut]) => (
        <IconButton
          key={label}
          label={label}
          shortcut={shortcut?.[0]}
          shown={shortcut?.[1]}
          size="icon-sm"
          aria-pressed={pressed}
          className="text-muted-foreground aria-pressed:bg-secondary aria-pressed:text-foreground"
          // The text keeps the cursor and, on phones, the keyboard.
          onMouseDown={(event) => event.preventDefault()}
          onClick={onClick}
        >
          <Icon />
        </IconButton>
      ))}
    </div>
  );
}

function LinkField({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const { t } = useI18n();
  const [before] = useState(
    () => (editor.getAttributes("link").href as string | undefined) ?? "",
  );
  const [typed, setTyped] = useState(before);
  const [wrong, setWrong] = useState(false);
  const apply = () => {
    if (!typed.trim()) return remove();
    const href = toHref(typed);
    if (!href) return setWrong(true);
    const chain = editor.chain().extendMarkRange("link");
    if (editor.state.selection.empty && !before)
      chain.insertContent({
        type: "text",
        text: typed.trim(),
        marks: [{ type: "link", attrs: { href } }],
      });
    else chain.setLink({ href });
    // What is typed next belongs behind the link, not into it.
    chain
      .command(({ tr, state }) => {
        tr.setSelection(TextSelection.create(tr.doc, tr.selection.to));
        tr.removeStoredMark(state.schema.marks.link!);
        return true;
      })
      .run();
    onDone();
  };
  const remove = () => {
    editor.chain().extendMarkRange("link").unsetLink().run();
    onDone();
  };
  return (
    <div className={BAR}>
      <input
        autoFocus
        type="text"
        inputMode="url"
        autoCapitalize="none"
        autoComplete="off"
        spellCheck={false}
        aria-label={t("format.address")}
        aria-invalid={wrong || undefined}
        placeholder={t("format.address")}
        className="border-input focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 h-8 min-w-0 flex-1 rounded-lg border bg-transparent px-2.5 text-base outline-none focus-visible:ring-3 aria-invalid:ring-3 md:text-sm"
        value={typed}
        onChange={(event) => {
          setTyped(event.target.value);
          setWrong(false);
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== "Escape") return;
          // Neither closes nor sends anything around it.
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "Enter") apply();
          else onDone();
        }}
      />
      <IconButton label={t("format.apply")} size="icon-sm" onClick={apply}>
        <Check />
      </IconButton>
      <IconButton label={t("format.unlink")} size="icon-sm" onClick={remove}>
        <Unlink />
      </IconButton>
    </div>
  );
}
