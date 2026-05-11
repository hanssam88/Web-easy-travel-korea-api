import { createHash } from "node:crypto";
import type { Quiz } from "@/lib/schemas";
import { getKstDate } from "@/lib/tz";

/**
 * Bump this when ANY of the following change (cached trips become invalid):
 * - `TRIP_SYSTEM_PROMPT` (src/lib/prompts.ts) wording / structure
 * - `buildTripUserMessage` semantics
 * - `StopSchema` / `TripSchema` field set (e.g., new required field)
 * - Naver wrapper output shape (e.g., `reviewSnippets`/`aspectTags` newly populated per spec §7.1 carry-over)
 *
 * Old `cache:trip:v{N-1}:*` keys naturally expire via 24h TTL — no flush
 * operation needed (cost = 0).
 *
 * History:
 * - v1: initial caching land (Sprint 2, 2026-05-11)
 */
const PROMPT_VERSION = "v1";

/**
 * Canonical serialization for cache key. Excludes `generationToken`
 * (client race-guard counter — orthogonal to trip semantics).
 */
export function canonicalizeQuiz(quiz: Quiz): string {
  const vibesSorted = [...quiz.vibes].sort();
  const dietarySorted = [...quiz.dietary].sort();
  return [
    quiz.days,
    vibesSorted.join(","),
    quiz.budget,
    quiz.pace,
    dietarySorted.join(","),
  ].join("|");
}

/**
 * Trip cache key with KST day-seed rotation (Q9 spec §4.2).
 * Same quiz on different KST days → different keys → fresh trip generation.
 */
export function tripCacheKey(quiz: Quiz): string {
  const kst = getKstDate();
  const sig = canonicalizeQuiz(quiz);
  const hash = createHash("sha1").update(sig).digest("hex");
  return `cache:trip:${PROMPT_VERSION}:${kst}:${hash}`;
}

export const TRIP_CACHE_TTL_S = 86400; // 24h
