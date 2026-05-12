# BFF Host Allowlist Mirror — Design Spec (rev.1)

## 변경 이력

| Rev | 일자 | 변경 |
|-----|------|------|
| rev.1 | 2026-05-13 | 초안 — Flutter Sprint 6 host allowlist `cb8a3af` 정합 BFF zod 미러. D1-D4 lock-in 4건 명시. |

## 1. 배경

Flutter Sprint 6 (`cb8a3af`, 2026-05-13 land) — review 계열 URL 필드(`Stop.reviewSourceUrl` + `ReviewSnippet.sourceUrl`)에 apex domain suffix host allowlist 2nd-layer 방어 도입. 위반 시 silent drop + `SecurityLogger.captureHostBlocked`.

본 sprint(Sprint 7) — Flutter Sprint 6의 BFF zod 미러. defense-in-depth 양쪽 layer 보완 (BFF zod transform = Layer 1, Flutter Sprint 6 allowlist = Layer 2).

**Sprint 5 follow-up #3 BFF Sentry 통합과 분리** — BFF Sentry 미설치 상태 유지, 본 sprint는 `console.warn` 최소 기록만.

## 2. 목표

- BFF zod schema의 review URL 필드 2개에 host allowlist transform 추가
- 위반 시 zod transform이 `undefined`로 silent drop → AI/Naver 응답 일부 invalid URL 1건이 trip 전체 실패로 번지지 않음
- Flutter `host_allowlist.dart` 1:1 mirror 모듈 신규 (`src/lib/host-allowlist.ts`)
- 양쪽 layer가 byte-identical 매칭 규칙 유지 (`host === apex || host.endsWith('.${apex}')`)

## 3. 비목표 (scope-out)

- `photoUrl` host allowlist — Flutter D1 lock-in과 동일하게 photoUrl 제외. image URL은 별도 threat profile (CSP + image-decoder hardening 우선)
- BFF Sentry 통합 — Sprint 5 follow-up #3로 분리
- IDN punycode 지원 — Flutter N5 carry, fail-secure over-block 방향
- 단축 도메인 redirect resolver — Sprint 6 follow-up #1으로 분리
- 도메인 list shared config — drift risk acceptable (D7 lock-in 3 도메인 변경 빈도 0에 가까움)
- RefineResponse chain — Flutter Sprint 5 follow-up #11 carry, RefineResponse가 Stop/ReviewSnippet 보유 시점에 진입

## 4. 결정 lock-in

| # | 결정 | 값 | 근거 |
|---|------|----|----|
| D1 | 실패 정책 (host allowlist 위반 한정) | silent drop (zod transform → undefined) | Flutter Sprint 6 mirror, AI/Naver 일부 invalid URL이 trip 전체 fail 회피. **scheme/whitespace fail은 Sprint 4 regex가 ZodError reject 유지(변경 0) — dual behavior 의도됨** |
| D2 | 모듈 구조 | 별도 utility `src/lib/host-allowlist.ts` + 신규 test 파일 | Flutter `host_allowlist.dart` 1:1 mirror, 미래 BFF Sentry 통합 시 재사용 |
| D3 | 모니터링 | `console.warn('[host-allowlist] blocked: ${host}')` 1줄 | Vercel function logs에 남기기 — 운영 시 계수 조회 가능. structured logger 도입 X (YAGNI) |
| D4 | 도메인 sync | 각 레포 독립 const (Flutter + BFF) | D7 lock-in 3 도메인 고정, drift risk 실질 0. 변경 시 PR cross-repo 동시 수정 책임 |

## 5. 아키텍처

```
src/
├── lib/
│   ├── host-allowlist.ts          (신규 — Flutter mirror)
│   │   ├── kReviewAllowedApexHosts = ['naver.com', 'kakao.com', 'google.com'] as const
│   │   └── isAllowedReviewApexHost(host, allowed?): boolean
│   │
│   └── schemas.ts                 (수정 — transform chain 추가)
│       ├── ReviewSnippetSchema.sourceUrl       (L38 — transform 추가)
│       ├── StopSchema.photoUrl                 (L62 — 변경 0)  ← D1
│       └── StopSchema.reviewSourceUrl          (L70 — transform 추가)
│
└── __tests__/lib/
    ├── host-allowlist.test.ts     (신규 — 6 case Flutter mirror)
    └── schemas.test.ts            (수정 — ~7 threat vector case 추가)
```

## 6. T5 Threat Model 미러

Flutter Sprint 6 spec §5.1의 7-vector 동일 적용:

