/** A unix-seconds instant as a date and time in the reader's locale and local time zone. */
export function formatLocalDateTime(unixSeconds: number, locale: string, timeZone?: string) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    ...(timeZone ? { timeZone } : {})
  }).format(new Date(unixSeconds * 1000));
}

/** How long ago in words, in the largest whole unit: 12 seconds ago, 3 minutes ago. */
export function formatAgo(milliseconds: number, locale: string) {
  const seconds = Math.round(milliseconds / 1000);
  const [unit, size] =
    seconds < 60
      ? (["second", 1] as const)
      : seconds < 3_600
        ? (["minute", 60] as const)
        : (["hour", 3_600] as const);
  return new Intl.RelativeTimeFormat(locale).format(-Math.round(seconds / size), unit);
}
