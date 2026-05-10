# External Beta Bundle — C1+C2+C4+C5+C7 spec

작성일: 2026-05-10
작성자: 분석 단계 (Plan/Implement는 후속 sprint)
trigger: 외부 베타 (TestFlight 외부 그룹) 진입 invariant closure
관련 spec: `docs/plans/C7-stableId-regex-spec.md` (C7 단독 spec, 본 spec에서 흡수)

---

## 1. 배경

P3.4 follow-up land(`3c95845`) 이후 carry-over **C1~C5+C7 6건**이 외부 베타 진입 invariant 묶음으로 식별. 본 spec은 단일 sprint로 묶어 plan→SDD→land로 진행할 5건(C1·C2·C4·C5·C7)의 결정 lock-in과 변경 범위를 확정한다. **C3는 외부 의존성(Anthropic 콘솔)으로 분리** — 사용자 직접 진행, 본 sprint 코드 변경과 무관.

핸드오프 우선순위 2번 ("외부 베타 묶음 plan (C1~C5+C7)"). 사용자 brainstorming 결정 5건 lock-in (Q1~Q5) 결과를 본 spec에 반영.

---

## 2. Scope / 비스코프

### 2.1. Scope (본 sprint 5건)

| ID | 항목 | 결정 채택안 |
|----|------|------------|
| C1 | currentTrip 위변조 방어 | **검증 생략** (베타 phase risk acceptance, Q3 결정) |
| C2 | mobile API key 모델 | **status quo 유지** (단일 API_KEY, 베타 phase risk acceptance, Q2 결정) |
| C4 | per-day quota | **표준 한도 + IP-based** (gen 50/d, refine 200/d, default 1000/d, sliding window, Q4 결정) |
| C5 | generationToken verify | **wire 추가 + BFF echo + Flutter verify** (Q5 결정) |
| C7 | StopSchema.stableId regex 미러링 | **schemas.ts 1줄 + prompts.ts directive 5 강화 + 테스트** (`docs/plans/C7-stableId-regex-spec.md` spec 흡수) |

### 2.2. 비스코프

- **C3 Anthropic Tier 2 ($100 deposit + 7일 대기)** — Anthropic 콘솔 작업, 사용자 직접 진행. 본 sprint land와 독립.
- **C6 Flutter Mock-only → Remote swap** — 별도 sprint (Flutter `--dart-define=API_BASE_URL=...` env 도입, scaffolding은 P1.5에 land). 외부 베타 진입 시점에 별도 land.
- **HMAC trip signature** — C1 본격 도입 (베타 종료 후 carry-over).
- **User auth (Supabase / Apple Sign-in / device-id JWT)** — C2 본격 도입 (베타 종료 후 carry-over).
- **Apply UI sprint** — C7 invariant 본 spec land로 충족, 후속 sprint 진입 가능.

---

## 3. 결정 lock-in (사용자 brainstorming 5건)

| Q | 결정 | 근거 |
|---|------|------|
| Q1 spec 구조 | 단일 spec (C1+C2+C4+C7+C5) | 외부 베타 invariant 상호 의존 / 단일 PR 추적성 / C3는 외부 의존성으로 자동 분리 |
| Q2 C2 mobile auth | (A) status quo 유지 + 완화 | 베타 phase = TestFlight 외부 그룹(소수 tester) → abuse 우려 낮음 / IP rate limit + injection detection이 1차 방어 / Anthropic Tier 2(C3 외부)가 비용 cap 안전망 |
| Q3 C1 currentTrip | (A) 검증 생략 (베타 한정) | C2 status quo 라인 정합 / 일반 공개 전 HMAC 도입 carry-over / 코드 변경 0 |
| Q4 C4 quota | (A) 표준 한도 + IP | 정상 사용자(gen ~5/d, refine ~30/d) 대비 10배 마진 / minute layer + day layer 직렬 평가 / Upstash Hobby tier(10K cmds/d) 안전 |
| Q5 C5 verify | (A) 포함 | nit 수준이지만 race 가드 layer 보강 / 본 sprint에 묶음 land 효율 |

