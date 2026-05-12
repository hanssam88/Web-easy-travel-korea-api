import { describe, expect, it } from 'vitest';
import {
  isAllowedReviewApexHost,
  kReviewAllowedApexHosts,
} from '@/lib/host-allowlist';

describe('isAllowedReviewApexHost', () => {
  const allowed = ['naver.com', 'kakao.com', 'google.com'] as const;

  it('apex host exact match passes', () => {
    expect(isAllowedReviewApexHost('naver.com', allowed)).toBe(true);
  });

  it('subdomain (apex suffix) passes', () => {
    expect(isAllowedReviewApexHost('m.place.naver.com', allowed)).toBe(true);
    expect(isAllowedReviewApexHost('map.kakao.com', allowed)).toBe(true);
  });

  it('prefix injection fails', () => {
    expect(isAllowedReviewApexHost('naver.com.evil.com', allowed)).toBe(false);
  });

  it('non-allowlist host fails', () => {
    expect(isAllowedReviewApexHost('bit.ly', allowed)).toBe(false);
    expect(isAllowedReviewApexHost('evil.com', allowed)).toBe(false);
  });

  it('empty host or empty allowlist fails-close', () => {
    expect(isAllowedReviewApexHost('', allowed)).toBe(false);
    expect(isAllowedReviewApexHost('naver.com', [])).toBe(false);
  });

  it('kReviewAllowedApexHosts default contains 3 domains', () => {
    expect(kReviewAllowedApexHosts).toEqual(['naver.com', 'kakao.com', 'google.com']);
  });
});
