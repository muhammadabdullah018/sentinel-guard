/** Joins class names and drops the empty ones (the shadcn `cn` helper, without its dependencies). */
export function cn(...names: (string | false | null | undefined)[]) {
  return names.filter(Boolean).join(" ");
}