---

## 4. Architecture

### 4.1. 변경 layer 매트릭스

| 결정 | BFF | Flutter | 코드 영향 (대략) |
|------|-----|---------|----------------|
| C1 | 0 | 0 | 0 — status quo |
| C2 | 0 | 0 | 0 — status quo |
| C4 | `proxy.ts`에 day-window map 추가, minute layer 직렬 평가 | 0 (기존 ApiError.rateLimited 처리 그대로) | BFF +20줄 |
| C5 | `schemas.ts` RefineRequest/Response generationToken 추가, generate-trip/refine-trip route echo back | `models/refine.dart` wire field 추가, `trip_repository_remote.dart` verify, `trip_generation_provider.dart` race 가드 보강 | BFF +10줄 / Flutter +20줄 |
| C7 | `schemas.ts:32` regex 추가, `prompts.ts:11` directive 5 강화 | 0 (BFF 응답 schema에 위임) | BFF +5줄 |

**합계 추정**: BFF +35~40줄 / Flutter +20줄 / 신규 테스트 ~20~25 케이스

### 4.2. Backward compatibility

- BFF가 먼저 land → Flutter 후속 push 가능. **C5 generationToken은 wire optional로 시작**(BFF 강제 검증 안 함, echo만) → Flutter 미배포 상태에서도 BFF 정상 작동. Flutter 배포 후 verify 활성.
- C7 regex는 BFF 자체 schema 검증 → LLM 응답이 regex 위반 시 retry × 1 → 502 fallback. 클라이언트 wire 영향 0.
- C4 day window는 신규 layer만 추가, 기존 minute window 영향 0.

---

## 5. Components (변경 파일 매트릭스)

### 5.1. BFF (`projects/easy-travel-korea-api`)

| 파일 | 변경 사유 | 변경 분량 |
|------|---------|----------|
| `src/proxy.ts` | C4 day-window map 추가, minute+day 직렬 평가 | +20줄 |
| `src/lib/schemas.ts:32` | C7 StopSchema.stableId regex `/^[a-zA-Z0-9_-]+$/` | +1줄 |
| `src/lib/schemas.ts:80~115` | C5 RefineRequestSchema/RefineResponseSchema에 generationToken 필드 (optional → 본 sprint optional 유지) | +4줄 |
| `src/lib/prompts.ts:11` (directive 5) | C7 directive 5 강화 (regex + Hangul → nameKo 명시) | +1줄 |
| `src/app/api/generate-trip/route.ts` | C5 generationToken echo back (request → response 그대로) | +3줄 |
| `src/app/api/refine-trip/route.ts` | C5 generationToken echo back | +3줄 |

### 5.2. Flutter (`projects/easy-travel-korea`)

| 파일 | 변경 사유 | 변경 분량 |
|------|---------|----------|
| `lib/models/refine.dart` (또는 generate response model) | C5 generationToken wire field 추가 | +5줄 |
| `lib/services/trip_repository_remote.dart` | C5 generate-trip 응답 verify (mismatched token discard) | +8줄 |
| `lib/providers/trip_generation_provider.dart` | C5 race 가드 보강 (응답 token != _pendingGenerationToken → 무시) | +5줄 |

---

## 6. Wire schema 변경 (C5)

> **C5 wire 정합성 정리 (Plan rev.1 리뷰 SF-1 반영)**: BFF schema는 zod `.optional()` (parser leniency) — 그러나 Flutter `Trip.fromJson:57` `json['generationToken'] as int`는 **필수 cast**, `trip_repository_remote.dart:22~26`은 **항상 송신**. 즉 비-Flutter 호출자 0인 본 sprint에선 BFF schema optional은 이론적 backward-compat이고 wire는 **de-facto required**. 다음 리뷰어가 "BFF 호출 시 token 생략 가능" 오독 금지.

### 6.1. RefineRequestSchema (BFF schemas.ts:80~96)

