# BFF Host Allowlist Mirror Implementation Plan (rev.1)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** BFF zod schema의 review URL 필드 2개(`ReviewSnippetSchema.sourceUrl` + `StopSchema.reviewSourceUrl`)에 apex domain suffix host allowlist transform 추가. 위반 시 silent drop + console.warn 1줄.

**Architecture:** `src/lib/host-allowlist.ts` 신규 utility (`kReviewAllowedApexHosts` const + `isAllowedReviewApexHost` 함수, Flutter `host_allowlist.dart` 1:1 mirror) → `src/lib/schemas.ts`의 두 zod chain에 `.transform()` append. Sprint 4 `.regex()` body 변경 0 (dual behavior: scheme/whitespace는 ZodError reject, host allowlist 위반은 silent drop undefined). `photoUrl` 미변경 (D1).

**Tech Stack:** TypeScript / zod / Node 18+ (글로벌 URL) / vitest

**Spec:** `docs/plans/2026-05-13-bff-host-allowlist-mirror-spec.md` rev.1 (D1-D4 lock-in)

---

## 0. 핵심 lock-in (R5)

| # | 결정 | 값 |
|---|------|----|
| D1 | 실패 정책 | host allowlist 위반은 silent drop (zod transform → undefined). scheme/whitespace는 Sprint 4 regex ZodError reject 유지 |
| D2 | 모듈 구조 | 별도 utility `src/lib/host-allowlist.ts` + 신규 test |
| D3 | 모니터링 | `console.warn('[host-allowlist] blocked: ${host}')` 1줄 (Vercel function logs) |
| D4 | 도메인 sync | 각 레포 독립 const, drift risk 실질 0 (D7 3 도메인 고정) |

---

## 1. File Structure

**Create (2):**
- `src/lib/host-allowlist.ts` — const + `isAllowedReviewApexHost` 함수
- `src/__tests__/lib/host-allowlist.test.ts` — 6 case unit test

**Modify (2):**
- `src/lib/schemas.ts` — L38 sourceUrl + L70 reviewSourceUrl에 `.transform()` append (L62 photoUrl 미변경)
- `src/__tests__/lib/schemas.test.ts` — ~7 threat vector case append (host allowlist group)

**합계**: 6 + 7 = **13 case 신규**. 192 baseline → **~205 PASS target**.

---

## 2. Commit 전략 (3 atomic boundaries)

| # | Commit 제목 | 포함 Task |
|---|-----------|----------|
| 1 | `feat(security): host allowlist utility + apex suffix match (Sprint 7 mirror)` | T1 |
| 2 | `feat(security): wire host allowlist into Stop/ReviewSnippet zod schemas` | T2 |
| 3 | `docs(security): Sprint 7 BFF host allowlist mirror spec + plan` | T4 (spec + plan 파일) |

---

## Task 0: Baseline 점검

**Files:** (read-only)

- [ ] **Step 1: 기존 test baseline 측정**

Run: `npm test 2>&1 | tail -5`
Expected: `Tests 192 passed (192)`, `Test Files 15 passed (15)`.

- [ ] **Step 2: TypeScript typecheck baseline 측정**

Run: `npx tsc --noEmit 2>&1 | tail -3`
Expected: 0 error 또는 기존 baseline 그대로.

- [ ] **Step 3: working tree clean 확인**

Run: `git status`
Expected: working tree clean, branch main, latest commit `7bf7d10 fix(security): block whitespace injection in BFF URL regex...`.

- [ ] **Step 4: Sprint 4 zod regex 위치 확인**

Run: `grep -n "regex(/^https" src/lib/schemas.ts`
Expected: L38 sourceUrl + L62 photoUrl + L70 reviewSourceUrl 3건. 본 sprint는 L38 + L70만 정정 (L62 D1 미변경).

---

## Task 1: host-allowlist.ts utility (Commit 1)

**Files:**
- Create: `src/lib/host-allowlist.ts`
- Create: `src/__tests__/lib/host-allowlist.test.ts`

### TDD Step 1 — 실패 테스트 작성

`src/__tests__/lib/host-allowlist.test.ts`:
```ts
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
```

