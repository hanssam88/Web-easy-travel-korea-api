// Next.js 16: this file (src/proxy.ts) replaces the legacy `middleware.ts`.
// Both filenames remain valid in 16.2.x, but `proxy.ts` is the documented forward-compatible name.
// The `export const config = { matcher }` shape is unchanged from the middleware era.
// Ref: node_modules/next/dist (Next.js 16.2.5) — proxy/middleware are interchangeable per matcher contract.
import { NextRequest, NextResponse } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getClientIp } from "@/lib/middleware/get-client-ip";
import { checkAuth } from "@/lib/middleware/auth";

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

const genTripLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(5, "1 m"),
  prefix: "rl:gen-trip",
});

const refineTripLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(10, "1 m"),
  prefix: "rl:refine-trip",
});

const defaultLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(30, "1 m"),
  prefix: "rl:default",
});

// C4: per-day quota layer (minute window 위에 직렬 적용).
// 정상 사용자(gen ~5/d, refine ~30/d) 대비 10배 마진 + abuse 누적 차단.
const genTripDayLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(50, "1 d"),
  prefix: "rl:gen-trip:day",
});

const refineTripDayLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(200, "1 d"),
  prefix: "rl:refine-trip:day",
});

const defaultDayLimit = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(1000, "1 d"),
  prefix: "rl:default:day",
});

function getRateLimiter(pathname: string): Ratelimit {
  if (pathname === "/api/generate-trip") return genTripLimit;
  if (pathname === "/api/refine-trip") return refineTripLimit;
  return defaultLimit;
}

function getDayLimiter(pathname: string): Ratelimit {
  if (pathname === "/api/generate-trip") return genTripDayLimit;
  if (pathname === "/api/refine-trip") return refineTripDayLimit;
  return defaultDayLimit;
}

export async function proxy(request: NextRequest) {
  // OPTIONS preflight는 인증 없이 통과 (CORS는 next.config.ts에서 처리)
  if (request.method === "OPTIONS") {
    return NextResponse.next();
  }

  // 인증 검사
  const apiKey = request.headers.get("x-api-key");
  if (!checkAuth(apiKey)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Rate Limit 검사
  const ip = getClientIp(request.headers);
  const limiter = getRateLimiter(request.nextUrl.pathname);
  const dayLimiter = getDayLimiter(request.nextUrl.pathname);

  try {
    const { success, limit, remaining, reset } = await limiter.limit(ip);

    if (!success) {
      return NextResponse.json(
        { error: "Too Many Requests" },
        {
          status: 429,
          headers: {
            "X-RateLimit-Limit": String(limit),
            "X-RateLimit-Remaining": String(remaining),
            // reset은 밀리초 단위 (@upstash/ratelimit v2.x)
            "Retry-After": String(Math.max(0, Math.ceil((reset - Date.now()) / 1000))),
          },
        }
      );
    }

    // C4: day layer 직렬 평가 (minute 통과 시에만 day 평가).
    const dayResult = await dayLimiter.limit(ip);
    if (!dayResult.success) {
      return NextResponse.json(
        { error: "Too Many Requests" },
        {
          status: 429,
          headers: {
            "X-RateLimit-Limit": String(dayResult.limit),
            "X-RateLimit-Remaining": String(dayResult.remaining),
            "Retry-After": String(Math.max(0, Math.ceil((dayResult.reset - Date.now()) / 1000))),
          },
        }
      );
    }
  } catch {
    // Upstash 연결 실패 시 fail-open: 요청 통과 (가용성 우선)
    console.error("Rate limit check failed, allowing request through");
  }

  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
