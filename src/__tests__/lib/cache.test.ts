import { describe, it, expect, vi, afterEach } from "vitest";
import { canonicalizeQuiz, tripCacheKey } from "@/lib/cache";
import type { Quiz } from "@/lib/schemas";

describe("canonicalizeQuiz", () => {
  it("sorts vibes + dietary alphabetically", () => {
    const a = canonicalizeQuiz({
      days: 2,
      vibes: ["nature", "foodie"],
      budget: "mid",
      pace: "balanced",
      dietary: ["vegan", "halal"],
    });
    const b = canonicalizeQuiz({
      days: 2,
      vibes: ["foodie", "nature"],
      budget: "mid",
      pace: "balanced",
      dietary: ["halal", "vegan"],
    });
    expect(a).toBe(b);
  });

  it("excludes generationToken (race-guard, not cache-key relevant)", () => {
    const a = canonicalizeQuiz({
      days: 2,
      vibes: ["foodie"],
      budget: "mid",
      pace: "balanced",
      dietary: [],
      generationToken: 1,
    });
    const b = canonicalizeQuiz({
      days: 2,
      vibes: ["foodie"],
      budget: "mid",
      pace: "balanced",
      dietary: [],
      generationToken: 999,
    });
    expect(a).toBe(b);
  });
});

describe("tripCacheKey", () => {
  afterEach(() => vi.useRealTimers());

  it("emits cache:trip:v1:KST_DATE:hash format", () => {
    const k = tripCacheKey({
      days: 1,
      vibes: ["foodie"],
      budget: "mid",
      pace: "balanced",
      dietary: [],
    });
    expect(k).toMatch(/^cache:trip:v1:\d{4}-\d{2}-\d{2}:[a-f0-9]{40}$/);
  });

  it("rotates across KST midnight (day-seed)", () => {
    const quiz: Quiz = {
      days: 1,
      vibes: ["foodie"],
      budget: "mid",
      pace: "balanced",
      dietary: [],
    };
    vi.useFakeTimers();
    // 2026-05-11 14:00 UTC = 2026-05-11 23:00 KST
    vi.setSystemTime(new Date("2026-05-11T14:00:00Z"));
    const a = tripCacheKey(quiz);

    // 2026-05-11 16:00 UTC = 2026-05-12 01:00 KST (crossed KST midnight)
    vi.setSystemTime(new Date("2026-05-11T16:00:00Z"));
    const b = tripCacheKey(quiz);
    expect(a).not.toBe(b);
  });

  it("S2-T4 trip cache key has v1 prompt version prefix", () => {
    const k = tripCacheKey({
      days: 1,
      vibes: ["foodie"],
      budget: "mid",
      pace: "balanced",
      dietary: [],
    });
    expect(k).toMatch(/^cache:trip:v1:/);
  });
});

describe("day-seed rotation boundary precision", () => {
  afterEach(() => vi.useRealTimers());

  const quiz: Quiz = {
    days: 1,
    vibes: ["foodie"],
    budget: "mid",
    pace: "balanced",
    dietary: [],
  };

  it("S2-T5a 14:59:59 UTC vs 15:00:00 UTC = different KST date", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-11T14:59:59Z"));
    const a = tripCacheKey(quiz);
    vi.setSystemTime(new Date("2026-05-11T15:00:00Z"));
    const b = tripCacheKey(quiz);
    expect(a).not.toBe(b);
  });

  it("S2-T5b same KST day, different UTC times → same key", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-11T16:00:00Z")); // KST 01:00
    const a = tripCacheKey(quiz);
    vi.setSystemTime(new Date("2026-05-12T14:59:59Z")); // KST 23:59:59 same day
    const b = tripCacheKey(quiz);
    expect(a).toBe(b);
  });
});
