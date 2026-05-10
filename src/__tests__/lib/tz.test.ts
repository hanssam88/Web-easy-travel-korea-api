import { describe, it, expect, vi, afterEach } from "vitest";
import { getKstDate } from "@/lib/tz";

afterEach(() => vi.useRealTimers());

describe("getKstDate", () => {
  it("returns YYYY-MM-DD in KST", () => {
    vi.useFakeTimers();
    // 2026-05-10 18:00 UTC = 2026-05-11 03:00 KST
    vi.setSystemTime(new Date("2026-05-10T18:00:00Z"));
    expect(getKstDate()).toBe("2026-05-11");
  });

  it("handles UTC date 14:00 → KST 23:00 same day", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-11T14:00:00Z"));
    expect(getKstDate()).toBe("2026-05-11");
  });

  it("handles KST midnight rollover", () => {
    vi.useFakeTimers();
    // 2026-05-11 15:00 UTC = 2026-05-12 00:00 KST
    vi.setSystemTime(new Date("2026-05-11T15:00:00Z"));
    expect(getKstDate()).toBe("2026-05-12");
  });
});
