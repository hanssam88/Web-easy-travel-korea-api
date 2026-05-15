import { describe, expect, it } from "vitest";
import type { Stop, Trip } from "@/lib/schemas";
import {
  buildGoogleMapsPlaceUrl,
  buildGooglePlacesTextQuery,
  buildPlaceSummaryText,
  buildWebCourse,
  formatGooglePriceRange,
  normalizeGooglePlaceDetail,
  romanizeKoreanText,
  selectBestGooglePlaceCandidate,
} from "@/lib/web-course";

function stop(overrides: Partial<Stop> & Pick<Stop, "stableId" | "name" | "kindEn">): Stop {
  return {
    stableId: overrides.stableId,
    name: overrides.name,
    kindEn: overrides.kindEn,
    lat: overrides.lat ?? 37.5665,
    lng: overrides.lng ?? 126.978,
    blurb: overrides.blurb ?? "Short description.",
    whyText: overrides.whyText ?? "Recommended for this trip.",
    rating: overrides.rating,
    reviewCount: overrides.reviewCount,
    distanceMin: overrides.distanceMin,
  };
}

function trip(stops: Stop[]): Trip {
  return {
    id: "trip-1",
    title: "Seoul Day Route",
    totalBudget: 120000,
    vibesSummary: "Food, culture, and relaxed walking.",
    days: [
      {
        dayIndex: 0,
        stops,
        totalKm: 4.8,
        totalBudget: 120000,
      },
    ],
  };
}

describe("buildWebCourse", () => {
  it("returns one ordered place for each MVP route category", () => {
    const course = buildWebCourse(
      trip([
        stop({ stableId: "gyeongbokgung", name: "Gyeongbokgung", kindEn: "palace" }),
        stop({ stableId: "bibimbap", name: "Bibimbap House", kindEn: "restaurant" }),
        stop({ stableId: "museum", name: "Museum", kindEn: "museum" }),
        stop({ stableId: "cafe", name: "Cafe Onion", kindEn: "cafe" }),
      ]),
    );

    expect(course.map((p) => p.category)).toEqual([
      "attraction",
      "restaurant",
      "culture",
      "cafe",
    ]);
    expect(course.map((p) => p.name)).toEqual([
      "Gyeongbokgung",
      "Bibimbap House",
      "Museum",
      "Cafe Onion",
    ]);
  });

  it("uses rating, review count, and shorter distance to choose within a category", () => {
    const course = buildWebCourse(
      trip([
        stop({
          stableId: "far-cafe",
          name: "Far Cafe",
          kindEn: "cafe",
          rating: 4.9,
          reviewCount: 100,
          distanceMin: 50,
        }),
        stop({
          stableId: "balanced-cafe",
          name: "Balanced Cafe",
          kindEn: "coffee shop",
          rating: 4.8,
          reviewCount: 800,
          distanceMin: 8,
        }),
        stop({ stableId: "palace", name: "Palace", kindEn: "palace" }),
        stop({ stableId: "lunch", name: "Lunch", kindEn: "restaurant" }),
        stop({ stableId: "gallery", name: "Gallery", kindEn: "gallery" }),
      ]),
    );

    expect(course.find((p) => p.category === "cafe")?.name).toBe("Balanced Cafe");
  });

  it("falls back to original stop order when category keywords are missing", () => {
    const course = buildWebCourse(
      trip([
        stop({ stableId: "a", name: "Stop A", kindEn: "spot" }),
        stop({ stableId: "b", name: "Stop B", kindEn: "spot" }),
        stop({ stableId: "c", name: "Stop C", kindEn: "spot" }),
        stop({ stableId: "d", name: "Stop D", kindEn: "spot" }),
      ]),
    );

    expect(course).toHaveLength(4);
    expect(course.map((p) => p.name)).toEqual(["Stop A", "Stop B", "Stop C", "Stop D"]);
  });

  it("pads sparse trip output so the web MVP always has four mappable steps", () => {
    const course = buildWebCourse(
      trip([
        stop({
          stableId: "single-palace",
          name: "Single Palace",
          kindEn: "palace",
          lat: 37.579,
          lng: 126.977,
        }),
      ]),
    );

    expect(course).toHaveLength(4);
    expect(course.map((p) => p.category)).toEqual([
      "attraction",
      "restaurant",
      "culture",
      "cafe",
    ]);
    expect(course.every((p) => p.lat >= 33 && p.lat <= 39)).toBe(true);
    expect(course.every((p) => p.lng >= 124 && p.lng <= 132)).toBe(true);
  });
});

