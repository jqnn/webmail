import { cn } from "~/lib/utils";

const HUES = [
  [330, 45],
  [200, 45],
  [35, 60],
  [150, 32],
  [265, 45],
  [5, 55],
] as const;

const initials = (name: string) => {
  const words = name
    .replace(/@.*/, "")
    .split(/[\s._-]+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
  return (words.length > 1 ? [words[0]!, words.at(-1)!] : words)
    .map((word) => [...word][0])
    .join("")
    .toUpperCase();
};

/** Initials on a colour that always stays the same for a person. */
export function Avatar({
  name,
  address,
  className,
}: {
  name: string;
  address: string;
  className?: string;
}) {
  const sum = [...(address || name)].reduce(
    (total, letter) => total + letter.charCodeAt(0),
    0,
  );
  const [hue, strength] = HUES[sum % HUES.length]!;
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-semibold",
        className,
      )}
      style={{
        background: `light-dark(hsl(${hue} ${strength}% 89%), hsl(${hue} 28% 27%))`,
        color: `light-dark(hsl(${hue} 60% 25%), hsl(${hue} 60% 85%))`,
      }}
    >
      {initials(name || address) || "?"}
    </span>
  );
}
