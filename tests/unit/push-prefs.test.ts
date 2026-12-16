import { describe, expect, it } from "vitest";
import { mergePrefs, readPrefs, sendAfter } from "@/lib/push-prefs";

const at = (iso: string) => new Date(iso);

describe("notification choices (issue #227)", () => {
  it("fills in defaults for anything missing or malformed", () => {
    const p = readPrefs({ kinds: { news: true, leads: "no", unknown: true }, quiet: { from: "7pm" } });
    expect(p.kinds.news).toBe(true);
    expect(p.kinds.leads).toBe(true);
    expect(p.kinds).not.toHaveProperty("unknown");
    expect(p.quiet).toEqual({ on: true, from: "22:00", until: "07:00" });
    expect(readPrefs(null).kinds.news).toBe(false);
  });

  it("merges a change and refuses unknown kinds or bad times", () => {
    const base = readPrefs(null);
    expect(mergePrefs(base, { kinds: { replies: false } })?.kinds.replies).toBe(false);
    expect(mergePrefs(base, { quiet: { until: "06:30" } })?.quiet).toEqual({ on: true, from: "22:00", until: "06:30" });
    expect(mergePrefs(base, { kinds: { everything: false } })).toBeNull();
    expect(mergePrefs(base, { quiet: { from: "24:00" } })).toBeNull();
    expect(mergePrefs(base, "off")).toBeNull();
  });
});

describe("quiet hours", () => {
  const prefs = readPrefs(null); // 22:00 to 07:00, Ghana time (UTC)

  it("sends at once outside quiet hours", () => {
    const now = at("2026-12-16T12:00:00Z");
    expect(sendAfter(prefs, now)).toBe(now);
  });

  it("waits until the morning across midnight", () => {
    expect(sendAfter(prefs, at("2026-12-16T23:15:00Z")).toISOString()).toBe("2026-12-17T07:00:00.000Z");
    expect(sendAfter(prefs, at("2026-12-17T03:00:00Z")).toISOString()).toBe("2026-12-17T07:00:00.000Z");
    expect(sendAfter(prefs, at("2026-12-17T07:00:00Z")).toISOString()).toBe("2026-12-17T07:00:00.000Z");
  });

  it("handles quiet hours within one day, and switched off", () => {
    const nap = readPrefs({ quiet: { from: "13:00", until: "15:00" } });
    expect(sendAfter(nap, at("2026-12-16T14:00:00Z")).toISOString()).toBe("2026-12-16T15:00:00.000Z");
    expect(sendAfter(nap, at("2026-12-16T16:00:00Z")).toISOString()).toBe("2026-12-16T16:00:00.000Z");
    const off = readPrefs({ quiet: { on: false } });
    expect(sendAfter(off, at("2026-12-16T23:00:00Z")).toISOString()).toBe("2026-12-16T23:00:00.000Z");
  });
});
