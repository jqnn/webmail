"use client";

import { useSearchParams } from "next/navigation";
import { useMemo } from "react";

export type Place = {
  /** Path of the folder. */
  folder: string;
  /** Only mails to this own address. */
  address: string | null;
  query: string;
  /** The open mail. In search results it can lie in any folder. */
  mail: { folder: string; uid: number } | null;
};

const write = (place: Place) => {
  const params = new URLSearchParams();
  if (place.folder !== "INBOX") params.set("f", place.folder);
  if (place.address) params.set("a", place.address);
  if (place.query) params.set("q", place.query);
  if (place.mail) {
    params.set("m", `${place.mail.uid}`);
    if (place.mail.folder !== place.folder) params.set("mf", place.mail.folder);
  }
  const text = params.toString();
  return text ? `/?${text}` : "/";
};

/**
 * What is being looked at stands in the address: reloading keeps it, and "back"
 * on a phone closes the open mail.
 */
export function useNav() {
  const params = useSearchParams();
  return useMemo(() => {
    const folder = params.get("f") ?? "INBOX";
    const uid = Number(params.get("m"));
    const place: Place = {
      folder,
      address: params.get("a"),
      query: params.get("q") ?? "",
      mail: uid > 0 ? { folder: params.get("mf") ?? folder, uid } : null,
    };
    const go = (change: Partial<Place>, replace = false) => {
      const next = write({ ...place, ...change });
      if (replace) window.history.replaceState(null, "", next);
      else window.history.pushState(null, "", next);
    };
    return {
      ...place,
      go,
      toFolder: (path: string) =>
        go({ folder: path, address: null, query: "", mail: null }),
      /** From one mail to the next there is only one step back to the list. */
      open: (mail: { folder: string; uid: number }) =>
        go(
          { mail: { folder: mail.folder, uid: mail.uid } },
          place.mail !== null,
        ),
      close: () => go({ mail: null }, true),
    };
  }, [params]);
}
export type Nav = ReturnType<typeof useNav>;
