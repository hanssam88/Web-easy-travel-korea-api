import { describe, it, expect, beforeEach, vi } from "vitest";

// vi.hoisted로 mock 변수 호이스팅 (vi.mock factory와 같은 시점에 초기화) — generate-trip.test.ts 패턴 mirror
const {
  fetchMock,
  redisGetMock,
  redisSetMock,
  redisIncrMock,
  redisExpireMock,
} = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  redisGetMock: vi.fn(),
  redisSetMock: vi.fn(),
  redisIncrMock: vi.fn(),
  redisExpireMock: vi.fn(),
}));

vi.stubGlobal("fetch", fetchMock);

vi.mock("@/lib/redis", () => ({
  redis: {
    get: redisGetMock,
    set: redisSetMock,
    incr: redisIncrMock,
    expire: redisExpireMock,
  },
  rl: {},
}));

import { lookupPlaceReview } from "@/lib/external/naver-search";

const NAVER_HAPPY = {
  items: [
    {
      title: "<b>경복궁</b>",
      link: "https://place.naver.com/restaurant/12345",
      description: "조선 정궁",
      address: "서울특별시 종로구",
      mapx: "1269782000",
      mapy: "375790000",
    },
  ],
  total: 1,
};

beforeEach(() => {
  fetchMock.mockReset();
  redisGetMock.mockReset();
  redisSetMock.mockReset();
  redisIncrMock.mockReset();
  redisExpireMock.mockReset();
  process.env.NAVER_CLIENT_ID = "id";
  process.env.NAVER_CLIENT_SECRET = "secret";
});