describe("buildGoogleMapsPlaceUrl", () => {
  it("builds a Google Maps search URL from place name and coordinates", () => {
    const url = buildGoogleMapsPlaceUrl({
      name: "Cafe Onion Anguk",
      lat: 37.577535,
      lng: 126.986246,
    });

    expect(url).toBe(
      "https://www.google.com/maps/search/?api=1&query=Cafe%20Onion%20Anguk%2037.577535%2C126.986246",
    );
  });

  it("encodes special characters in the place query", () => {
    const url = buildGoogleMapsPlaceUrl({
      name: "MMCA Seoul & Cafe",
      lat: 37.5788,
      lng: 126.9801,
    });

    expect(url).toBe(
      "https://www.google.com/maps/search/?api=1&query=MMCA%20Seoul%20%26%20Cafe%2037.5788%2C126.9801",
    );
  });
});

describe("buildGooglePlacesTextQuery", () => {
  it("combines place name and coordinates for disambiguation", () => {
    expect(
      buildGooglePlacesTextQuery({
        name: "Gyeongbokgung Palace",
        lat: 37.579617,
        lng: 126.977041,
      }),
    ).toBe("Gyeongbokgung Palace 37.579617,126.977041");
  });
});

describe("buildPlaceSummaryText", () => {
  it("keeps short place explanations unchanged", () => {
    expect(buildPlaceSummaryText("Good for a relaxed coffee stop.")).toBe(
      "Good for a relaxed coffee stop.",
    );
  });

  it("shortens long place explanations for compact marker info windows", () => {
    expect(buildPlaceSummaryText("A".repeat(150))).toBe(`${"A".repeat(117)}...`);
  });
});

describe("selectBestGooglePlaceCandidate", () => {
  it("prefers the closest Google Places result when names are similar", () => {
    const selected = selectBestGooglePlaceCandidate(
      { name: "Sosuhyun", lat: 37.50619, lng: 127.03716 },
      [
        {
          displayName: "Sosuhyun",
          lat: 37.5665,
          lng: 126.978,
        },
        {
          displayName: "Sosuhyun",
          lat: 37.5062,
          lng: 127.03718,
        },
      ],
    );

    expect(selected?.lat).toBe(37.5062);
  });

  it("uses name relevance before distance for unrelated candidates", () => {
    const selected = selectBestGooglePlaceCandidate(
      { name: "Cafe Onion Anguk", lat: 37.577535, lng: 126.986246 },
      [
        {
          displayName: "Random Store",
          lat: 37.577536,
          lng: 126.986247,
        },
        {
          displayName: "Cafe Onion Anguk",
          lat: 37.578,
          lng: 126.986,
        },
      ],
    );

    expect(selected?.displayName).toBe("Cafe Onion Anguk");
  });
});

describe("formatGooglePriceRange", () => {
  it("formats KRW price ranges like Google Maps display text", () => {
    expect(
      formatGooglePriceRange({
        startPrice: { currencyCode: "KRW", units: 10000 },
        endPrice: { currencyCode: "KRW", units: 20000 },
      }),
    ).toBe("₩10,000~20,000");
  });

  it("handles open-ended price ranges", () => {
    expect(
      formatGooglePriceRange({
        startPrice: { currencyCode: "USD", units: 25 },
      }),
    ).toBe("$25+");
  });
});

describe("romanizeKoreanText", () => {
  it("builds a Google Places fallback query for Korean place names", () => {
    expect(romanizeKoreanText("소소현")).toBe("sosohyeon");
  });

  it("keeps non-Korean words alongside romanized Korean text", () => {
    expect(romanizeKoreanText("소소현 강남")).toBe("sosohyeon gangnam");
  });
});

