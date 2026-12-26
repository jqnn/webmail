"use client";

import { Button } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";

/** A button with only a symbol. Its name appears when pointing at it. */
export function IconButton({
  label,
  shortcut,
  shown = shortcut,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "aria-label"> & {
  label: string;
  shortcut?: string;
  /** The same as people know it, if it differs. */
  shown?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          aria-keyshortcuts={shortcut}
          {...props}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent sideOffset={6}>
        {label}
        {shown && <kbd className="font-sans opacity-60">{shown}</kbd>}
      </TooltipContent>
    </Tooltip>
  );
}
