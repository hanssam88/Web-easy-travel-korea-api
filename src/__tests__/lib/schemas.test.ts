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

  // C5: 클라이언트 K7 race-guard 카운터 (P1.5). BFF는 echo only.
  it("accepts generationToken optional (with + without)", () => {
    const without = QuizSchema.safeParse({
      days: 2,
      vibes: ["foodie"],
      budget: "mid",
      pace: "balanced",
      dietary: [],
    });
    expect(without.success).toBe(true);

    const withToken = QuizSchema.safeParse({
      days: 2,
      vibes: ["foodie"],
      budget: "mid",
      pace: "balanced",
      dietary: [],
      generationToken: 0,
    });
    expect(withToken.success).toBe(true);

    const withTokenPositive = QuizSchema.safeParse({
      days: 2,
      vibes: ["foodie"],
      budget: "mid",
      pace: "balanced",
      dietary: [],
      generationToken: 7,
    });
    expect(withTokenPositive.success).toBe(true);
  });

  it("rejects negative generationToken", () => {
    const r = QuizSchema.safeParse({
      days: 2,
      vibes: ["foodie"],
      budget: "mid",
      pace: "balanced",
      dietary: [],
      generationToken: -1,
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.flatten().fieldErrors.generationToken).toBeDefined();
    }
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

  // C7: stableId regex 미러링 (RefineRequestSchema.focusedStableId와 동일한 슬러그 가드)
  // — Security advisory M1 prompt-injection 방어 비대칭 해소
  it("accepts slug stableId (gyeongbokgung-palace)", () => {
    expect(
      StopSchema.safeParse({ ...base, stableId: "gyeongbokgung-palace" }).success
    ).toBe(true);
  });

  it("accepts alphanumeric + underscore + hyphen (spot_42-A)", () => {
    expect(StopSchema.safeParse({ ...base, stableId: "spot_42-A" }).success).toBe(true);
  });

  it("rejects Hangul stableId (경복궁)", () => {
    expect(StopSchema.safeParse({ ...base, stableId: "경복궁" }).success).toBe(false);
  });

  it("rejects whitespace stableId (gyeong bok)", () => {
    expect(StopSchema.safeParse({ ...base, stableId: "gyeong bok" }).success).toBe(false);
  });

  it("rejects special chars stableId (spot.1)", () => {
    expect(StopSchema.safeParse({ ...base, stableId: "spot.1" }).success).toBe(false);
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

import {
  RefineRequestSchema,
  RefineResponseSchema,
  ReviewSnippetSchema,
} from "@/lib/schemas";

const validTripFixture = {
  id: "trip-1",
  title: "Test trip",
  totalBudget: 100000,
  vibesSummary: "Test vibe.",
  days: [
    {
      dayIndex: 0,
      totalKm: 5,
      totalBudget: 100000,
      stops: [
        {
          stableId: "stop-a",
          name: "Stop A",
          lat: 37.5,
          lng: 127.0,
          kindEn: "test-kind",
          blurb: "blurb",
          whyText: "why",
        },
      ],
    },
  ],
};

const validRefineRequest = {
  currentTrip: validTripFixture,
  userMessage: "Suggest a quieter alternative.",
  dayIndex: 0,
  refineToken: 1,
};

describe("RefineRequestSchema", () => {
  it("happy path — accepts valid request without focusedStableId", () => {
    const result = RefineRequestSchema.safeParse(validRefineRequest);
    expect(result.success).toBe(true);
  });

  it("happy path — accepts focusedStableId", () => {
    const result = RefineRequestSchema.safeParse({
      ...validRefineRequest,
      focusedStableId: "stop-a",
    });
    expect(result.success).toBe(true);
  });

  it("focusedStableId rejects non-slug chars (prompt injection defense)", () => {
    // Security advisory M1: prompts.ts 89줄 `stableId="${focusedStableId}"` 인터폴레이션
    // — slug regex 외 문자(공백/특수문자/quote/bracket)는 prompt 위변조 surface.
    const invalidIds = [
      "stop a",          // 공백
      "stop.a",          // 점
      "stop;a",          // 세미콜론
      'stop"a',          // double quote (prompt 인터폴레이션 escape)
      "stop'a",          // single quote
      "<script>",        // HTML/script
      "../etc",          // 경로 traversal 패턴
      "stop\nignore",    // 개행
    ];
    for (const id of invalidIds) {
      const result = RefineRequestSchema.safeParse({
        ...validRefineRequest,
        focusedStableId: id,
      });
      expect(result.success, `expected reject for "${id}"`).toBe(false);
      if (!result.success) {
        expect(result.error.flatten().fieldErrors.focusedStableId).toBeDefined();
      }
    }

    // valid slug 형식은 통과 — 회귀 차단
    const validIds = ["gyeongbokgung-palace", "stop_a", "STOP123", "a"];
    for (const id of validIds) {
      const result = RefineRequestSchema.safeParse({
        ...validRefineRequest,
        focusedStableId: id,
      });
      expect(result.success, `expected accept for "${id}"`).toBe(true);
    }
  });

  it("userMessage 500 chars passes, 501 chars fails with userMessage path", () => {
    const ok = RefineRequestSchema.safeParse({
      ...validRefineRequest,
      userMessage: "a".repeat(500),
    });
    expect(ok.success).toBe(true);

    const fail = RefineRequestSchema.safeParse({
      ...validRefineRequest,
      userMessage: "a".repeat(501),
    });
    expect(fail.success).toBe(false);
    if (!fail.success) {
      const flatten = fail.error.flatten();
      expect(flatten.fieldErrors.userMessage).toBeDefined();
    }
  });

  it("refineToken negative / non-integer / missing all fail with refineToken path", () => {
    const negative = RefineRequestSchema.safeParse({ ...validRefineRequest, refineToken: -1 });
    expect(negative.success).toBe(false);
    if (!negative.success) {
      expect(negative.error.flatten().fieldErrors.refineToken).toBeDefined();
    }

    const decimal = RefineRequestSchema.safeParse({ ...validRefineRequest, refineToken: 1.5 });
    expect(decimal.success).toBe(false);

    const { refineToken: _omit, ...missing } = validRefineRequest;
    const missingResult = RefineRequestSchema.safeParse(missing);
    expect(missingResult.success).toBe(false);
  });

  it("dayIndex >= days.length fails with dayIndex path (refine)", () => {
    const result = RefineRequestSchema.safeParse({ ...validRefineRequest, dayIndex: 1 });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errs = result.error.errors;
      expect(errs.some((e) => e.path.includes("dayIndex"))).toBe(true);
    }
  });

  it("accepts refineToken=0 (K7 first refine after generate, P3.4 token++ counter base)", () => {
    // P3.4 refine_provider K7 race-guard token이 0부터 시작 가능 (++ 카운터).
    // 본 invariant이 깨지면 첫 refine 호출이 INVALID_REFINE_REQUEST로 거부됨 → P3.4 회귀.
    const result = RefineRequestSchema.safeParse({ ...validRefineRequest, refineToken: 0 });
    expect(result.success).toBe(true);
  });

  // C5: 클라이언트 K7 race-guard 카운터 (P1.5). BFF는 echo only.
  it("accepts generationToken optional (with + without)", () => {
    const without = RefineRequestSchema.safeParse(validRefineRequest);
    expect(without.success).toBe(true);

    const withToken = RefineRequestSchema.safeParse({
      ...validRefineRequest,
      generationToken: 0,
    });
    expect(withToken.success).toBe(true);

    const withTokenPositive = RefineRequestSchema.safeParse({
      ...validRefineRequest,
      generationToken: 42,
    });
    expect(withTokenPositive.success).toBe(true);
  });
});

describe("RefineResponseSchema", () => {
  const validResp = {
    aiReply: "I'd suggest a quieter alternative.",
    hasDiff: false as const,
    refineToken: 1,
  };

  it("happy path — accepts valid response without diffSummary", () => {
    const result = RefineResponseSchema.safeParse(validResp);
    expect(result.success).toBe(true);
  });

  it("happy path — accepts valid response with diffSummary", () => {
    const result = RefineResponseSchema.safeParse({
      ...validResp,
      diffSummary: "Replace Stop A with Stop B.",
    });
    expect(result.success).toBe(true);
  });

  it("hasDiff=true rejects with hasDiff path (literal false enforce)", () => {
    const result = RefineResponseSchema.safeParse({
      aiReply: "ok",
      hasDiff: true,
      refineToken: 1,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const errs = result.error.errors;
      expect(errs.some((e) => e.path.includes("hasDiff"))).toBe(true);
    }
  });

  it("aiReply empty / over-2000 chars fails with aiReply path", () => {
    const empty = RefineResponseSchema.safeParse({ ...validResp, aiReply: "" });
    expect(empty.success).toBe(false);
    if (!empty.success) {
      expect(empty.error.flatten().fieldErrors.aiReply).toBeDefined();
    }

    const over = RefineResponseSchema.safeParse({
      ...validResp,
      aiReply: "a".repeat(2001),
    });
    expect(over.success).toBe(false);
    if (!over.success) {
      expect(over.error.flatten().fieldErrors.aiReply).toBeDefined();
    }
  });

  it("diffSummary over-280 chars fails with diffSummary path", () => {
    const result = RefineResponseSchema.safeParse({
      ...validResp,
      diffSummary: "a".repeat(281),
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten().fieldErrors.diffSummary).toBeDefined();
    }
  });

  // C5: request에서 받은 generationToken을 그대로 echo. Flutter Notifier가 race verify.
  it("accepts generationToken optional (with + without)", () => {
    const without = RefineResponseSchema.safeParse(validResp);
    expect(without.success).toBe(true);

    const withToken = RefineResponseSchema.safeParse({
      ...validResp,
      generationToken: 0,
    });
    expect(withToken.success).toBe(true);

    const withTokenPositive = RefineResponseSchema.safeParse({
      ...validResp,
      generationToken: 99,
    });
    expect(withTokenPositive.success).toBe(true);
  });
});

describe("StopSchema review fields (Sprint 1)", () => {
  it("accepts all review optional fields", () => {
    const r = StopSchema.safeParse({
      stableId: "d0_s0",
      name: "X",
      lat: 37.5,
      lng: 127.0,
      kindEn: "cafe",
      blurb: "B",
      whyText: "W",
      rating: 4.5,
      reviewCount: 1234,
      reviewAttributionHtml: "<small>Powered by Naver</small>",
      reviewSourceUrl: "https://place.naver.com/x",
      reviewSnippets: [
        {
          text: "Great",
          author: "A",
          rating: 5,
          relativeTime: "2 weeks ago",
        },
      ],
    });
    expect(r.success).toBe(true);
  });

  it("strips review fields when absent (backward-compat)", () => {
    const r = StopSchema.safeParse({
      stableId: "d0_s0",
      name: "X",
      lat: 37.5,
      lng: 127.0,
      kindEn: "cafe",
      blurb: "B",
      whyText: "W",
    });
    expect(r.success).toBe(true);
    if (r.success) {
      expect("reviewSnippets" in r.data).toBe(false);
      expect("reviewAttributionHtml" in r.data).toBe(false);
      expect("reviewSourceUrl" in r.data).toBe(false);
    }
  });

  it("rejects reviewSnippets > 5", () => {
    const snippet = {
      text: "ok",
      author: "a",
      rating: 5,
      relativeTime: "now",
    };
    const r = StopSchema.safeParse({
      stableId: "d0_s0",
      name: "X",
      lat: 37.5,
      lng: 127.0,
      kindEn: "cafe",
      blurb: "B",
      whyText: "W",
      reviewSnippets: [snippet, snippet, snippet, snippet, snippet, snippet],
    });
    expect(r.success).toBe(false);
  });

  it("ReviewSnippetSchema rejects rating > 5", () => {
    const r = ReviewSnippetSchema.safeParse({
      text: "x",
      author: "a",
      rating: 5.5,
      relativeTime: "now",
    });
    expect(r.success).toBe(false);
  });

  it("ReviewSnippetSchema rejects text > 280 chars", () => {
    const r = ReviewSnippetSchema.safeParse({
      text: "x".repeat(281),
      author: "a",
      rating: 5,
      relativeTime: "now",
    });
    expect(r.success).toBe(false);
  });
});

const VALID_BASE_STOP = {
  stableId: "good-id_1",
  name: "Test",
  lat: 37.5,
  lng: 127.0,
  kindEn: "attraction",
  blurb: "b",
  whyText: "w",
};

// rev.2 N5: relativeTime: "" 정합 — schemas.ts:37 `z.string().max(80)` empty 허용
const VALID_BASE_REVIEW = {
  text: "Great food",
  author: "TestUser",
  rating: 4.5,
  relativeTime: "",
};

const INVALID_SCHEMES = [
  "data:text/html,<script>",
  "file:///etc/passwd",
  "javascript:alert(1)",
  "http://foo.com",
];

describe("Sprint 4 Security Monitor — zod https-only regex", () => {
  for (const url of INVALID_SCHEMES) {
    it(`StopSchema.photoUrl rejects "${url}"`, () => {
      const parsed = StopSchema.safeParse({ ...VALID_BASE_STOP, photoUrl: url });
      expect(parsed.success).toBe(false);
    });

    it(`StopSchema.reviewSourceUrl rejects "${url}"`, () => {
      const parsed = StopSchema.safeParse({ ...VALID_BASE_STOP, reviewSourceUrl: url });
      expect(parsed.success).toBe(false);
    });

    it(`ReviewSnippetSchema.sourceUrl rejects "${url}"`, () => {
      const parsed = ReviewSnippetSchema.safeParse({ ...VALID_BASE_REVIEW, sourceUrl: url });
      expect(parsed.success).toBe(false);
    });
  }

  it("StopSchema.photoUrl accepts https://", () => {
    const parsed = StopSchema.safeParse({ ...VALID_BASE_STOP, photoUrl: "https://foo.com/x.jpg" });
    expect(parsed.success).toBe(true);
  });

  it("StopSchema.reviewSourceUrl accepts https://", () => {
    const parsed = StopSchema.safeParse({ ...VALID_BASE_STOP, reviewSourceUrl: "https://map.naver.com/x" });
    expect(parsed.success).toBe(true);
  });

  it("ReviewSnippetSchema.sourceUrl accepts https://", () => {
    const parsed = ReviewSnippetSchema.safeParse({ ...VALID_BASE_REVIEW, sourceUrl: "https://map.naver.com/x" });
    expect(parsed.success).toBe(true);
  });

  const WHITESPACE_INJECTIONS = [
    { name: "trailing space", value: "https://foo.com " },
    { name: "embedded space", value: "https://foo. com/x" },
    { name: "tab", value: "https://foo.com\t/x" },
    { name: "newline", value: "https://foo.com\n/x" },
    { name: "NBSP", value: "https://foo.com /x" },
    { name: "ZWSP", value: "https://foo.com​/x" },
  ];

  for (const { name, value } of WHITESPACE_INJECTIONS) {
    it(`StopSchema.photoUrl rejects whitespace injection (${name})`, () => {
      const parsed = StopSchema.safeParse({ ...VALID_BASE_STOP, photoUrl: value });
      expect(parsed.success).toBe(false);
    });
  }
});

describe("host allowlist (Sprint 7 BFF mirror)", () => {
  describe("ReviewSnippetSchema.sourceUrl transform", () => {
    const base = {
      text: "Good",
      author: "Alice",
      rating: 4.5,
      relativeTime: "",
    };

    it("naver.com apex passes", () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: "https://naver.com/place/123",
      });
      expect(result.sourceUrl).toBe("https://naver.com/place/123");
    });

    it("m.place.naver.com subdomain passes", () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: "https://m.place.naver.com/restaurant/123",
      });
      expect(result.sourceUrl).toBe("https://m.place.naver.com/restaurant/123");
    });

    it("non-allowlist host → silent drop (undefined)", () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: "https://evil.com/review/123",
      });
      expect(result.sourceUrl).toBeUndefined();
    });

    it("prefix injection → silent drop", () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: "https://naver.com.evil.com/foo",
      });
      expect(result.sourceUrl).toBeUndefined();
    });

    it("userinfo confusion → silent drop (URL strips userinfo)", () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: "https://naver.com:443@evil.com/foo",
      });
      expect(result.sourceUrl).toBeUndefined();
    });

    it("http scheme → ZodError reject (Sprint 4 regex, transform 도달 X)", () => {
      expect(() =>
        ReviewSnippetSchema.parse({
          ...base,
          sourceUrl: "http://naver.com/foo",
        })
      ).toThrow();
    });

    // spec §6 row 4 — .toLowerCase() 정규화 회귀 가드
    it("case-mixed host normalized → passes (NAVER.COM via toLowerCase)", () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: "https://NAVER.COM/place/123",
      });
      expect(result.sourceUrl).toBe("https://NAVER.COM/place/123");
    });

    // spec §6 row 5 — WHATWG URL parser percent-decode 정규화 회귀 가드
    it("percent-encoded host normalized by URL parser → silent drop", () => {
      // %65vil.com decodes to evil.com — hostname check sees decoded form
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: "https://%65vil.com/foo",
      });
      expect(result.sourceUrl).toBeUndefined();
    });

    // spec §6 row 3 — hostname=evil.com 차단 (query param에 naver.com이 있어도 무시)
    it("embedded redirect (host=evil, naver in query) → silent drop", () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: "https://evil.com/?ref=naver.com",
      });
      expect(result.sourceUrl).toBeUndefined();
    });
  });

  describe("StopSchema.reviewSourceUrl transform", () => {
    const base = {
      stableId: "gyeongbokgung_palace",
      name: "Gyeongbokgung",
      lat: 37.5796,
      lng: 126.977,
      kindEn: "palace",
      blurb: "historic",
      whyText: "must-see",
    };

    it("allowlist reviewSourceUrl passes", () => {
      const result = StopSchema.parse({
        ...base,
        reviewSourceUrl: "https://map.naver.com/place/abc",
      });
      expect(result.reviewSourceUrl).toBe("https://map.naver.com/place/abc");
    });

    it("non-allowlist reviewSourceUrl → silent drop", () => {
      const result = StopSchema.parse({
        ...base,
        reviewSourceUrl: "https://evil.com/place/abc",
      });
      expect(result.reviewSourceUrl).toBeUndefined();
    });

    it("photoUrl untouched by allowlist (D1) — non-allowlist photoUrl passes", () => {
      // photoUrl은 본 sprint scope 외 — Sprint 4 regex만 적용, allowlist 미적용 검증
      const result = StopSchema.parse({
        ...base,
        photoUrl: "https://evil.com/img.jpg",
      });
      expect(result.photoUrl).toBe("https://evil.com/img.jpg");
    });
  });
});
