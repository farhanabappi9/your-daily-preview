const DHAKA_TZ = "Asia/Dhaka";

const dhakaDateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: DHAKA_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dhakaDateTimeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: DHAKA_TZ,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

/** Returns YYYY-MM-DD in Bangladesh timezone (Asia/Dhaka, UTC+6). */
export function dhakaDateKey(value: string | number | Date = new Date()): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return dhakaDateFmt.format(d);
}

/** Formats a timestamp for display in Bangladesh timezone. */
export function formatDhakaDateTime(value: string | number | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return dhakaDateTimeFmt.format(d);
}

/** Returns YYYY-MM-DD shifted by `offsetDays` in Bangladesh timezone. */
export function dhakaDateKeyOffset(offsetDays: number): string {
  return dhakaDateKey(Date.now() + offsetDays * 86_400_000);
}

/** Start timestamp (ms) of a YYYY-MM-DD day in Asia/Dhaka (+06:00). */
export function dhakaDayStartMs(dateKey: string): number {
  return new Date(`${dateKey}T00:00:00+06:00`).getTime();
}

/** End timestamp (ms) of a YYYY-MM-DD day in Asia/Dhaka (+06:00). */
export function dhakaDayEndMs(dateKey: string): number {
  return new Date(`${dateKey}T23:59:59.999+06:00`).getTime();
}
