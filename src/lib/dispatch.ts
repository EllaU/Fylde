/**
 * PART 2 - implement this.
 *
 * Return the UK calendar date ("YYYY-MM-DD") on which an order that our
 * prescriber approved at `approvedAt` will be dispatched by the pharmacy.
 *
 * Rules:
 *  - The pharmacy dispatches Monday to Friday only.
 *  - Orders approved BEFORE 12:00 (midday) UK time on a dispatch day go out
 *    the same day. At 12:00 or later, they go out on the next dispatch day.
 *  - `closures` lists extra closed dates ("YYYY-MM-DD", UK dates), e.g. bank
 *    holidays and Christmas. A closed date is never a dispatch day.
 *  - "UK time" means Europe/London, so remember GMT in winter and BST
 *    (GMT+1) in summer. The server itself runs in UTC.
 *
 * You may not add new npm dependencies for this part.
 */
const CUTOFF_HOUR = 12;

// Built-in ICU time-zone data handles the GMT/BST switch for us.
const ukClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
});

/** The UK calendar date ("YYYY-MM-DD") and hour (0-23) of an instant. */
function ukDateAndHour(instant: Date): { date: string; hour: number } {
  const parts: Record<string, string> = {};
  for (const p of ukClock.formatToParts(instant)) parts[p.type] = p.value;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
  };
}

/**
 * Calendar arithmetic on a "YYYY-MM-DD" date. Done in UTC purely as a
 * calendar, so no clock change can skip or repeat a day.
 */
function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function isDispatchDay(date: string, closed: Set<string>): boolean {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return weekday >= 1 && weekday <= 5 && !closed.has(date);
}

export function nextDispatchDate(
  approvedAt: Date,
  closures: string[] = [],
): string {
  if (Number.isNaN(approvedAt.getTime())) {
    throw new RangeError("approvedAt is not a valid date");
  }
  const closed = new Set(closures);
  const { date, hour } = ukDateAndHour(approvedAt);

  if (hour < CUTOFF_HOUR && isDispatchDay(date, closed)) return date;

  // Closures are a finite list, so this always reaches a dispatch day.
  let candidate = addDays(date, 1);
  while (!isDispatchDay(candidate, closed)) candidate = addDays(candidate, 1);
  return candidate;
}
