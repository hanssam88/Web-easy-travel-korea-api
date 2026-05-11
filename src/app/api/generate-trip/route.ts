import { NextRequest, NextResponse } from "next/server";
import { QuizSchema, TripSchema, type Trip } from "@/lib/schemas";
import { TRIP_SYSTEM_PROMPT, buildTripUserMessage } from "@/lib/prompts";
import { detectInjection } from "@/lib/security";
import { askClaude, AiUnavailableError, STUB_TRIP } from "@/lib/ai/claude";
import {
  lookupPlaceReview,
  type PlaceLookupResult,
} from "@/lib/external/naver-search";
import { mergeReviewsIntoTrip } from "@/lib/hydration";
import { redis } from "@/lib/redis";
import { tripCacheKey, TRIP_CACHE_TTL_S } from "@/lib/cache";

// rev.1 (M1, SA D): Vercel function 시간 한도 — askClaude default deadline 25s + 응답 처리 5s 여유
export const maxDuration = 30;

export async function POST(request: NextRequest): Promise<NextResponse> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  // Injection guard (raw 전체 deep scan, zod parse 전 우선) — security.ts에 분리
  if (detectInjection(raw)) {
    return NextResponse.json({ error: "INJECTION_DETECTED" }, { status: 400 });
  }

  const parsed = QuizSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_QUIZ", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const cacheKey = tripCacheKey(parsed.data);

    // Sprint 2 (S2-T2 I2): cache HIT — skip askClaude + hydration 모두.
    // Upstash get은 string 또는 auto-deserialize object 양쪽 반환 가능 → defensive typeof 분기.
    const cached = await redis.get<string>(cacheKey);
    if (cached) {
      try {
        const cachedTrip =
          typeof cached === "string"
            ? (JSON.parse(cached) as Trip)
            : (cached as Trip);
        // I2b: generationToken echo는 HIT path에서도 유지 — Flutter 응답 정합.
        const body =
          parsed.data.generationToken !== undefined
            ? { ...cachedTrip, generationToken: parsed.data.generationToken }
            : cachedTrip;
        return NextResponse.json(body, {
          status: 200,
          headers: { "X-Trip-Cache": "hit" },
        });
      } catch {
        // corrupted cache (JSON.parse fail) — fall through to fresh generation
      }
    }

    // Cache MISS — askClaude + eager hydration (T5 path 그대로)
    // rev.1 (S1, SA B): mock 분기는 ai/claude.ts 내부에서 처리 — route는 mock-blind.
    // STUB_TRIP을 항상 mockResponse로 전달, ANTHROPIC_MOCK=0(production)에서는 askClaude가 SDK 호출하므로 무시됨.
    const trip = await askClaude<Trip>({
      systemPrompt: TRIP_SYSTEM_PROMPT,
      userMessage: buildTripUserMessage(parsed.data),
      schema: TripSchema,
      mockResponse: STUB_TRIP,
    });

    // Sprint 1: eager hydration — Promise.race outer 500ms cap per stop
    // (must_fix #8: redis 호출 budget 포함). Failure-tolerant — silent omit.
    const allStops = trip.days.flatMap((d) => d.stops);
    const HYDRATION_CAP_MS = 500;
    const results = await Promise.allSettled(
      allStops.map<Promise<PlaceLookupResult>>((s) =>
        Promise.race<PlaceLookupResult>([
          lookupPlaceReview({ name: s.name, lat: s.lat, lng: s.lng }),
          new Promise<PlaceLookupResult>((resolve) =>
            setTimeout(
              () => resolve({ ok: false, reason: "timeout" }),
              HYDRATION_CAP_MS,
            ),
          ),
        ]),
      ),
    );
    const { successCount, totalCount } = mergeReviewsIntoTrip(trip, results);
    const degraded = totalCount > 0 && successCount / totalCount < 0.5;

    // Sprint 2 (S2-T2):
    // - must_fix #3: degraded trip은 cache 저장 skip → 다음 요청 hydration 재시도 회복 가능
    // - must_fix #2: fire-and-forget — Upstash 일시 장애가 성공 trip 응답을 죽이지 않게
    if (!degraded) {
      void redis
        .set(cacheKey, JSON.stringify(trip), { ex: TRIP_CACHE_TTL_S })
        .catch((e) => console.error("trip cache set failed", e));
    }

    // C5 (rev.1): request.generationToken 항상 echo. Flutter Trip.fromJson은 필수 cast.
    // request에 token 없으면(테스트/curl) echo도 생략 → 비-Flutter 호출자 한정.
    const body = parsed.data.generationToken !== undefined
      ? { ...trip, generationToken: parsed.data.generationToken }
      : trip;

    const headers = new Headers({ "X-Trip-Cache": "miss" });
    if (degraded) headers.set("X-Review-Hydration", "degraded");
    return NextResponse.json(body, { status: 200, headers });
  } catch (e) {
    // rev.1 (M3): instanceof + name fallback — vi.importActual 모듈 격리 회귀 차단
    const err = e as { name?: string; message?: string };
    if (
      e instanceof AiUnavailableError ||
      err?.name === "AiUnavailableError" ||
      err?.message === "AI_UNAVAILABLE"
    ) {
      return NextResponse.json({ error: "AI_UNAVAILABLE" }, { status: 502 });
    }
    return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
  }
}
