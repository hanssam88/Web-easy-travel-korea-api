import { timingSafeEqual } from "node:crypto";

/**
 * API key를 secret과 timing-safe 비교한다.
 *
 * 단순 `apiKey === secret`는 V8 string 비교가 prefix mismatch에서 short-circuit하여
 * timing-based key recovery 공격 가능 (production deployment URL 공개 + brute force 결합).
 * `crypto.timingSafeEqual`은 같은 길이 두 Buffer를 상수 시간 비교한다.
 *
 * 길이 mismatch 시 throw하므로 동일 비용을 dummy compare로 소비해 secret 길이도 leak 차단.
 *
 * 위협모델 ref: plan rev.1 R8 (DevOps Automator 리뷰 must-fix M1).
 */
export function checkAuth(apiKey: string | undefined | null): boolean {
  const secret: string | undefined = process.env.API_SECRET_KEY;
  if (!secret || !apiKey) return false;

  const provided = Buffer.from(apiKey, "utf8");
  const expected = Buffer.from(secret, "utf8");
  if (provided.length !== expected.length) {
    timingSafeEqual(expected, expected);
    return false;
  }
  return timingSafeEqual(provided, expected);
}
