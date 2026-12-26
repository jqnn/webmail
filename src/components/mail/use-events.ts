"use client";

import { useEffect } from "react";

import { api } from "~/trpc/react";

/** Fetches what the server reports as changed. */
export function useEvents() {
  const utils = api.useUtils();
  useEffect(() => {
    const changed = new Set<string>();
    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      // Several folders often change together, such as when moving.
      timer = window.setTimeout(() => {
        const folders = [...changed];
        changed.clear();
        void utils.mail.folders.invalidate();
        void utils.mail.conversation.invalidate();
        for (const folder of folders)
          void utils.mail.list.invalidate({ folder });
      }, 120);
    };
    const source = new EventSource("/api/events");
    // Whatever happened since the page was built, or while the connection was
    // interrupted, was not reported.
    source.onopen = () => {
      void utils.mail.folders.invalidate();
      void utils.mail.list.invalidate();
      void utils.mail.conversation.invalidate();
    };
    source.onmessage = (event: MessageEvent<string>) => {
      for (const folder of (JSON.parse(event.data) as { folders: string[] })
        .folders)
        changed.add(folder);
      refresh();
    };
    return () => {
      window.clearTimeout(timer);
      source.close();
    };
  }, [utils]);
}
