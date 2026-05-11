import type { Trip } from "@/lib/schemas";
import type { PlaceLookupResult } from "@/lib/external/naver-search";

/**
 * Mutate `trip.days.flatMap(d => d.stops)` in-order with hydration results.
 * Index alignment with `Promise.allSettled` input order is the contract —
 * caller MUST preserve order.
 *
 * Returns success/total counters for `X-Review-Hydration: degraded` decision
 * (caller computes `successCount/totalCount < 0.5 → degraded`).
 */
export function mergeReviewsIntoTrip(
  trip: Trip,
  results: ReadonlyArray<PromiseSettledResult<PlaceLookupResult>>,
): { successCount: number; totalCount: number } {
  let successCount = 0;
  let i = 0;
  for (const day of trip.days) {
    for (const stop of day.stops) {
      const r = results[i++];
      if (r && r.status === "fulfilled" && r.value.ok) {
        const d = r.value.data;
        if (d.rating !== undefined) stop.rating = d.rating;
        if (d.reviewCount !== undefined) stop.reviewCount = d.reviewCount;
        if (d.reviewSnippets !== undefined) {
          stop.reviewSnippets = d.reviewSnippets;
        }
        stop.reviewAttributionHtml = d.attributionHtml;
        stop.reviewSourceUrl = d.sourceUrl;
        successCount++;
      }
    }
  }
  return { successCount, totalCount: i };
}
