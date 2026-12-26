"use client";

import dynamic from "next/dynamic";

import { Skeleton } from "~/components/ui/skeleton";

/**
 * Only runs in the browser: times depend on its time zone and columns on its
 * size. The data still arrives with the page.
 */
const MailApp = dynamic(
  () => import("./mail-app").then((module) => module.MailApp),
  { ssr: false, loading: Placeholder },
);

export const MailLoader = ({ title }: { title: string }) => (
  <MailApp title={title} />
);

function Placeholder() {
  return (
    <div className="wide:grid-cols-[216px_384px_1fr] phone:grid-cols-1 grid h-full grid-cols-[64px_340px_1fr]">
      <div className="bg-sidebar phone:hidden" />
      <div className="appear-late border-r p-4">
        <Rows />
      </div>
    </div>
  );
}

export const Rows = () => (
  <div aria-hidden className="space-y-5 pt-2">
    {[70, 50, 85, 60, 75, 45].map((width) => (
      <div key={width} className="flex items-center gap-3 px-3">
        <Skeleton className="size-9 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3.5 w-2/5" />
          <Skeleton className="h-3" style={{ width: `${width}%` }} />
        </div>
      </div>
    ))}
  </div>
);
