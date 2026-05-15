import { NextRequest, NextResponse } from "next/server";
import { askClaude, AiUnavailableError, STUB_TRIP } from "@/lib/ai/claude";
import { tripCacheKey, TRIP_CACHE_TTL_S } from "@/lib/cache";
import type { PlaceLookupResult } from "@/lib/external/naver-search";
import { mergeReviewsIntoTrip } from "@/lib/hydration";
import { TRIP_SYSTEM_PROMPT, buildTripUserMessage } from "@/lib/prompts";
import { QuizSchema, TripSchema, type Quiz, type Trip } from "@/lib/schemas";
import { detectInjection } from "@/lib/security";
import { buildWebCourse } from "@/lib/web-course";

export const maxDuration = 30;

export async function POST(request: NextRequest): Promise<NextResponse> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  if (detectInjection(raw)) {
    return NextResponse.json({ error: "INJECTION_DETECTED" }, { status: 400 });
  }

  const parsed = QuizSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_QUIZ", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const trip = await generateTrip(parsed.data);
    return NextResponse.json(
      {
        trip: {
          id: trip.id,
          title: trip.title,
          totalBudget: trip.totalBudget,
          vibesSummary: trip.vibesSummary,
        },
        course: buildWebCourse(trip),
      },
      { status: 200 },
    );
  } catch (e) {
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

async function generateTrip(quiz: Quiz): Promise<Trip> {
  const cacheKey = tripCacheKey(quiz);
  const cached = await getCachedTrip(cacheKey);
  if (cached) {
    try {
      return typeof cached === "string"
        ? (JSON.parse(cached) as Trip)
        : (cached as Trip);
    } catch {
      // Ignore corrupted cache and generate fresh data.
    }
  }

  const trip = await askClaude<Trip>({
    systemPrompt: TRIP_SYSTEM_PROMPT,
    userMessage: buildTripUserMessage(quiz),
    schema: TripSchema,
    mockResponse: STUB_TRIP,
  });

  const allStops = trip.days.flatMap((day) => day.stops);
  const hydrationCapMs = 500;
  const lookupPlaceReview = await getPlaceReviewLookup();
  let shouldCache = false;

  if (lookupPlaceReview) {
    const results = await Promise.allSettled(
      allStops.map<Promise<PlaceLookupResult>>((stop) =>
        Promise.race<PlaceLookupResult>([
          lookupPlaceReview({ name: stop.name, lat: stop.lat, lng: stop.lng }),
          new Promise<PlaceLookupResult>((resolve) =>
            setTimeout(
              () => resolve({ ok: false, reason: "timeout" }),
              hydrationCapMs,
            ),
          ),
        ]),
      ),
    );
    const { successCount, totalCount } = mergeReviewsIntoTrip(trip, results);
    shouldCache = totalCount === 0 || successCount / totalCount >= 0.5;
  }

  if (shouldCache) {
    void setCachedTrip(cacheKey, trip);
  }

  return trip;
}

async function getPlaceReviewLookup(): Promise<
  ((opts: {
    name: string;
    lat: number;
    lng: number;
    signal?: AbortSignal;
  }) => Promise<PlaceLookupResult>) | null
> {
  try {
    const { lookupPlaceReview } = await import("@/lib/external/naver-search");
    return lookupPlaceReview;
  } catch (e) {
    console.error("web place review lookup unavailable", e);
    return null;
  }
}

async function getCachedTrip(cacheKey: string): Promise<string | null> {
  try {
    const { redis } = await import("@/lib/redis");
    return await redis.get<string>(cacheKey);
  } catch (e) {
    console.error("web trip cache get failed", e);
    return null;
  }
}

async function setCachedTrip(cacheKey: string, trip: Trip): Promise<void> {
  try {
    const { redis } = await import("@/lib/redis");
    await redis.set(cacheKey, JSON.stringify(trip), { ex: TRIP_CACHE_TTL_S });
  } catch (e) {
    console.error("web trip cache set failed", e);
  }
}
