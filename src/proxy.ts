// Next.js 16: this file (src/proxy.ts) replaces the legacy `middleware.ts`.
// Both filenames remain valid in 16.2.x, but `proxy.ts` is the documented forward-compatible name.
// The `export const config = { matcher }` shape is unchanged from the middleware era.
// Ref: node_modules/next/dist (Next.js 16.2.5) — proxy/middleware are interchangeable per matcher contract.
import { NextRequest, NextResponse } from "next/server";
import { getClientIp } from "@/lib/middleware/get-client-ip";
import { checkAuth } from "@/lib/middleware/auth";

type RateLimiters = typeof import("@/lib/redis").rl;

function getRateLimiter(pathname: string, rl: RateLimiters) {
  if (pathname === "/api/generate-trip") return rl.genTrip;
  if (pathname === "/api/refine-trip") return rl.refineTrip;
  return rl.default;
}

function getDayLimiter(pathname: string, rl: RateLimiters) {
  if (pathname === "/api/generate-trip") return rl.genTripDay;
  if (pathname === "/api/refine-trip") return rl.refineTripDay;
  return rl.defaultDay;
}

function isPublicWebRoute(pathname: string): boolean {
  return pathname === "/api/web-generate-course";
}

export async function proxy(request: NextRequest) {
  // OPTIONS preflight는 인증 없이 통과 (CORS는 next.config.ts에서 처리)
  if (request.method === "OPTIONS") {
    return NextResponse.next();
  }

  // 인증 검사
  if (!isPublicWebRoute(request.nextUrl.pathname)) {
    const apiKey = request.headers.get("x-api-key");
    if (!checkAuth(apiKey)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Rate Limit 검사
  const ip = getClientIp(request.headers);
  try {
    const { rl } = await import("@/lib/redis");
    const limiter = getRateLimiter(request.nextUrl.pathname, rl);
    const dayLimiter = getDayLimiter(request.nextUrl.pathname, rl);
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
