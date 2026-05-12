import { createHash } from "node:crypto";
import { isAllowedReviewApexHost } from "@/lib/host-allowlist";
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
const CACHE_TTL_S = 86400; // 24h positive
const NEGATIVE_CACHE_TTL_S = 3600; // 1h negative (no_result) — Issue #2
const DAILY_QUOTA = 8000;
const NAVER_URL = "https://openapi.naver.com/v1/search/local.json";
const ATTRIBUTION_HTML = "<small>Powered by Naver</small>";
const NEGATIVE_SENTINEL = { __negative: "no_result" } as const;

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

function isNegativeSentinel(v: unknown): boolean {
  return (
    typeof v === "object" &&
    v !== null &&
    (v as { __negative?: unknown }).__negative === "no_result"
  );
}

export async function lookupPlaceReview(opts: {
  name: string;
  lat: number;
  lng: number;
  signal?: AbortSignal;
}): Promise<PlaceLookupResult> {
  const key = placeKey(opts.name, opts.lat, opts.lng);

  // Cache check — supports both positive (PlaceReview JSON) and negative sentinel
  const cached = await redis.get<string>(key);
  if (cached) {
    try {
      const parsed =
        typeof cached === "string" ? JSON.parse(cached) : cached;
      if (isNegativeSentinel(parsed)) {
        return { ok: false, reason: "no_result" };
      }
      return { ok: true, data: parsed as PlaceReview };
    } catch {
      // corrupted cache — fall through
    }
  }

  // Issue #1: Pre-check daily quota WITHOUT incrementing — avoid burning
  // budget on failed calls (401/429/timeout/no_result). Increment only after
  // billable success below. Pre-check race window allows ~N concurrent
  // over-quota fetches; acceptable since 8000 is a soft-cap.
  const qk = quotaKey();
  const currentCount = (await redis.get<number>(qk)) ?? 0;
  if (currentCount >= DAILY_QUOTA) {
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
      // Issue #2: cache negative for 1h to avoid repeat-hit burning quota.
      // No quota incr — negative result is not a billable success.
      await redis.set(key, JSON.stringify(NEGATIVE_SENTINEL), {
        ex: NEGATIVE_CACHE_TTL_S,
      });
      return { ok: false, reason: "no_result" };
    }
    const top = items[0]!;

    // Issue #3 + S1 hardening: missing link is malformed response, and
    // non-https scheme is unsafe for inAppBrowserView. Reject both rather
    // than fabricating or persisting unsafe sourceUrl into 24h cache.
    if (
      typeof top.link !== "string" ||
      !/^https:\/\//i.test(top.link) ||
      top.link.length > 2048
    ) {
      return {
        ok: false,
        reason: "unknown",
        meta: { reason: "missing_or_unsafe_link" },
      };
    }

    // Sprint 7 R6 must_fix — Naver hydration path host allowlist gate.
    // Without this gate, top.link bypasses StopSchema.transform (mergeReviewsIntoTrip
    // mutates Trip in-place AFTER zod parse). Mirror BFF schemas.ts transform behavior:
    // non-allowlist host → reject as unsafe link (do NOT fabricate PlaceReview).
    const host = new URL(top.link).hostname.toLowerCase();
    if (!isAllowedReviewApexHost(host)) {
      console.warn(`[host-allowlist] naver-search blocked: ${host}`);
      return {
        ok: false,
        reason: "unknown",
        meta: { reason: "host_not_allowlisted" },
      };
    }

    // Naver Local Search v1 default response — review depth limited.
    // rating/reviewCount populated only when user surfaces Naver console
    // response sample (spec §7.1 carry-over). Default = undefined.
    const data: PlaceReview = {
      rating: undefined,
      reviewCount: undefined,
      attributionHtml: ATTRIBUTION_HTML,
      sourceUrl: top.link,
    };

    // Issue #1: Quota incr ONLY after billable success
    const newCount = await redis.incr(qk);
    if (newCount === 1) {
      await redis.expire(qk, 86400);
    }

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
