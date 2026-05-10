import { createHash } from "node:crypto";
import { redis } from "@/lib/redis";
import { getKstDate } from "@/lib/tz";

export interface ReviewSnippet {
  text: string;
  author: string;
  rating: number;
  relativeTime: string;
  sourceUrl?: string;
  aspectTags?: string[];
}

export interface PlaceReview {
  rating?: number;
  reviewCount?: number;
  reviewSnippets?: ReviewSnippet[];
  attributionHtml: string;
  sourceUrl: string;
}

export type PlaceLookupResult =
  | { ok: true; data: PlaceReview }
  | {
      ok: false;
      reason:
        | "no_result"
        | "rate_limit"
        | "timeout"
        | "auth"
        | "quota_exceeded"
        | "unknown";
      meta?: unknown;
    };

const TIMEOUT_MS = 500;
const CACHE_TTL_S = 86400; // 24h
const DAILY_QUOTA = 8000;
const NAVER_URL = "https://openapi.naver.com/v1/search/local.json";
const ATTRIBUTION_HTML = "<small>Powered by Naver</small>";

function placeKey(name: string, lat: number, lng: number): string {
  // 5자리 정밀도 (~1m) — 동명 11m 이내 cache poisoning 차단 (must_fix #9)
  const h = createHash("sha1")
    .update(`${name}|${lat.toFixed(5)}|${lng.toFixed(5)}`)
    .digest("hex");
  return `places:${h}`;
}

function quotaKey(): string {
  return `quota:places:day:${getKstDate()}`;
}

export async function lookupPlaceReview(opts: {
  name: string;
  lat: number;
  lng: number;
  signal?: AbortSignal;
}): Promise<PlaceLookupResult> {
  const key = placeKey(opts.name, opts.lat, opts.lng);

  const cached = await redis.get<string>(key);
  if (cached) {
    try {
      const data =
        typeof cached === "string"
          ? (JSON.parse(cached) as PlaceReview)
          : (cached as PlaceReview);
      return { ok: true, data };
    } catch {
      // corrupted cache — fall through
    }
  }

  const qk = quotaKey();
  const count = await redis.incr(qk);
  if (count === 1) {
    await redis.expire(qk, 86400);
  }
  if (count > DAILY_QUOTA) {
    return { ok: false, reason: "quota_exceeded" };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  if (opts.signal) {
    opts.signal.addEventListener("abort", () => ctrl.abort(), { once: true });
  }

  try {
    const url =
      `${NAVER_URL}?query=${encodeURIComponent(opts.name)}` +
      `&display=5&start=1&sort=random`;
    const res = await fetch(url, {
      method: "GET",
      signal: ctrl.signal,
      headers: {
        "X-Naver-Client-Id": process.env.NAVER_CLIENT_ID ?? "",
        "X-Naver-Client-Secret": process.env.NAVER_CLIENT_SECRET ?? "",
      },
    });

    if (res.status === 401 || res.status === 403) {
      return { ok: false, reason: "auth" };
    }
    if (res.status === 429) {
      return { ok: false, reason: "rate_limit" };
    }
    if (!res.ok) {
      return { ok: false, reason: "unknown", meta: { status: res.status } };
    }

    const json = (await res.json()) as { items?: Array<Record<string, unknown>> };
    const items = json.items ?? [];
    if (items.length === 0) {
      return { ok: false, reason: "no_result" };
    }
    const top = items[0]!;
    // Naver Local Search v1 default response — review depth limited.
    // rating/reviewCount populated only when user surfaces Naver console
    // response sample (spec §7.1 carry-over). Default = undefined.
    const data: PlaceReview = {
      rating: undefined,
      reviewCount: undefined,
      attributionHtml: ATTRIBUTION_HTML,
      sourceUrl: typeof top.link === "string" ? top.link : "",
    };

    await redis.set(key, JSON.stringify(data), { ex: CACHE_TTL_S });
    return { ok: true, data };
  } catch (e) {
    const err = e as { name?: string };
    if (err?.name === "AbortError") {
      return { ok: false, reason: "timeout" };
    }
    return { ok: false, reason: "unknown", meta: { message: String(e) } };
  } finally {
    clearTimeout(timer);
  }
}
