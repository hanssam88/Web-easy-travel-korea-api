/**
 * Apex domain suffix allowlist for review source URLs.
 *
 * Sprint 6/7 D7: initial 3 domains (naver/kakao/google).
 * Short link domains (naver.me, kko.to, g.co) excluded — redirect target
 * is not URL-verifiable; follow-up sprint.
 *
 * Flutter `lib/utils/host_allowlist.dart` 1:1 mirror.
 * Drift risk: D4 명시 — 양쪽 const 변경 시 cross-repo PR 동시 수정 책임.
 */
export const kReviewAllowedApexHosts = [
  'naver.com',
  'kakao.com',
  'google.com',
] as const;

/**
 * True iff `host` equals or is a subdomain of any apex in `allowed`.
 *
 * Match rule (Flutter D5): `host === apex || host.endsWith('.${apex}')`.
 * `host` MUST already be lowercased by caller (URL.hostname returns
 * lowercase per WHATWG URL spec — but explicit normalize is safer).
 *
 * Examples:
 *   ('naver.com', ['naver.com'])              → true
 *   ('m.place.naver.com', ['naver.com'])      → true (subdomain)
 *   ('naver.com.evil.com', ['naver.com'])     → false (prefix injection)
 *   ('bit.ly', ['naver.com'])                 → false (not in allowlist)
 */
export function isAllowedReviewApexHost(
  host: string,
  allowed: readonly string[] = kReviewAllowedApexHosts,
): boolean {
  if (!host) return false;
  for (const apex of allowed) {
    if (host === apex || host.endsWith(`.${apex}`)) return true;
  }
  return false;
}
