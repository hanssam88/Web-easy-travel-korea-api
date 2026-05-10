import { describe, it, expect } from "vitest";
import { slimTrip } from "@/lib/slim_trip";
import type { Trip } from "@/lib/schemas";

const trip3Days: Trip = {
  id: "trip-1",
  title: "3-day Korea",
  totalBudget: 300000,
  vibesSummary: "Mixed vibes.",
  days: [
    {
      dayIndex: 0,
      totalKm: 5,
      totalBudget: 100000,
      stops: [
        {
          stableId: "gyeongbokgung",
          name: "Gyeongbokgung",
          nameKo: "경복궁",
          lat: 37.579,
          lng: 126.977,
          kindEn: "palace",
          blurb: "A Joseon palace.",
          whyText: "Culture vibe.",
          photoUrl: "https://example.com/p.jpg",
          durationMin: 90,
        },
      ],
    },
    {
      dayIndex: 1,
      totalKm: 7,
      totalBudget: 100000,
      stops: [
        {
          stableId: "myeongdong",
          name: "Myeongdong",
          lat: 37.563,
          lng: 126.985,
          kindEn: "shopping",
          blurb: "Shopping street.",
          whyText: "Foodie vibe.",
        },
        {
          stableId: "namsan",
          name: "Namsan Tower",
          lat: 37.551,
          lng: 126.988,
          kindEn: "viewpoint",
          blurb: "City view.",
          whyText: "Iconic.",
        },
      ],
    },
    {
      dayIndex: 2,
      totalKm: 4,
      totalBudget: 100000,
      stops: [
        {
          stableId: "bukchon",
          name: "Bukchon Hanok",
          lat: 37.582,
          lng: 126.985,
          kindEn: "neighborhood",
          blurb: "Hanok area.",
          whyText: "Traditional.",
        },
      ],
    },
  ],
};

describe("slimTrip", () => {
  it("focused day stops keep exactly 5 fields (stableId/name/kindEn/lat/lng)", () => {
    const slim = slimTrip(trip3Days, 0);
    const focusedDay = slim.days[0];
    expect("stops" in focusedDay).toBe(true);
    if ("stops" in focusedDay) {
      const stop = focusedDay.stops[0];
      expect(Object.keys(stop).sort()).toEqual(
        ["kindEn", "lat", "lng", "name", "stableId"]
      );
      expect(stop.stableId).toBe("gyeongbokgung");
      expect(stop.name).toBe("Gyeongbokgung");
      expect(stop.kindEn).toBe("palace");
      expect(stop.lat).toBe(37.579);
      expect(stop.lng).toBe(126.977);
    }
  });

  it("non-focused days collapse to {dayIndex, stopCount} only", () => {
    const slim = slimTrip(trip3Days, 0);
    expect(slim.days[1]).toEqual({ dayIndex: 1, stopCount: 2 });
    expect(slim.days[2]).toEqual({ dayIndex: 2, stopCount: 1 });
  });

  it("supports first (0) and last (days.length-1) focused index symmetrically", () => {
    const slimFirst = slimTrip(trip3Days, 0);
    const slimLast = slimTrip(trip3Days, 2);

    expect("stops" in slimFirst.days[0]).toBe(true);
    expect("stops" in slimFirst.days[2]).toBe(false);

    expect("stops" in slimLast.days[2]).toBe(true);
    expect("stops" in slimLast.days[0]).toBe(false);
  });

  it("strips blurb/whyText/photoUrl/durationMin/nameKo from focused day stops (token cap invariant)", () => {
    const slim = slimTrip(trip3Days, 0);
    const focusedDay = slim.days[0];
    if ("stops" in focusedDay) {
      const stop = focusedDay.stops[0] as Record<string, unknown>;
      expect(stop.blurb).toBeUndefined();
      expect(stop.whyText).toBeUndefined();
      expect(stop.photoUrl).toBeUndefined();
      expect(stop.durationMin).toBeUndefined();
      expect(stop.nameKo).toBeUndefined();
    }
  });
});