describe("normalizeGooglePlaceDetail", () => {
  it("keeps optional overview, review, photo, and food visit fields when present", () => {
    const detail = normalizeGooglePlaceDetail({
      displayName: "Cafe Onion Anguk",
      primaryType: "cafe",
      primaryTypeDisplayName: "Cafe",
      types: ["cafe", "food", "point_of_interest"],
      formattedAddress: "5 Gyedong-gil, Jongno-gu, Seoul",
      nationalPhoneNumber: "02-123-4567",
      googleMapsURI: "https://maps.google.com/?cid=123",
      websiteURI: "https://example.com",
      editorialSummary: "Hanok-style cafe.",
      rating: 4.3,
      userRatingCount: 1024,
      priceLevel: "MODERATE",
      priceRange: {
        startPrice: { currencyCode: "KRW", units: 10000 },
        endPrice: { currencyCode: "KRW", units: 20000 },
      },
      regularOpeningHours: {
        weekdayDescriptions: ["Monday: 9:00 AM - 9:00 PM"],
      },
      plusCode: {
        compoundCode: "G368+47 Seoul",
        globalCode: "8Q98G368+47",
      },
      businessStatus: "OPERATIONAL",
      isReservable: true,
      paymentOptions: {
        acceptsCreditCards: true,
        acceptsNFC: true,
      },
      parkingOptions: {
        hasPaidParkingLot: true,
      },
      accessibilityOptions: {
        hasWheelchairAccessibleEntrance: true,
      },
      photos: [
        {
          uri: "https://lh3.googleusercontent.com/photo",
          width: 800,
          height: 600,
          attributions: [{ provider: "Google user", providerURI: "https://maps.google.com" }],
        },
      ],
      reviews: [
        {
          author: "A Google user",
          rating: 5,
          text: "Great coffee.",
          relativePublishTimeDescription: "2 weeks ago",
        },
      ],
      foodAndVisitInfo: ["Dine-in", "Serves coffee"],
    });

    expect(detail).toEqual({
      displayName: "Cafe Onion Anguk",
      primaryType: "cafe",
      primaryTypeDisplayName: "Cafe",
      types: ["cafe", "food", "point_of_interest"],
      formattedAddress: "5 Gyedong-gil, Jongno-gu, Seoul",
      nationalPhoneNumber: "02-123-4567",
      googleMapsURI: "https://maps.google.com/?cid=123",
      websiteURI: "https://example.com",
      editorialSummary: "Hanok-style cafe.",
      rating: 4.3,
      userRatingCount: 1024,
      priceLevel: "MODERATE",
      priceRangeText: "₩10,000~20,000",
      openingHours: ["Monday: 9:00 AM - 9:00 PM"],
      plusCode: "G368+47 Seoul",
      businessStatus: "OPERATIONAL",
      isReservable: true,
      photos: [
        {
          uri: "https://lh3.googleusercontent.com/photo",
          width: 800,
          height: 600,
          attributions: [{ provider: "Google user", providerURI: "https://maps.google.com" }],
        },
      ],
      reviews: [
        {
          author: "A Google user",
          rating: 5,
          text: "Great coffee.",
          relativeTime: "2 weeks ago",
        },
      ],
      foodAndVisitInfo: ["Dine-in", "Serves coffee"],
      paymentInfo: ["Credit cards", "NFC payments"],
      parkingInfo: ["Paid parking lot"],
      accessibilityInfo: ["Wheelchair accessible entrance"],
    });
  });

  it("falls back to empty arrays when Google detail fields are missing", () => {
    expect(normalizeGooglePlaceDetail({ displayName: "Unknown Place" })).toEqual({
      displayName: "Unknown Place",
      photos: [],
      reviews: [],
      foodAndVisitInfo: [],
      paymentInfo: [],
      parkingInfo: [],
      accessibilityInfo: [],
      openingHours: [],
    });
  });
});
