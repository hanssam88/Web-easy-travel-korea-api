import { describe, it, expect } from "vitest";
import { mergeReviewsIntoTrip } from "@/lib/hydration";
import type { Trip } from "@/lib/schemas";
import type { PlaceLookupResult } from "@/lib/external/naver-search";

const baseTrip: Trip = {
  id: "t",
  title: "T",
  totalBudget: 0,
  vibesSummary: "v",
  days: [
    {
      dayIndex: 0,
      stops: [
        {
          stableId: "s1",
          name: "A",
          lat: 37.5,
          lng: 127.0,
          kindEn: "cafe",
          blurb: "b",
          whyText: "w",
        },
        {
          stableId: "s2",
          name: "B",
          lat: 37.5,
          lng: 127.0,
          kindEn: "cafe",
          blurb: "b",
          whyText: "w",
        },
      ],
      totalKm: 0,
      totalBudget: 0,
    },
  ],
};

describe("mergeReviewsIntoTrip", () => {
  it("mutates only successful stops (success/total counted)", () => {
    const trip = JSON.parse(JSON.stringify(baseTrip)) as Trip;
    const results: PromiseSettledResult<PlaceLookupResult>[] = [
      {
        status: "fulfilled",
        value: {
          ok: true,
          data: {
            rating: 4.5,
            reviewCount: 100,
            attributionHtml: "<small>Powered by Naver</small>",
            sourceUrl: "https://x",
          },
        },
      },
      { status: "rejected", reason: new Error("boom") },
    ];
    const r = mergeReviewsIntoTrip(trip, results);
    expect(r).toEqual({ successCount: 1, totalCount: 2 });
    expect(trip.days[0]!.stops[0]!.rating).toBe(4.5);
    expect(trip.days[0]!.stops[0]!.reviewSourceUrl).toBe("https://x");
    expect(trip.days[0]!.stops[1]!.rating).toBeUndefined();
    expect(trip.days[0]!.stops[1]!.reviewSourceUrl).toBeUndefined();
  });

  it("preserves index alignment across multi-day stops", () => {
    const trip = JSON.parse(JSON.stringify(baseTrip)) as Trip;
    trip.days.push({
      dayIndex: 1,
      stops: [
        {
          stableId: "s3",
          name: "C",
          lat: 37.5,
          lng: 127.0,
          kindEn: "cafe",
          blurb: "b",
          whyText: "w",
        },
      ],
      totalKm: 0,
      totalBudget: 0,
    });
    const results: PromiseSettledResult<PlaceLookupResult>[] = [
      { status: "fulfilled", value: { ok: false, reason: "no_result" } },
      { status: "fulfilled", value: { ok: false, reason: "no_result" } },
      {
        status: "fulfilled",
        value: {
          ok: true,
          data: {
            rating: 5,
            reviewCount: 1,
            attributionHtml: "x",
            sourceUrl: "y",
          },
        },
      },
    ];
    const r = mergeReviewsIntoTrip(trip, results);
    expect(r).toEqual({ successCount: 1, totalCount: 3 });
    expect(trip.days[1]!.stops[0]!.rating).toBe(5);
    expect(trip.days[0]!.stops[0]!.rating).toBeUndefined();
  });
});