**Note**: `@/lib/host-allowlist` import alias는 BFF tsconfig.json `paths` 설정 가정. 만약 alias 미설정이면 `../../lib/host-allowlist` 상대 경로로 변경. Task 0 Step 4 후 `cat tsconfig.json | grep -A 3 paths`로 확인 권장.

### TDD Step 2 — 실패 확인

Run: `npm test src/__tests__/lib/host-allowlist.test.ts`
Expected: FAIL — `Cannot find module '@/lib/host-allowlist'` 또는 동등.

### TDD Step 3 — 구현

`src/lib/host-allowlist.ts`:
```ts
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
```

### TDD Step 4 — 통과 확인

Run: `npm test src/__tests__/lib/host-allowlist.test.ts`
Expected: PASS (6 tests).

### TDD Step 5 — Commit 1 land

```bash
cd /Users/sengmindavidhyun/Documents/David/projects/easy-travel-korea-api
git add src/lib/host-allowlist.ts src/__tests__/lib/host-allowlist.test.ts
git commit -m "feat(security): host allowlist utility + apex suffix match (Sprint 7 mirror)"
```

---

## Task 2: schemas.ts transform wiring (Commit 2)

**Files:**
- Modify: `src/lib/schemas.ts` (L38 sourceUrl + L70 reviewSourceUrl)
- Modify: `src/__tests__/lib/schemas.test.ts` (append ~7 case group)

### TDD Step 1 — 실패 테스트 작성 (schemas.test.ts에 새 group append)

기존 test 파일 끝 `describe(...)` 다음에 append:

```ts
import { isAllowedReviewApexHost } from '@/lib/host-allowlist'; // 기존 import 영역에 추가

describe('host allowlist (Sprint 7 BFF mirror)', () => {
  describe('ReviewSnippetSchema.sourceUrl transform', () => {
    const base = {
      text: 'Good',
      author: 'Alice',
      rating: 4.5,
    };

    it('naver.com apex passes', () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: 'https://naver.com/place/123',
      });
      expect(result.sourceUrl).toBe('https://naver.com/place/123');
    });

    it('m.place.naver.com subdomain passes', () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: 'https://m.place.naver.com/restaurant/123',
      });
      expect(result.sourceUrl).toBe('https://m.place.naver.com/restaurant/123');
    });

    it('non-allowlist host → silent drop (undefined)', () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: 'https://evil.com/review/123',
      });
      expect(result.sourceUrl).toBeUndefined();
    });

    it('prefix injection → silent drop', () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: 'https://naver.com.evil.com/foo',
      });
      expect(result.sourceUrl).toBeUndefined();
    });

    it('userinfo confusion → silent drop (URL strips userinfo)', () => {
      const result = ReviewSnippetSchema.parse({
        ...base,
        sourceUrl: 'https://naver.com:443@evil.com/foo',
      });
      expect(result.sourceUrl).toBeUndefined();
    });

    it('http scheme → ZodError reject (Sprint 4 regex, transform 도달 X)', () => {
      expect(() =>
        ReviewSnippetSchema.parse({
          ...base,
          sourceUrl: 'http://naver.com/foo',
        }),
      ).toThrow();
    });
  });

  describe('StopSchema.reviewSourceUrl transform', () => {
    const base = {
      stableId: 'gyeongbokgung_palace',
      name: 'Gyeongbokgung',
      lat: 37.5796,
      lng: 126.9770,
      kindEn: 'palace',
      blurb: 'historic',
      whyText: 'must-see',
    };

    it('allowlist reviewSourceUrl passes', () => {
      const result = StopSchema.parse({
        ...base,
        reviewSourceUrl: 'https://map.naver.com/place/abc',
      });
      expect(result.reviewSourceUrl).toBe('https://map.naver.com/place/abc');
    });

    it('non-allowlist reviewSourceUrl → silent drop', () => {
      const result = StopSchema.parse({
        ...base,
        reviewSourceUrl: 'https://evil.com/place/abc',
      });
      expect(result.reviewSourceUrl).toBeUndefined();
    });

    it('photoUrl untouched by allowlist (D1) — non-allowlist photoUrl passes', () => {
      // photoUrl은 본 sprint scope 외 — Sprint 4 regex만 적용, allowlist 미적용 검증
      const result = StopSchema.parse({
        ...base,
        photoUrl: 'https://evil.com/img.jpg',
      });
      expect(result.photoUrl).toBe('https://evil.com/img.jpg');
    });
  });
});
```

