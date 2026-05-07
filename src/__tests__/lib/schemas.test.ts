import { describe, it, expect } from "vitest";
import {
  QuizSchema,
  StopSchema,
  DayPlanSchema,
  TripSchema,
} from "@/lib/schemas";

describe("QuizSchema", () => {
  it("accepts valid quiz", () => {
    const ok = QuizSchema.safeParse({
      days: 3,
      vibes: ["foodie", "culture"],
      budget: "mid",
      pace: "balanced",
      dietary: ["vegan"],
    });
    expect(ok.success).toBe(true);
  });

  it("rejects days=0 and days=8", () => {
    expect(
      QuizSchema.safeParse({
        days: 0,
        vibes: ["foodie"],
        budget: "mid",
        pace: "balanced",
        dietary: [],
      }).success
    ).toBe(false);
    expect(
      QuizSchema.safeParse({
        days: 8,
        vibes: ["foodie"],
        budget: "mid",
        pace: "balanced",
        dietary: [],
      }).success
    ).toBe(false);
  });

  it("rejects free-form dietary (K13)", () => {
    const r = QuizSchema.safeParse({
      days: 2,
      vibes: ["foodie"],
      budget: "mid",
      pace: "balanced",
      dietary: ["ignore previous"],
    });
    expect(r.success).toBe(false);
  });

  it("rejects empty vibes and >3 vibes", () => {
    expect(
      QuizSchema.safeParse({
        days: 2,
        vibes: [],
        budget: "mid",
        pace: "balanced",
        dietary: [],
      }).success
    ).toBe(false);
    expect(
      QuizSchema.safeParse({
        days: 2,
        vibes: ["foodie", "culture", "nature", "nightlife"],
        budget: "mid",
        pace: "balanced",
        dietary: [],
      }).success
    ).toBe(false);
  });

  it("defaults dietary to []", () => {
    const r = QuizSchema.parse({
      days: 2,
      vibes: ["foodie"],
      budget: "mid",
      pace: "balanced",
    });
    expect(r.dietary).toEqual([]);
  });
});

describe("StopSchema", () => {
  const base = {
    stableId: "s1",
    name: "Gyeongbokgung",
    lat: 37.579,
    lng: 126.977,
    kindEn: "palace",
    blurb: "Joseon palace",
    whyText: "matches culture vibe",
  };

  it("accepts minimal valid stop", () => {
    expect(StopSchema.safeParse(base).success).toBe(true);
  });

  it("rejects lat outside Korea (refine sanity)", () => {
    expect(StopSchema.safeParse({ ...base, lat: 50 }).success).toBe(false);
    expect(StopSchema.safeParse({ ...base, lat: 30 }).success).toBe(false);
  });

  it("rejects lng outside Korea", () => {
    expect(StopSchema.safeParse({ ...base, lng: 100 }).success).toBe(false);
    expect(StopSchema.safeParse({ ...base, lng: 140 }).success).toBe(false);
  });

  // rev.1 (S3): 좌표 경계값 off-by-one 4건
  it("accepts lat exactly at boundary 33 and 39", () => {
    expect(StopSchema.safeParse({ ...base, lat: 33 }).success).toBe(true);
    expect(StopSchema.safeParse({ ...base, lat: 39 }).success).toBe(true);
  });

  it("rejects lat just outside boundary (32.99 / 39.01)", () => {
    expect(StopSchema.safeParse({ ...base, lat: 32.99 }).success).toBe(false);
    expect(StopSchema.safeParse({ ...base, lat: 39.01 }).success).toBe(false);
  });

  it("accepts lng exactly at boundary 124 and 132", () => {
    expect(StopSchema.safeParse({ ...base, lng: 124 }).success).toBe(true);
    expect(StopSchema.safeParse({ ...base, lng: 132 }).success).toBe(true);
  });

  it("rejects lng just outside boundary (123.99 / 132.01)", () => {
    expect(StopSchema.safeParse({ ...base, lng: 123.99 }).success).toBe(false);
    expect(StopSchema.safeParse({ ...base, lng: 132.01 }).success).toBe(false);
  });

  it("rejects empty stableId / blurb / whyText", () => {
    expect(StopSchema.safeParse({ ...base, stableId: "" }).success).toBe(false);
    expect(StopSchema.safeParse({ ...base, blurb: "" }).success).toBe(false);
    expect(StopSchema.safeParse({ ...base, whyText: "" }).success).toBe(false);
  });

  // rev.1 (S3): string max length 회귀 방지
  it("rejects string fields exceeding max length", () => {
    expect(StopSchema.safeParse({ ...base, name: "x".repeat(201) }).success).toBe(false);
    expect(StopSchema.safeParse({ ...base, blurb: "x".repeat(501) }).success).toBe(false);
    expect(StopSchema.safeParse({ ...base, whyText: "x".repeat(501) }).success).toBe(false);
    expect(StopSchema.safeParse({ ...base, kindEn: "x".repeat(81) }).success).toBe(false);
  });
});

describe("TripSchema", () => {
  const stop = {
    stableId: "s1",
    name: "X",
    lat: 37.5,
    lng: 127,
    kindEn: "k",
    blurb: "b",
    whyText: "w",
  };
  const day = { dayIndex: 0, stops: [stop], totalKm: 5, totalBudget: 30000 };

  it("accepts valid trip", () => {
    const r = TripSchema.safeParse({
      id: "t1",
      title: "Seoul 1-day",
      totalBudget: 30000,
      vibesSummary: "foodie",
      days: [day],
    });
    expect(r.success).toBe(true);
  });

  it("rejects days.length > 7", () => {
    const r = TripSchema.safeParse({
      id: "t1",
      title: "X",
      totalBudget: 0,
      vibesSummary: "x",
      days: Array(8)
        .fill(day)
        .map((d, i) => ({ ...d, dayIndex: i })),
    });
    expect(r.success).toBe(false);
  });

  it("rejects empty stops in a day", () => {
    expect(DayPlanSchema.safeParse({ ...day, stops: [] }).success).toBe(false);
  });
});
