// Opening hours (issue #175). Safe for client components. Stored as JSON by weekday: {"mon":{"open":"08:00","close":"18:00"},
// "sun":null}. A day that's missing hasn't been set. Accra is on GMT all year, so "now" is UTC.

export const DAYS = [
  { key: "mon", short: "Mon", long: "Monday" },
  { key: "tue", short: "Tue", long: "Tuesday" },
  { key: "wed", short: "Wed", long: "Wednesday" },
  { key: "thu", short: "Thu", long: "Thursday" },
  { key: "fri", short: "Fri", long: "Friday" },
  { key: "sat", short: "Sat", long: "Saturday" },
  { key: "sun", short: "Sun", long: "Sunday" },
] as const;

export type DayKey = (typeof DAYS)[number]["key"];
export type DayHours = { open: string; close: string } | null;
export type Hours = Partial<Record<DayKey, DayHours>>;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Every half hour, for the time pickers. */
export const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

export function parseHours(json: string | null | undefined): Hours {
  try {
    const v = JSON.parse(json || "{}");
    const out: Hours = {};
    for (const d of DAYS) {
      const x = v?.[d.key];
      if (x === null) out[d.key] = null;
      else if (x && TIME.test(x.open) && TIME.test(x.close)) out[d.key] = { open: x.open, close: x.close };
    }
    return out;
  } catch {
    return {};
  }
}

export const hasHours = (h: Hours) => DAYS.some((d) => d.key in h);

const label = (x: DayHours | undefined) => (x === null ? "Closed" : x ? `${x.open} to ${x.close}` : "");

/** Consecutive days with the same hours folded together: [["Mon to Fri", "08:00 to 18:00"], ["Sun", "Closed"]]. */
export function summariseHours(h: Hours): [string, string][] {
  const rows: [string, string][] = [];
  let start = 0;
  for (let i = 1; i <= DAYS.length; i++) {
    const prev = DAYS.at(i - 1)!;
    const cur = DAYS.at(i);
    if (cur && label(h[cur.key]) === label(h[prev.key])) continue;
    const first = DAYS.at(start)!;
    const text = label(h[prev.key]);
    if (text) rows.push([start === i - 1 ? first.long : `${first.short} to ${prev.short}`, text]);
    start = i;
  }
  return rows;
}

/** "Open now · closes at 18:00", "Closed now · opens Mon at 08:00", or null when hours aren't set. */
export function openNow(h: Hours, now = new Date()): { open: boolean; text: string } | null {
  if (!hasHours(h)) return null;
  const today = (now.getUTCDay() + 6) % 7; // Monday = 0
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const t = h[DAYS.at(today)!.key];
  if (t && mins >= toMin(t.open) && mins < toMin(t.close)) return { open: true, text: `Open now · closes at ${t.close}` };
  for (let i = 0; i < 7; i++) {
    const d = DAYS.at((today + i) % 7)!;
    const x = h[d.key];
    if (!x) continue;
    if (i === 0 && mins >= toMin(x.open)) continue;
    return { open: false, text: `Closed now · opens ${i === 0 ? "today" : i === 1 ? "tomorrow" : d.short} at ${x.open}` };
  }
  return { open: false, text: "Closed now" };
}

/** Payment methods a business can accept. */
export const PAYMENT_METHODS = [
  { value: "momo", label: "Mobile money" },
  { value: "card", label: "Card" },
  { value: "bank", label: "Bank transfer" },
  { value: "cash", label: "Cash" },
] as const;

export const paymentLabels = (csv: string) =>
  csv
    .split(",")
    .map((x) => PAYMENT_METHODS.find((p) => p.value === x.trim())?.label)
    .filter((x): x is (typeof PAYMENT_METHODS)[number]["label"] => Boolean(x));