describe("lookupPlaceReview", () => {
  it("U2 happy path: returns ok with attributionHtml + sourceUrl (rating/count carry-over default undefined)", async () => {
    // Flow: redis.get(placeKey)=null → redis.get(quotaKey)=0 → fetch → redis.incr → redis.expire → redis.set
    redisGetMock.mockResolvedValueOnce(null); // placeKey miss
    redisGetMock.mockResolvedValueOnce(0); // quotaKey pre-check
    redisIncrMock.mockResolvedValueOnce(1); // post-success incr
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => NAVER_HAPPY,
    });

    const r = await lookupPlaceReview({
      name: "Gyeongbokgung",
      lat: 37.579,
      lng: 126.9782,
    });

    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.sourceUrl).toContain("place.naver.com");
      expect(r.data.attributionHtml).toContain("Naver");
      expect(r.data.rating).toBeUndefined(); // §7.1 carry-over default
      expect(r.data.reviewCount).toBeUndefined();
    }
  });

  it("U3 no_result: empty items array → reason='no_result' + negative sentinel cached 1h", async () => {
    redisGetMock.mockResolvedValueOnce(null); // placeKey miss
    redisGetMock.mockResolvedValueOnce(0); // quotaKey pre-check
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ items: [], total: 0 }),
    });

    const r = await lookupPlaceReview({ name: "X", lat: 37.5, lng: 127.0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("no_result");

    // Negative sentinel cached with 1h TTL (Issue #2)
    expect(redisSetMock).toHaveBeenCalledWith(
      expect.stringMatching(/^places:/),
      expect.stringContaining("__negative"),
      { ex: 3600 },
    );
    // No quota incr on no_result (Issue #1)
    expect(redisIncrMock).not.toHaveBeenCalled();
  });

  it("U4 timeout (>500ms) → reason='timeout' + no quota incr", async () => {
    redisGetMock.mockResolvedValueOnce(null); // placeKey miss
    redisGetMock.mockResolvedValueOnce(0); // quotaKey pre-check
    fetchMock.mockImplementation(
      () =>
        new Promise((_, reject) => {
          setTimeout(() => reject(new DOMException("aborted", "AbortError")), 600);
        }),
    );

    const r = await lookupPlaceReview({ name: "X", lat: 37.5, lng: 127.0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("timeout");
    expect(redisIncrMock).not.toHaveBeenCalled();
  }, 1000);

  it("U5 rate_limit 429 → reason='rate_limit' + no quota incr", async () => {
    redisGetMock.mockResolvedValueOnce(null); // placeKey miss
    redisGetMock.mockResolvedValueOnce(0); // quotaKey pre-check
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: async () => ({}),
    });

    const r = await lookupPlaceReview({ name: "X", lat: 37.5, lng: 127.0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("rate_limit");
    expect(redisIncrMock).not.toHaveBeenCalled();
  });

  it("U6 auth 401/403 → reason='auth' + no quota incr", async () => {
    redisGetMock.mockResolvedValueOnce(null); // placeKey miss
    redisGetMock.mockResolvedValueOnce(0); // quotaKey pre-check
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({}),
    });

    const r = await lookupPlaceReview({ name: "X", lat: 37.5, lng: 127.0 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("auth");
    expect(redisIncrMock).not.toHaveBeenCalled();
  });

  it("U7 cache hit: redis.get returns hit → fetch NOT called + no quota pre-check", async () => {
    redisGetMock.mockResolvedValueOnce(
      JSON.stringify({
        rating: 4.5,
        reviewCount: 1234,
        attributionHtml: "<small>Powered by Naver</small>",
        sourceUrl: "https://place.naver.com/x/1",
      }),
    );

    const r = await lookupPlaceReview({ name: "X", lat: 37.5, lng: 127.0 });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(redisIncrMock).not.toHaveBeenCalled();
    // Only the placeKey get; no quota pre-check on cache hit
    expect(redisGetMock).toHaveBeenCalledTimes(1);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.rating).toBe(4.5);
  });

  it("U8 cache miss → quota pre-check → fetch → incr → expire → set with 24h TTL", async () => {
    redisGetMock.mockResolvedValueOnce(null); // placeKey miss
    redisGetMock.mockResolvedValueOnce(0); // quotaKey pre-check
    redisIncrMock.mockResolvedValueOnce(1); // post-success incr
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => NAVER_HAPPY,
    });

    await lookupPlaceReview({ name: "X", lat: 37.5, lng: 127.0 });

    expect(fetchMock).toHaveBeenCalledOnce();
    // Order: incr after fetch success
    expect(redisIncrMock).toHaveBeenCalledOnce();
    expect(redisIncrMock).toHaveBeenCalledWith(expect.stringMatching(/^quota:places:day:/));
    // expire called on first incr (count === 1)
    expect(redisExpireMock).toHaveBeenCalledWith(
      expect.stringMatching(/^quota:places:day:/),
      86400,
    );
    // Positive cache set with 24h TTL
    expect(redisSetMock).toHaveBeenCalledOnce();
    const setCall = redisSetMock.mock.calls[0]!;
    expect(setCall[0]).toMatch(/^places:/);
    expect(setCall[2]).toEqual({ ex: 86400 });
  });

  it("U9 quota 8000 reached (pre-check) → reason='quota_exceeded' + fetch NOT called + incr NOT called", async () => {
    redisGetMock.mockResolvedValueOnce(null); // placeKey miss
    redisGetMock.mockResolvedValueOnce(8000); // quotaKey at cap

    const r = await lookupPlaceReview({ name: "X", lat: 37.5, lng: 127.0 });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(redisIncrMock).not.toHaveBeenCalled();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("quota_exceeded");
  });

  // U10 (new) — negative cache hit (Issue #2 regression)
  it("U10 negative cache hit: sentinel in cache → reason='no_result' + fetch NOT called + no quota touch", async () => {
    redisGetMock.mockResolvedValueOnce(
      JSON.stringify({ __negative: "no_result" }),
    );

    const r = await lookupPlaceReview({ name: "X", lat: 37.5, lng: 127.0 });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(redisIncrMock).not.toHaveBeenCalled();
    // No quota pre-check either (only one redis.get for placeKey)
    expect(redisGetMock).toHaveBeenCalledTimes(1);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("no_result");
  });

  // U11 (new) — regression for Issue #1: failed call does NOT burn quota
  it("U11 auth failure does NOT increment quota (Issue #1 regression)", async () => {
    redisGetMock.mockResolvedValueOnce(null); // placeKey miss
    redisGetMock.mockResolvedValueOnce(0); // quotaKey pre-check (well under cap)
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({}),
    });

    const r = await lookupPlaceReview({ name: "X", lat: 37.5, lng: 127.0 });

    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("auth");
    // CRITICAL: quota NOT burned on auth failure
    expect(redisIncrMock).not.toHaveBeenCalled();
    expect(redisExpireMock).not.toHaveBeenCalled();
    // No cache write on auth fail
    expect(redisSetMock).not.toHaveBeenCalled();
  });

  // Sprint 7 R6 must_fix — Naver hydration path host allowlist gate (regression)
  it("U12 non-allowlist host (evil.com) → reason='unknown' + meta='host_not_allowlisted' + no quota burn", async () => {
    redisGetMock.mockResolvedValueOnce(null); // placeKey miss
    redisGetMock.mockResolvedValueOnce(0); // quotaKey pre-check
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        ...NAVER_HAPPY,
        items: [{ ...NAVER_HAPPY.items[0], link: "https://evil.com/foo" }],
      }),
    });

    const r = await lookupPlaceReview({ name: "X", lat: 37.5, lng: 127.0 });

    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe("unknown");
      // meta?: unknown — narrowing for assertion
      expect((r.meta as { reason?: string })?.reason).toBe("host_not_allowlisted");
    }
    // unsafe link is treated like a failed call — no quota burn, no cache write
    expect(redisIncrMock).not.toHaveBeenCalled();
    expect(redisSetMock).not.toHaveBeenCalled();
  });

  it("U13 allowlist subdomain (m.place.naver.com) → passes happy path", async () => {
    redisGetMock.mockResolvedValueOnce(null);
    redisGetMock.mockResolvedValueOnce(0);
    redisIncrMock.mockResolvedValueOnce(1);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        ...NAVER_HAPPY,
        items: [
          { ...NAVER_HAPPY.items[0], link: "https://m.place.naver.com/r/12345" },
        ],
      }),
    });

    const r = await lookupPlaceReview({ name: "X", lat: 37.5, lng: 127.0 });

    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.sourceUrl).toBe("https://m.place.naver.com/r/12345");
    }
  });
});