```diff
 export const RefineRequestSchema = z
   .object({
     currentTrip: TripSchema,
     userMessage: z.string().min(1).max(500),
     dayIndex: z.number().int().nonnegative(),
     refineToken: z.number().int().nonnegative(),
     focusedStableId: z.string().min(1).max(120).regex(/^[a-zA-Z0-9_-]+$/).optional(),
+    // C5: 클라이언트 측 race 가드 token (P1.5 _pendingGenerationToken). BFF는 echo only.
+    generationToken: z.number().int().nonnegative().optional(),
   })
```

### 6.2. RefineResponseSchema (BFF schemas.ts:107~112)

```diff
 export const RefineResponseSchema = z.object({
   aiReply: z.string().min(1).max(2000),
   hasDiff: z.literal(false),
   refineToken: z.number().int().nonnegative(),
   diffSummary: z.string().min(1).max(280).optional(),
+  // C5: request에서 받은 generationToken을 그대로 echo. Flutter Notifier가 race verify.
+  generationToken: z.number().int().nonnegative().optional(),
 });
```

### 6.3. StopSchema.stableId (BFF schemas.ts:32, C7)

```diff
- stableId: z.string().min(1).max(120),
+ stableId: z.string().min(1).max(120).regex(/^[a-zA-Z0-9_-]+$/),
```

### 6.4. prompts.ts directive 5 (BFF prompts.ts:11, C7)

```diff
- 5. Each "stableId" must be a stable, slug-like identifier (e.g. "gyeongbokgung-palace") so the same place yields the same id across calls.
+ 5. Each "stableId" must match `/^[a-zA-Z0-9_-]+$/` (English alphanumerics, hyphen, underscore only — no spaces, no Korean, no special chars). Use a stable slug like "gyeongbokgung-palace" so the same place yields the same id across calls. Hangul names go in "nameKo".
```

---

## 7. Data flow

### 7.1. C4 per-day quota 직렬 평가

```
request
  → proxy.ts checkAuth (x-api-key timing-safe)
  → minute window check (slidingWindow N/min, 기존)
  → day window check (slidingWindow M/d, 신규)
  → route handler (generate-trip / refine-trip / ...)
```

429 응답 시 `Retry-After`는 두 layer 중 더 가까운 reset 시점을 우선 반환 (minute layer가 먼저 reset되는 게 일반적).

### 7.2. C5 token verify flow

```
Flutter Notifier: _pendingGenerationToken = t1 (P1.5 race 가드 카운터)

Flutter → BFF: generate-trip {quizAnswers, generationToken: t1}
  ↓ BFF: askClaude() / TripSchema 검증 / response build
BFF → Flutter: {trip, generationToken: t1}  ← echo

Flutter Notifier:
  if (response.generationToken != _pendingGenerationToken) {
    discard;  // stale generation 응답 silent 무시
  } else {
    accept;
  }

(refine-trip도 동일 패턴)
```

C5는 **방어 layer 추가** — P1.5 race 가드(`_pendingGenerationToken` 비교)가 이미 작동 중이지만, 응답 자체에 token이 echo되면 wire 단계에서도 검증 가능 (네트워크 reorder 등 edge case 방어).

---

## 8. Error handling

| 시나리오 | BFF 응답 | Flutter 처리 |
|---------|---------|------------|
| 인증 실패 (x-api-key 불일치) | 401 `{error: "Unauthorized"}` | 기존 ApiError.unauthorized |
| 429 minute window | `{error: "Too Many Requests"}` + `Retry-After` | 기존 ApiError.rateLimited |
| 429 day window (신규) | 동일 형식, `Retry-After` = day reset 잔여 | 동일 ApiError.rateLimited (단일 분기) |
| LLM 응답 StopSchema regex 실패 (C7) | retry × 1 → 502 AiUnavailableError | 기존 fallback 메시지 (P3.2 fallback 패턴) |
| C5 generationToken mismatch | (BFF 검증 안 함, echo only) | Flutter Notifier silent discard, 사용자 영향 0 |

