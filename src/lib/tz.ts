/**
 * Asia/Seoul (KST) date in YYYY-MM-DD format. Single source of truth for
 * day-seed rotation (spec §4.2, §6 위험 매트릭스 KST 단일 통일).
 *
 * Uses `en-CA` locale because it formats as "YYYY-MM-DD" by default —
 * the only major locale that does so. This is a known idiom for ISO date
 * via Intl.DateTimeFormat.
 */
export function getKstDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