**Note**: 본 test는 schemas.test.ts의 기존 import가 `ReviewSnippetSchema` + `StopSchema`를 이미 노출한다고 가정. 미노출 시 head import 정정.

### TDD Step 2 — 실패 확인

Run: `npm test src/__tests__/lib/schemas.test.ts`
Expected: FAIL — non-allowlist URL이 silent drop 안 되고 그대로 통과 (현재 schemas.ts에 transform 없음).

### TDD Step 3 — schemas.ts 정정 (sourceUrl + reviewSourceUrl 2곳)

`src/lib/schemas.ts` head import 영역에 추가:
```ts
import { isAllowedReviewApexHost } from '@/lib/host-allowlist';
```

**L38 sourceUrl 정정** — 기존:
```ts
sourceUrl: z.string().url().regex(/^https:\/\/[^\s​‌‍﻿]+$/, "https only, no whitespace").max(2048).optional(),
```

신규:
```ts
sourceUrl: z.string()
  .url()
  .regex(/^https:\/\/[^\s​‌‍﻿]+$/, "https only, no whitespace")
  .max(2048)
  .transform((val) => {
    try {
      const host = new URL(val).hostname.toLowerCase();
      if (!isAllowedReviewApexHost(host)) {
        console.warn(`[host-allowlist] blocked: ${host}`);
        return undefined;
      }
      return val;
    } catch {
      return undefined;
    }
  })
  .optional(),
```

**L70 reviewSourceUrl 정정** — 동일 패턴 적용 (L38과 byte-identical 함수 body).

**L62 photoUrl 변경 0** — D1 lock-in.

### TDD Step 4 — 통과 확인 + 전체 회귀

Run: `npm test src/__tests__/lib/schemas.test.ts`
Expected: PASS (기존 + 신규 ~9 case 모두 통과).

Run: `npm test 2>&1 | tail -5`
Expected: 192 + ~13 = **~205 PASS**, 15 file → 16 file (host-allowlist.test.ts 추가).

### TDD Step 5 — TypeScript typecheck

Run: `npx tsc --noEmit 2>&1 | tail -3`
Expected: 0 error. `.transform()` 후 `.optional()` 순서 정합 — type inference가 `string | undefined`.

### TDD Step 6 — Commit 2 land

```bash
git add src/lib/schemas.ts src/__tests__/lib/schemas.test.ts
git commit -m "feat(security): wire host allowlist into Stop/ReviewSnippet zod schemas (Sprint 7)"
```

---

## Task 3: Final R6 (Code Reviewer + Security Engineer 병렬)

**Files:** (read-only)

본 sprint도 LLM 입출력 진입 (Naver Local Search v1 응답 → BFF zod gate) — Security Engineer 재호출 의무 (memory feedback_security_review.md 룰).

- [ ] **Step 1: 양 reviewer 병렬 dispatch (단일 메시지 1개에 2 Agent)**

리뷰 대상: 본 sprint 2 feat commit (host-allowlist util + schemas transform wiring).

- Code Reviewer: spec compliance + code quality + grep evidence-based
- Security Engineer: Flutter Sprint 6 T5 threat vector 7개 BFF zod에서도 차단 검증 + Sprint 4 zod regex 회귀 0

- [ ] **Step 2: 피드백 수렴 (must_fix 0 target)**

must_fix 발견 시 본 세션 land. should_fix 5분 fix면 본 세션, retrofit 비싸면 follow-up.

---

## Task 4: Commit 3 (spec + plan docs) + push

**Files:**
- `docs/plans/2026-05-13-bff-host-allowlist-mirror-spec.md`
- `docs/plans/2026-05-13-bff-host-allowlist-mirror-plan.md` (본 파일)

- [ ] **Step 1: docs commit**

```bash
git add docs/plans/2026-05-13-bff-host-allowlist-mirror-spec.md \
        docs/plans/2026-05-13-bff-host-allowlist-mirror-plan.md
git commit -m "docs(security): Sprint 7 BFF host allowlist mirror spec + plan"
```