---

## 9. Testing (TDD)

| 변경 | 테스트 파일 | 신규 케이스 |
|------|-----------|-----------|
| C4 day window | `src/__tests__/proxy/day-quota.test.ts` (신규) | (a) gen 50/d 누적 51회차 429 / (b) refine 200/d 누적 / (c) default 1000/d / (d) day reset / (e) minute layer + day layer 직렬 동작 (5+) |
| C5 BFF echo (generate-trip) | `src/__tests__/api/generate-trip.test.ts` 보강 | (a) request token 포함 → response echo / (b) request token 생략 → response token 미포함 (≥2) |
| C5 BFF echo (refine-trip) | `src/__tests__/api/refine-trip.test.ts` 보강 | 동일 패턴 (≥2) |
| C5 Flutter verify | `test/services/trip_repository_remote_test.dart` 보강 + provider race | (a) 일치 token accept / (b) mismatch token discard / (c) 응답에 token 없음 → 기존 path (≥3) |
| C7 schema regex | `src/__tests__/lib/schemas.test.ts` "StopSchema" 보강 + `prompts.test.ts` directive 5 | C7 spec §6 명시 (~30줄, 6+ cases) |

**Total 신규 ~18~22 케이스**.

| 레포 | 현재 tests | 본 sprint 후 추정 |
|------|-----------|-----------------|
| BFF (`easy-travel-korea-api`) | 116 | ~133 |
| Flutter (`easy-travel-korea`) | 235 | ~243 |

---

## 10. External dependencies

### 10.1. C3 Anthropic Tier 2 (사용자 직접)