| # | Vector | 차단 layer | BFF test 위치 |
|---|--------|-----------|-------------|
| 1 | Prefix injection (`naver.com.evil.com`) | host-allowlist.ts apex suffix match | schemas.test.ts |
| 2 | Userinfo confusion (`naver.com:443@evil.com`) | `new URL(val).hostname` strip | schemas.test.ts |
| 3 | Embedded redirect (`evil.com/?ref=naver.com`) | hostname=`evil.com` 차단 | schemas.test.ts |
| 4 | Case-mixed (`NAVER.COM`) | `.toLowerCase()` 정규화 | schemas.test.ts |
| 5 | Percent-encoded (`%65vil.com`) | Node `URL` normalization (Dart Uri와 동등) | schemas.test.ts |
| 6 | HTTP downgrade (`http://naver.com`) | Sprint 4 `regex(/^https:\/\//, ...)` 1차 차단 (변경 0) | 기존 test 유지 |
| 7 | Whitespace/control (`https:// evil`, ZWSP) | Sprint 4 `regex(/[^\s​‌‍﻿]/, ...)` 1차 차단 (변경 0) | 기존 test 유지 |

## 7. 위험 매트릭스

| ID | 위험 | 대응 |
|----|------|------|
| W1 | zod chain 순서 오류 — `.transform()` 위치가 `.optional()` 앞이어야 type inference 정확 | spec §8 코드 블록에 명시, plan에 코드 블록 그대로, schemas.test.ts에서 type assertion |
| W2 | `new URL()` parse fail (regex 통과했지만 비정상 URL) | transform 내 try/catch — fail 시 undefined 반환 (defensive silent drop) |
| W3 | `console.warn` Vercel quota / spam | host_blocked 빈도 매우 낮음 예상 (apex allowlist 3 도메인 통과는 정상). spam 발생 시 Sprint 5 dedup 패턴 BFF로 port (follow-up #3 BFF Sentry 통합에서 자연 흡수) |
| W4 | drift — Flutter와 BFF 도메인 list 불일치 | D7 3 도메인 고정 + D4 명시. 변경 빈도 0. 변경 시 PR review 시점 catch |
| W5 | 회귀 — Sprint 4 zod regex 동작 변경 | 기존 chain에 `.transform()` 추가만, regex/max/url 본문 변경 0 |
| W6 | RefineResponse chain 진입 (현재 없음) | 본 sprint scope-out. Flutter Sprint 5 follow-up #11 land 시 동시 진행 |

## 8. zod transform 패턴 (구현 디테일)

기존 (L38, L70 동일 패턴):
```ts
sourceUrl: z.string()
  .url()
  .regex(/^https:\/\/[^\s​‌‍﻿]+$/, "https only, no whitespace")
  .max(2048)
  .optional(),
```

신규 (sourceUrl + reviewSourceUrl 둘 다):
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

**중요**: `.optional()`이 반드시 `.transform()` **뒤**. 그렇지 않으면 type inference가 `string`이 되어 `undefined` 반환 시 zod 타입 충돌.

**`new URL()` import 불필요** — Node 18+ 글로벌 노출. Vercel runtime 호환.

## 9. 테스트 전략

### 9.1 host-allowlist.test.ts (신규, 6 case)

Flutter `host_allowlist_test.dart` 1:1 mirror:
1. apex exact match (naver.com)
2. subdomain (m.place.naver.com, map.kakao.com)
3. prefix injection (naver.com.evil.com → false)
4. non-allowlist (bit.ly, evil.com → false)
5. empty allowlist fails-close
6. kReviewAllowedApexHosts contains 3 domains

### 9.2 schemas.test.ts (기존 파일 수정, ~7 case 추가)

기존 test 보존 + Sprint 7 group 신규 append:

- **positive (3)**: naver.com / m.place.naver.com pass-through / maps.google.com
- **negative host (4)**: prefix injection / userinfo / embedded redirect / bit.ly → transform return undefined
- **scheme regression (1)**: `http://naver.com` → Sprint 4 `.regex()` 단계에서 zod parse fail → `ZodError` throw (transform 도달 X, silent drop 아님). `expect(() => StopSchema.parse(...)).toThrow()` 패턴.

각 test에서 `StopSchema.parse(...)` 또는 `ReviewSnippetSchema.parse(...)` 호출, 결과 객체의 `sourceUrl`/`reviewSourceUrl`이 `undefined` 또는 원본 string인지 검증.

### 9.3 회귀 baseline

- 192 PASS 유지 (기존 test 변경 0)
- 신규 ~13 case = 6 + 7
- 목표: ~205 PASS

## 10. Commit 전략

3 atomic commits:
1. `feat(security): host allowlist utility + apex suffix match (Sprint 7 mirror)` — host-allowlist.ts + test 신규
2. `feat(security): wire host allowlist into Stop/ReviewSnippet zod schemas` — schemas.ts transform + schemas.test.ts case 추가
3. `docs(security): Sprint 7 BFF host allowlist mirror spec + plan` — 본 spec + plan 파일 land

## 11. Follow-up

본 sprint 진행 중 발견하는 항목 등재:
- (예상) BFF Sentry 통합 시 `console.warn` → `Sentry.captureMessage` 교체 (Sprint 5 follow-up #3)
- (예상) shared allowlist config — drift 발생 시 재평가 (현재 YAGNI)
- (예상) RefineResponse chain — Flutter Sprint 5 follow-up #11 land 시 BFF refine schema에도 transform 추가
