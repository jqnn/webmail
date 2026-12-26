"use client";

import { ThemeProvider } from "next-themes";

import { Toaster } from "~/components/ui/sonner";
import { TooltipProvider } from "~/components/ui/tooltip";
import { TRPCReactProvider } from "~/trpc/react";

export function Providers({
  nonce,
  children,
}: {
  nonce?: string;
  children: React.ReactNode;
}) {
  return (
    <ThemeProvider attribute="class" disableTransitionOnChange nonce={nonce}>
      <TRPCReactProvider>
        <TooltipProvider delayDuration={500}>{children}</TooltipProvider>
        {/* Above the list, so that they do not cover the window for writing. */}
        <Toaster
          position="bottom-left"
          offset={{ left: "var(--toast-left)", bottom: 20 }}
          mobileOffset={{ bottom: 80, left: 12, right: 12 }}
        />
      </TRPCReactProvider>
    </ThemeProvider>
  );
}
