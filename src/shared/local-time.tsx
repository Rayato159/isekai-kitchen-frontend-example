import type { Language } from "./language";
import { useHydrated } from "./use-hydrated";

export function LocalTime({ value, lang, detailed }: { value: string; lang: Language; detailed?: boolean }) {
  // The server's time zone can differ from the device's, including across midnight.
  const isBrowser = useHydrated();
  const formatted = isBrowser
    ? new Intl.DateTimeFormat(lang === "th" ? "th-TH" : "en-GB", {
        day: "numeric", month: "short", year: detailed ? "numeric" : undefined,
        second: detailed ? "2-digit" : undefined, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
      }).format(new Date(value))
    : "…";
  return <time dateTime={value}>{formatted}</time>;
}
