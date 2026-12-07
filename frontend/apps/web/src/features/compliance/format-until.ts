/** When a self-exclusion ends, in the player's own time zone. */
export function formatUntil(until: number, locale: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" }).format(until);
}