- **사용자 작업**: Anthropic 콘솔에서 $100 deposit + Tier 2 자동 승급 7일 대기.
- **본 sprint와 무관**: 코드 변경 0. 베타 진입 시 RPM/TPM 한도가 Tier 1 → Tier 2로 상향 → abuse + spike 트래픽 안전 마진. 정확 수치는 Anthropic 공식 docs (https://docs.claude.com/en/api/rate-limits) 참조 — 본 spec 작성 시점(2026-05-10) docs 직접 확인 미완료, 사용자 결제 직전에 lock-in 권장 (R5 룰).
- **timeline**: 사용자 결제 시점부터 7일 후 활성. **본 sprint land와 병렬 가능**.

### 10.2. C6 Flutter Remote swap (별도 sprint)

- 외부 베타 진입 시점에 Flutter `main.dart`(production 진입점, `--dart-define=API_BASE_URL=...` + `API_KEY=...`) 활성화 필요.
- 현재 main_dev.dart(mock) 단독 사용. P1.5에 scaffolding 완료, env 주입만 남음.
- **본 sprint 다음 sprint** — 본 spec land 후 별도 plan.

---

## 11. Sprint sequencing

### 11.1. land 순서

1. **본 spec land** (BFF + Flutter 동시 commit, BFF 먼저 push) — backward compatible (generationToken optional).
2. **C3 사용자 진행** — Anthropic 콘솔 결제 (병렬, 7일 대기).
3. **C6 Flutter Remote swap** — 별도 sprint (env 주입 + 통합 테스트).
4. **외부 베타 진입** — TestFlight 외부 그룹 빌드.

### 11.2. PR 단위

- **본 spec 결정**: BFF + Flutter 두 레포에서 각각 단일 commit + push (한 sprint 단위 추적성).
- **순서**: BFF 먼저 push → Vercel 자동 배포 검증 → Flutter push (backward compatible 보장으로 Flutter 미배포 상태에서도 BFF 정상).
- **plan 단계 재검토 가능**: backward compatible 검증을 더 엄격히 하려면 BFF PR → 검증 → Flutter PR 분리 고려.

---

## 12. Risks

### 12.1. R1 우회 검증 (한 세션 다중 피처 룰)

- 본 sprint = **단일 피처** (외부 베타 invariant closure). C1·C2·C4·C5·C7는 모두 같은 진입 게이트 invariant — 분리된 피처가 아님.
- R1 우회 4 조건 충족 의무 없음 (단일 피처 sprint).

### 12.2. R5 환경/docs 점검 (training data 가정 금지) — 완료 사항 + Plan rev.1 SF-2/SF-3 정정

- ⚠️ **Plan rev.1 SF-2 land**: 본 spec 작성 시점(2026-05-10) docs 직접 확인은 다음 출처 참조 carry-over —
  - Upstash @upstash/ratelimit `slidingWindow(N, "1 d")` 지원: `https://upstash.com/docs/oss/sdks/ts/ratelimit/algorithms#sliding-window` (확인 일자 carry-over, plan land 직전 implementer 1회 확인 의무).
  - Anthropic Tier 1/2 RPM/TPM: `https://docs.claude.com/en/api/rate-limits` (carry-over TIER2-docs, 사용자 결제 직전 lock-in).
- ⚠️ **Plan rev.1 SF-3 정정 — Upstash Hobby 10K cmds/d 계산**: `limiter.limit(ip)` 1회 호출은 Upstash Lua script로 **약 3~5 cmds** 사용. 본 sprint는 minute layer + day layer **직렬** 평가 → 한 request당 최대 **~8~10 cmds** (minute pass + day check). aggregate budget = 10K cmds/d ÷ ~8~10 = **~1,000~1,250 req/d aggregate (모든 IP/route 합산)**. 베타 tester N명 × 정상 사용자 ~35회/d = 35N. **N=30명 = 1,050 req/d로 tight margin**. **carry-over: post-deploy 7일 Upstash command 카운트 모니터링 → tight 시 day-only로 단순화 또는 Pay-as-you-go upgrade**.
- ✅ Node.js `crypto` 표준 라이브러리 — C2 status quo 유지로 신규 라이브러리 도입 0.

### 12.3. 베타 종료 후 carry-over (반드시 land)

- C1 본격 — HMAC trip signature 또는 server-side trip 저장 (`TRIP_SIGNATURE_SECRET` env 도입).
- C2 본격 — user auth (Supabase / Apple Sign-in / anonymous device-id JWT).
- C4 강화 — device-id 기반 quota (IP만으로는 NAT 환경 불공정).

---

## 13. Open questions / clarifications

- **C5 wire optional vs required**: 본 spec은 optional로 시작 (backward compatible). Flutter 100% 배포 + 동기화 검증 후 필요 시 required로 강화 carry-over (REC-3 — Trip 객체와 generationToken 모두 required 전환 묶음).
- **C4 day window key prefix**: `rl:gen-trip:day` / `rl:refine-trip:day` / `rl:default:day` 3개 분리 (minute과 다른 prefix).
- **C7 retry × 1**: 현재 `MAX_ZOD_ATTEMPTS=2 = initial 1 + retry 1`. C7 regex 위반 시 동일 retry 정책 — 추가 변경 불필요.
- **REC-1 spread vs wrapper carry-over**: 본 sprint는 spread 패턴 (`{...trip, generationToken: req.generationToken}`) 채택 — wrapper(`{trip, generationToken}`) 도입은 Flutter Trip.fromJson 전체 재작성 + RefineRequest.toWire trip 직렬화 충돌이라 베타 단계 ROI 낮음. **TripSchema에 server-side `generationToken` (예: HMAC chain 일부)이 추가되면 spread 키 충돌 → wrapper 마이그레이션 필요** carry-over.

---

## 14. 본 spec land 후 후속 단계

1. `superpowers:writing-plans` 스킬로 plan 작성 (rev.0 → 리뷰 루프).
2. SDD 실행 (TDD per task + spec compliance + code quality 리뷰).
3. Final 멀티 에이전트 리뷰 (Code Reviewer + Security Engineer).
4. BFF + Flutter commit/push.
5. C3 사용자 진행 + C6 별도 sprint.
6. 외부 베타 진입.

---

**End of spec.**