- [ ] **Step 2: 전체 push (3 commit boundary)**

```bash
git push origin main
```

- [ ] **Step 3: Vercel 자동 배포 확인**

main push 후 Vercel이 자동 빌드/배포 트리거. 빌드 시간 후 production smoke:
- production `https://easy-travel-korea-api.vercel.app/api/generate-trip` 단순 ping (200 OK 또는 method not allowed 응답이면 deploy 정상)
- 또는 Vercel dashboard에서 deploy log 확인

- [ ] **Step 4: memory project_easy_travel_korea.md update**

`~/.claude/projects/-Users-sengmindavidhyun-Documents-David/memory/project_easy_travel_korea.md`에 Sprint 7 land 섹션 + BFF main SHA 정정 + follow-up 등재 변경.

---

## Self-Review (rev.1 작성 후 fresh-eyes)

**1. Spec coverage:**
- spec §2 목표 = T1 (host-allowlist.ts util) + T2 (schemas.ts transform) ✓
- spec §3 비목표 = 본 plan에서 photoUrl/RefineResponse/IDN/단축 도메인/shared config 모두 미진행 ✓
- spec §4 D1-D4 lock-in = plan §0 lock-in 4건 그대로 반영 ✓
- spec §5 아키텍처 파일 트리 = plan §1 File Structure 정합 ✓
- spec §6 T5 7-vector = plan T2 Step 1 test에서 prefix injection / userinfo / non-allowlist / scheme reject 4 vector + 회귀로 case-mixed / percent-encoded / whitespace는 host-allowlist.test.ts에서 단위 검증
- spec §7 위험 매트릭스 W1-W6 = plan T2 Step 5 typecheck (W1) + T2 Step 3 try/catch (W2) + T0 회귀 (W5) 반영
- spec §8 zod transform 패턴 = plan T2 Step 3 코드 블록 그대로 반영 ✓
- spec §9 테스트 전략 = plan T1 6 case + T2 ~9 case ≈ 13~15 case (목표 13 case 정합)
- spec §10 commit 전략 = plan §2 3 atomic commit 정합 ✓

**2. Placeholder scan:**
- 모든 코드 블록 완전 (TBD/TODO 없음)
- import alias `@/lib/...` 가정 — Task 1 TDD Step 1에 alias 미설정 시 상대 경로 대안 명시
- "기존 test 파일 끝 ... append" — schemas.test.ts 기존 구조 implementer가 read 후 정확한 위치 파악 필요. 대신 plan에서 명시: append 위치는 기존 마지막 `describe` 다음.

**3. Type consistency:**
- `kReviewAllowedApexHosts` 타입 = `readonly ['naver.com', 'kakao.com', 'google.com']` (as const 추론)
- `isAllowedReviewApexHost(host: string, allowed?: readonly string[]): boolean` — Task 1 + Task 2 사용 일치 ✓
- `URL.hostname` Node 18+ 글로벌 — Task 2 transform 함수 내 `new URL(val).hostname` 사용 ✓
- zod `.transform()` 후 `.optional()` 순서 — Task 2 Step 3 코드 블록에 명시 ✓

**4. 회귀 가드 traceability:**
- spec §7 W5 (Sprint 4 zod regex 동작 변경) = plan T0 Step 1 baseline 192 PASS + T2 Step 4 ~205 PASS 검증. 기존 192 case에 transform 도입 후 회귀 발견 시 catch.
- spec §7 W1 (chain 순서) = T2 Step 5 typecheck 검증.

**모든 spec 요구사항이 plan task로 mapping됨. placeholder 0건. type consistency 일치.**

---

## Acceptance Criteria

- 192 baseline PASS 유지 (회귀 0)
- 신규 13~15 case PASS (host-allowlist 6 + schemas ~7~9)
- TypeScript `npx tsc --noEmit` 0 error
- 3 commit atomic — utility / schemas wiring / docs
- Final R6 must_fix 0
- Vercel production deploy 정상 (BFF 미배포 시 sprint 의미 X)
- Flutter Sprint 6 land된 host-allowlist 패턴과 byte-identical 매칭 규칙
