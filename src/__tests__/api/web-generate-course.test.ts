import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { askClaudeMock } = vi.hoisted(() => ({ askClaudeMock: vi.fn() }));

vi.mock("@/lib/ai/claude", async () => {
  const actual = await vi.importActual<typeof import("@/lib/ai/claude")>(
    "@/lib/ai/claude",
  );
  return { ...actual, askClaude: askClaudeMock };
});

const { lookupPlaceReviewMock } = vi.hoisted(() => ({
  lookupPlaceReviewMock: vi.fn(),
}));

vi.mock("@/lib/external/naver-search", () => ({
  lookupPlaceReview: lookupPlaceReviewMock,
}));

const { redisGetMock, redisSetMock } = vi.hoisted(() => ({
  redisGetMock: vi.fn(),
  redisSetMock: vi.fn(),
}));

vi.mock("@/lib/redis", () => ({
  redis: {
    get: redisGetMock,
    set: redisSetMock,
    incr: vi.fn().mockResolvedValue(1),
    expire: vi.fn(),
  },
  rl: {},
}));

import { POST } from "@/app/api/web-generate-course/route";

const validQuiz = {
  days: 1,
  vibes: ["foodie", "culture"],
  budget: "mid",
  pace: "balanced",
  dietary: [],
};

const validTrip = {
  id: "trip-1",
  title: "Seoul Day Route",
  totalBudget: 120000,
  vibesSummary: "A compact food and culture day.",
  days: [
    {
      dayIndex: 0,
      totalKm: 5,
      totalBudget: 120000,
      stops: [
        {
          stableId: "palace",
          name: "Gyeongbokgung",
          lat: 37.579,
          lng: 126.977,
          kindEn: "palace",
          blurb: "Joseon palace.",
          whyText: "A classic first stop.",
        },
        {
          stableId: "lunch",
          name: "Bibimbap House",
          lat: 37.573,
          lng: 126.98,
          kindEn: "restaurant",
          blurb: "Korean lunch.",
          whyText: "Good for foodie travelers.",
        },
        {
          stableId: "museum",
          name: "National Museum",
          lat: 37.523,
          lng: 126.98,
          kindEn: "museum",
          blurb: "Culture stop.",
          whyText: "Adds historical context.",
        },
        {
          stableId: "coffee",
          name: "Cafe Onion",
          lat: 37.573,
          lng: 126.986,
          kindEn: "cafe",
          blurb: "Coffee break.",
          whyText: "Easy final stop.",
        },
      ],
    },
  ],
};

function req(body: unknown) {
  return new NextRequest("http://localhost/api/web-generate-course", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  askClaudeMock.mockReset();
  lookupPlaceReviewMock.mockReset();
  redisGetMock.mockResolvedValue(null);
  redisSetMock.mockResolvedValue("OK");
  lookupPlaceReviewMock.mockResolvedValue({ ok: false, reason: "no_result" });
});

describe("POST /api/web-generate-course", () => {
  it("returns normalized web course for valid quiz answers", async () => {
    askClaudeMock.mockResolvedValue(validTrip);

    const res = await POST(req(validQuiz));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.trip.title).toBe("Seoul Day Route");
    expect(body.course.map((p: { category: string }) => p.category)).toEqual([
      "attraction",
      "restaurant",
      "culture",
      "cafe",
    ]);
  });

  it("continues generating a web course when cache read fails", async () => {
    redisGetMock.mockRejectedValue(new Error("redis unavailable"));
    askClaudeMock.mockResolvedValue(validTrip);

    const res = await POST(req(validQuiz));
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.course).toHaveLength(4);
  });

  it("returns 400 for invalid quiz answers", async () => {
    const res = await POST(req({ ...validQuiz, vibes: [] }));
    const body = await res.json();

    expect(res.status).toBe(400);
    expect(body.error).toBe("INVALID_QUIZ");
  });
});
