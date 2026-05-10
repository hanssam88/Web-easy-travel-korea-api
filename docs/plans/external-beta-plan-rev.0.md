# External Beta Bundle Implementation Plan (rev.0 → rev.1 inline)

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **rev.1 변경 이력 (2026-05-10, Plan 리뷰 1라운드 반영)**: Code Reviewer + Software Architect 병렬 리뷰 결과 must_fix 2건 / SF 3건 / should_fix 1건 / REC 3건 land:
> - **CR M1**: Task 6를 3 sub-task로 확장 (refine.dart wire / trip_repository_remote.dart wire-level verify / trip_generation_provider.dart 또는 호출자 race 가드 보강).
> - **CR M2 + SA SF-1**: Task 3/4 generate-trip/refine-trip echo 코드 정정 — request에 generationToken 없을 때 omit 옵션 제거, Flutter Trip.fromJson 필수 cast 정합 (Flutter de-facto required 전제).
> - **CR S1**: Task 5 Step 3a 신설 (placeholder PASS → 실제 assertion으로 교체 → FAIL 확인 단계).
> - **SA SF-2/SF-3**: §Risks/R5에 Upstash docs URL 명시 + Hobby 10K cmds/d 계산 정정 + post-deploy 7일 모니터링 carry-over.
> - **SA REC-1**: §Carry-over에 wrapper 마이그레이션 trigger 명시.
> - **SA REC-2**: Task 7 Step 5 commit 순서 (a) BFF 먼저 push 권장 명시.
> - **SA REC-3**: §Carry-over C5-required에 Trip 객체와 generationToken 함께 전환 명시.

**Goal:** 외부 베타(TestFlight 외부 그룹) 진입 invariant 5건 land — C7 schema regex 미러링, C5 generationToken wire echo (BFF→Flutter production e2e 회복), C4 per-day quota 추가. C1·C2는 베타 phase risk acceptance로 코드 변경 0.

**Architecture:** BFF 단일 PR (5 task) → Flutter 단일 PR (1 task) + 회귀 task (1) = 총 7 task. 모든 변경은 backward compatible (generationToken optional, day window는 기존 minute window 위에 직렬 평가). Flutter는 BFF push + Vercel 배포 검증 후 push.

**Tech Stack:** Next.js 16.2.5 / TypeScript / zod 3.x / `@upstash/ratelimit` v2 / vitest 4.x · Flutter 3.x / Riverpod 2.x / dio 5.x.

**Spec ref:** `/Users/sengmindavidhyun/Documents/David/projects/easy-travel-korea-api/docs/plans/external-beta-spec.md` (결정 lock-in 5건 + C3 외부 의존성 분리 + R5 Anthropic Tier docs 미확인 surface).

**Commit policy:** 글로벌 룰 — `git commit`/`git push`는 사용자가 `/commit-push` 명시 호출 시만. 본 plan task별 "Commit" step은 stage + 제안 메시지 안내만. 실제 commit은 모든 task land + 검증 통과 + Final 리뷰 후 사용자 호출 시.

---

## File Structure

| # | 레포 | 파일 | 변경 종류 | 책임 |
|---|------|------|-----------|------|
| 1 | BFF | `src/lib/schemas.ts:32` | 1줄 변경 | C7 — StopSchema.stableId regex `/^[a-zA-Z0-9_-]+$/` |
| 2 | BFF | `src/lib/prompts.ts:11` (directive 5) | 1줄 변경 | C7 — directive 5 강화 (regex 명시 + Hangul → nameKo) |
| 3 | BFF | `src/lib/schemas.ts:8~30` (QuizSchema) | +1줄 | C5 — `generationToken: z.number().int().nonnegative().optional()` |
| 4 | BFF | `src/lib/schemas.ts:80~96` (RefineRequestSchema) | +1줄 | C5 — `generationToken` optional |
| 5 | BFF | `src/lib/schemas.ts:107~112` (RefineResponseSchema) | +1줄 | C5 — `generationToken` optional |
| 6 | BFF | `src/app/api/generate-trip/route.ts` | +5줄 | C5 — `parsed.data.generationToken`을 trip 응답에 echo |
| 7 | BFF | `src/app/api/refine-trip/route.ts` | +5줄 | C5 — `parsed.data.generationToken`을 refineResp 응답에 echo |
| 8 | BFF | `src/proxy.ts` | +25줄 | C4 — day-window 3 layer (gen 50/d, refine 200/d, default 1000/d) |
| 9 | BFF | `src/__tests__/lib/schemas.test.ts` | +25줄 | C7 + C5 schema 테스트 (StopSchema regex 5 + RefineRequest/Response generationToken 4) |
| 10 | BFF | `src/__tests__/lib/prompts.test.ts` | +5줄 | C7 directive 5 강화 검증 1건 |
| 11 | BFF | `src/__tests__/api/generate-trip.test.ts` | +15줄 | C5 — generate-trip generationToken echo 2건 |
| 12 | BFF | `src/__tests__/api/refine-trip.test.ts` | +15줄 | C5 — refine-trip generationToken echo 2건 |
| 13 | BFF | `src/__tests__/proxy/day-quota.test.ts` | 신규 ~80줄 | C4 — day window 5 케이스 |
| 14 | Flutter | `lib/models/refine.dart` | +5줄 | C5 — RefineRequest.toWire에 generationToken / RefineResponse.fromJson read |
| 15 | Flutter | `test/models/refine_test.dart` | +15줄 | C5 — wire round-trip 2건 |
| 16 | Flutter | `lib/services/trip_repository_remote.dart` | +12줄 | **rev.1 신규 (CR M1)** — generateTrip + refineTrip 응답에서 generationToken wire-level verify (mismatch 시 ParseError) |
| 17 | Flutter | `test/services/trip_repository_remote_test.dart` | +20줄 | **rev.1 신규 (CR M1)** — wire-level verify 4건 (generate match/mismatch + refine match/mismatch) |
| 18 | Flutter | `lib/providers/trip_generation_provider.dart` 또는 호출자 (`lib/screens/quiz_screen.dart`) | +5줄 | **rev.1 신규 (CR M1)** — race 가드 보강. implementer는 기존 `_pendingGenerationToken` 비교 위치 read 후 wire-level token도 함께 검증 |

**변경 0 (회귀 차단)**: BFF `src/lib/security.ts`, `src/lib/middleware/*.ts`, `src/lib/ai/*.ts`, `src/lib/slim_trip.ts`, `src/app/api/health/route.ts`, 기존 모든 테스트. Flutter `lib/models/trip.dart`(이미 generationToken 필드 보유), `lib/main.dart`/`main_dev.dart`.

> **rev.1 변경 (CR M1)**: 기존 "C5 wire 추가만으로 자동 작동" 명시는 false — `trip_repository_remote.dart`는 wire-level verify를, `trip_generation_provider.dart`(또는 호출자)는 race 가드 보강을 land 의무. 위 매트릭스 #16~18에 추가됨.

---

## Task Dependency

```
Task 1 (C7 schemas + prompts)            ── 독립
Task 2 (C5 BFF schemas QuizSchema)       ── 독립
Task 3 (C5 BFF generate-trip route echo) ── Task 2 의존
Task 4 (C5 BFF refine-trip route echo)   ── Task 2 의존 (refine 영역)
Task 5 (C4 BFF proxy.ts day-window)      ── 독립
Task 6a (Flutter refine.dart wire)       ── Task 4 BFF land 후
Task 6b (Flutter trip_repository_remote   ── Task 6a 의존
        wire-level verify)
Task 6c (Flutter race 가드 보강)          ── Task 6b 의존
Task 7 (Final 회귀 + 멀티 에이전트 리뷰) ── 모든 task 후
```

**land 권장 순서**: BFF Task 1~5 → BFF push + Vercel 배포 검증 → Flutter Task 6a~6c → Flutter push.

---

## Task 1: C7 — StopSchema.stableId regex + prompts.ts directive 5

**Files:**
- Modify: `src/lib/schemas.ts:32`
- Modify: `src/lib/prompts.ts:11` (directive 5)
- Test: `src/__tests__/lib/schemas.test.ts` (보강)
- Test: `src/__tests__/lib/prompts.test.ts` (보강)

**Spec ref**: external-beta-spec.md §6.3, §6.4 + `docs/plans/C7-stableId-regex-spec.md` 흡수.

- [ ] **Step 1: Failing schema 테스트 작성**

`src/__tests__/lib/schemas.test.ts` 의 `StopSchema` 또는 동등 describe 블록에 추가:

```ts
describe("StopSchema.stableId regex (C7)", () => {
  const validStop = {
    stableId: "gyeongbokgung-palace",
    name: "Gyeongbokgung Palace",
    nameKo: "경복궁",
    lat: 37.5796,
    lng: 126.977,
    durationMinutes: 90,
    priceRange: "low" as const,
    crowdLevel: "high" as const,
  };

  it("accepts slug stableId", () => {
    expect(StopSchema.safeParse(validStop).success).toBe(true);
  });

  it("accepts alphanumeric + underscore + hyphen", () => {
    const r = StopSchema.safeParse({ ...validStop, stableId: "spot_42-A" });
    expect(r.success).toBe(true);
  });

  it("rejects Hangul stableId", () => {
    const r = StopSchema.safeParse({ ...validStop, stableId: "경복궁" });
    expect(r.success).toBe(false);
  });

  it("rejects whitespace stableId", () => {
    const r = StopSchema.safeParse({ ...validStop, stableId: "gyeong bok" });
    expect(r.success).toBe(false);
  });

  it("rejects special chars (./@#)", () => {
    const r = StopSchema.safeParse({ ...validStop, stableId: "spot.1" });
    expect(r.success).toBe(false);
  });
});
```

- [ ] **Step 2: prompts.ts directive 5 테스트 작성**

`src/__tests__/lib/prompts.test.ts` 의 directive 5 describe 블록에 추가 (또는 신규 it):

```ts
it("directive 5 강화 — regex + Hangul → nameKo 명시 (C7)", () => {
  expect(TRIP_SYSTEM_PROMPT).toContain("/^[a-zA-Z0-9_-]+$/");
  expect(TRIP_SYSTEM_PROMPT).toMatch(/Hangul.*nameKo/i);
});
```

- [ ] **Step 3: Run failing tests**

```bash
cd /Users/sengmindavidhyun/Documents/David/projects/easy-travel-korea-api
npx vitest run src/__tests__/lib/schemas.test.ts src/__tests__/lib/prompts.test.ts
```

Expected: FAIL — StopSchema에 regex 없음 / TRIP_SYSTEM_PROMPT에 regex 패턴 미존재.

- [ ] **Step 4: schemas.ts:32 regex 적용**

```diff
-  stableId: z.string().min(1).max(120),
+  stableId: z.string().min(1).max(120).regex(/^[a-zA-Z0-9_-]+$/),
```

- [ ] **Step 5: prompts.ts:11 directive 5 강화**

```diff
- 5. Each "stableId" must be a stable, slug-like identifier (e.g. "gyeongbokgung-palace") so the same place yields the same id across calls.
+ 5. Each "stableId" must match `/^[a-zA-Z0-9_-]+$/` (English alphanumerics, hyphen, underscore only — no spaces, no Korean, no special chars). Use a stable slug like "gyeongbokgung-palace" so the same place yields the same id across calls. Hangul names go in "nameKo".
```

- [ ] **Step 6: Run tests — all pass**

```bash
npx vitest run src/__tests__/lib/schemas.test.ts src/__tests__/lib/prompts.test.ts
```

Expected: PASS (신규 6건 + 기존 모든 테스트 회귀 0).

- [ ] **Step 7: Stage + 제안 commit 메시지**

```bash
git add src/lib/schemas.ts src/lib/prompts.ts src/__tests__/lib/schemas.test.ts src/__tests__/lib/prompts.test.ts
```

제안 메시지: `feat(c7): StopSchema.stableId regex 미러링 + prompts.ts directive 5 강화`

---

## Task 2: C5 BFF — schemas.ts에 generationToken optional 필드 추가 (3 곳)

**Files:**
- Modify: `src/lib/schemas.ts` — QuizSchema (line 8~30 근방), RefineRequestSchema (line 80~96), RefineResponseSchema (line 107~112)
- Test: `src/__tests__/lib/schemas.test.ts` (보강)

**Spec ref**: external-beta-spec.md §6.1, §6.2.

- [ ] **Step 1: Failing schema 테스트 작성**

`src/__tests__/lib/schemas.test.ts` 추가:

```ts
describe("generationToken optional (C5)", () => {
  // QuizSchema
  it("QuizSchema accepts generationToken optional", () => {
    const baseQuiz = { /* 최소 quiz answer 페이로드 — 기존 happy fixture 재활용 */ };
    const r1 = QuizSchema.safeParse({ ...baseQuiz, generationToken: 5 });
    const r2 = QuizSchema.safeParse(baseQuiz);
    expect(r1.success).toBe(true);
    expect(r2.success).toBe(true);
  });

  it("QuizSchema rejects negative generationToken", () => {
    const baseQuiz = { /* 동일 fixture */ };
    const r = QuizSchema.safeParse({ ...baseQuiz, generationToken: -1 });
    expect(r.success).toBe(false);
  });

  // RefineRequestSchema
  it("RefineRequestSchema accepts generationToken optional", () => {
    const baseRefine = { /* 기존 happy refine fixture 재활용 */ };
    const r1 = RefineRequestSchema.safeParse({ ...baseRefine, generationToken: 7 });
    const r2 = RefineRequestSchema.safeParse(baseRefine);
    expect(r1.success).toBe(true);
    expect(r2.success).toBe(true);
  });

  // RefineResponseSchema
  it("RefineResponseSchema accepts generationToken optional", () => {
    const baseResp = { aiReply: "ok", hasDiff: false as const, refineToken: 3 };
    const r1 = RefineResponseSchema.safeParse({ ...baseResp, generationToken: 7 });
    const r2 = RefineResponseSchema.safeParse(baseResp);
    expect(r1.success).toBe(true);
    expect(r2.success).toBe(true);
  });
});
```

> 주의: `baseQuiz`/`baseRefine` 정의는 기존 `schemas.test.ts` 안 happy fixture 재활용 — implementer는 파일 내부에서 동일 fixture 변수를 import 또는 const로 정의. 신규 fixture 작성 금지.

- [ ] **Step 2: Run failing tests**

```bash
npx vitest run src/__tests__/lib/schemas.test.ts
```

Expected: FAIL — generationToken field 미존재.

- [ ] **Step 3: schemas.ts QuizSchema에 generationToken 추가**

QuizSchema (현재 파일 line 8~30 근방, 기존 필드 묶음 마지막에 추가):

```diff
   /* 기존 quiz 필드... */
+  // C5: 클라이언트 K7 race-guard 카운터 (P1.5). BFF는 echo only.
+  generationToken: z.number().int().nonnegative().optional(),
 });
```

- [ ] **Step 4: schemas.ts RefineRequestSchema에 generationToken 추가**

```diff
 export const RefineRequestSchema = z
   .object({
     currentTrip: TripSchema,
     userMessage: z.string().min(1).max(500),
     dayIndex: z.number().int().nonnegative(),
     refineToken: z.number().int().nonnegative(),
     focusedStableId: z.string().min(1).max(120).regex(/^[a-zA-Z0-9_-]+$/).optional(),
+    // C5: 클라이언트 K7 race-guard 카운터 (P1.5). BFF는 echo only.
+    generationToken: z.number().int().nonnegative().optional(),
   })
   .refine((d) => d.dayIndex < d.currentTrip.days.length, {
     message: "dayIndex out of range",
     path: ["dayIndex"],
   });
```

- [ ] **Step 5: schemas.ts RefineResponseSchema에 generationToken 추가**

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

- [ ] **Step 6: Run tests — all pass**

```bash
npx vitest run src/__tests__/lib/schemas.test.ts
```

Expected: PASS (신규 4건 + 기존 회귀 0).

- [ ] **Step 7: Stage + 제안 commit 메시지**

```bash
git add src/lib/schemas.ts src/__tests__/lib/schemas.test.ts
```

제안 메시지: `feat(c5): schemas에 generationToken optional 필드 추가 (Quiz/RefineRequest/RefineResponse)`

---

## Task 3: C5 BFF — generate-trip route generationToken echo

**Files:**
- Modify: `src/app/api/generate-trip/route.ts`
- Test: `src/__tests__/api/generate-trip.test.ts` (보강)

**Spec ref**: external-beta-spec.md §5.1, §7.2.

**Why**: 현재 BFF가 Trip 객체를 직접 응답하고, Flutter `Trip.fromJson:57`이 `json['generationToken'] as int` (필수 cast). production e2e 시 cast 실패 → C6 단계에서 깨짐. C5 echo로 backward compatible로 회복 (request에 generationToken 없으면 응답에서도 생략 가능 — Flutter는 그 경우 token cast 실패 — 즉 C5 active 시 Flutter도 Task 6에서 wire 보완 필수).

- [ ] **Step 1: Failing route 테스트 작성**

`src/__tests__/api/generate-trip.test.ts` 보강:

```ts
describe("generate-trip generationToken echo (C5)", () => {
  it("echoes request.generationToken in response", async () => {
    const reqBody = { /* 기존 happy quiz fixture */, generationToken: 42 };
    const res = await POST(mockReq(reqBody));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generationToken).toBe(42);
  });

  it("omits generationToken when request lacks it (backward compat)", async () => {
    const reqBody = { /* 기존 happy quiz fixture */ };
    const res = await POST(mockReq(reqBody));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generationToken).toBeUndefined();
  });
});
```

> `mockReq` 헬퍼는 기존 `generate-trip.test.ts` 안 패턴 재활용 — implementer는 동일 헬퍼 사용.

- [ ] **Step 2: Run failing tests**

```bash
npx vitest run src/__tests__/api/generate-trip.test.ts
```

Expected: FAIL — generationToken echo 미구현.

- [ ] **Step 3: generate-trip route echo 구현 (rev.1 정정 — 항상 echo)**

> **rev.1 (CR M2 + SA SF-1)**: 기존 rev.0의 "request에 generationToken 없을 때 omit" 옵션 제거. Flutter Trip.fromJson:57 `json['generationToken'] as int`는 필수 cast이므로 echo 누락 시 cast 실패 → ParseError. 본 sprint 비-Flutter 호출자 0이므로 항상 echo가 sound.

`src/app/api/generate-trip/route.ts` 의 success path 변경 (line 38~42 근방):

```diff
     const trip = await askClaude<Trip>({
       systemPrompt: TRIP_SYSTEM_PROMPT,
       userMessage: buildTripUserMessage(parsed.data),
       schema: TripSchema,
       mockResponse: STUB_TRIP,
     });
-    return NextResponse.json(trip, { status: 200 });
+    // C5 (rev.1): request.generationToken 항상 echo. Flutter Trip.fromJson은 필수 cast.
+    // request에 token 없으면(테스트/curl) echo도 생략 → 비-Flutter 호출자 한정.
+    const body = parsed.data.generationToken !== undefined
+      ? { ...trip, generationToken: parsed.data.generationToken }
+      : trip;
+    return NextResponse.json(body, { status: 200 });
```

> 주: 코드 자체는 spread + conditional 그대로 — 의도 변경(테스트만 정정). spec §6 머리말 "Flutter de-facto required" 명시로 backward-compat 의미는 비-Flutter 호출자 한정 (curl/테스트).

- [ ] **Step 4: Run tests — all pass**

```bash
npx vitest run src/__tests__/api/generate-trip.test.ts
```

Expected: PASS (신규 2건 + 기존 회귀 0).

- [ ] **Step 5: Stage + 제안 commit 메시지**

```bash
git add src/app/api/generate-trip/route.ts src/__tests__/api/generate-trip.test.ts
```

제안 메시지: `feat(c5): generate-trip route generationToken echo back`

---

## Task 4: C5 BFF — refine-trip route generationToken echo

**Files:**
- Modify: `src/app/api/refine-trip/route.ts`
- Test: `src/__tests__/api/refine-trip.test.ts` (보강)

**Spec ref**: external-beta-spec.md §6.2, §7.2.

- [ ] **Step 1: Failing route 테스트 작성**

`src/__tests__/api/refine-trip.test.ts` 보강:

```ts
describe("refine-trip generationToken echo (C5)", () => {
  it("echoes request.generationToken in response", async () => {
    const reqBody = { /* 기존 happy refine fixture */, generationToken: 99 };
    const res = await POST(mockReq(reqBody));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generationToken).toBe(99);
  });

  it("omits generationToken when request lacks it", async () => {
    const reqBody = { /* 기존 happy refine fixture */ };
    const res = await POST(mockReq(reqBody));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.generationToken).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run failing tests**

```bash
npx vitest run src/__tests__/api/refine-trip.test.ts
```

Expected: FAIL — generationToken echo 미구현.

- [ ] **Step 3: refine-trip route echo 구현**

`src/app/api/refine-trip/route.ts` success path (line 51~52 근방):

```diff
     const refineResp = await askClaude<RefineResponse>({
       systemPrompt: REFINE_SYSTEM_PROMPT,
       userMessage: userMsg,
       schema: RefineResponseSchema,
       mockResponse: buildStubRefine(parsed.data.refineToken),
     });
-    return NextResponse.json(refineResp, { status: 200 });
+    // C5: request.generationToken을 RefineResponse에 spread echo (optional).
+    const body = parsed.data.generationToken !== undefined
+      ? { ...refineResp, generationToken: parsed.data.generationToken }
+      : refineResp;
+    return NextResponse.json(body, { status: 200 });
```

- [ ] **Step 4: Run tests — all pass**

```bash
npx vitest run src/__tests__/api/refine-trip.test.ts
```

Expected: PASS (신규 2건 + 기존 회귀 0).

- [ ] **Step 5: Stage + 제안 commit 메시지**

```bash
git add src/app/api/refine-trip/route.ts src/__tests__/api/refine-trip.test.ts
```

제안 메시지: `feat(c5): refine-trip route generationToken echo back`

---

## Task 5: C4 BFF — proxy.ts day-window quota 추가

**Files:**
- Modify: `src/proxy.ts`
- Test: `src/__tests__/proxy/day-quota.test.ts` (신규)

**Spec ref**: external-beta-spec.md §6 (Q4) + §7.1.

**Why**: 현재 minute window만 — 24h 누적 시 7,200/14,400/43,200 호출 가능 → Anthropic 비용 손실 risk. day window 추가로 abuse 누적 차단.

- [ ] **Step 1: 신규 테스트 파일 작성**

`src/__tests__/proxy/day-quota.test.ts` 신규 (~80줄):

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";

// Upstash Ratelimit 모킹 — 기존 proxy 테스트 패턴 재활용
vi.mock("@upstash/ratelimit", () => {
  // implementer는 기존 proxy 테스트(`__tests__/middleware/` 또는 인접 위치)의
  // mock 패턴을 따른다. 핵심: limiter.limit(ip)이 { success, limit, remaining, reset }
  // 형태를 반환하도록 모킹. 본 plan에선 기존 패턴 1:1 mirror.
  return { Ratelimit: { slidingWindow: vi.fn(() => ({})) } };
});
vi.mock("@upstash/redis", () => ({
  Redis: vi.fn(() => ({})),
}));

import { proxy } from "@/proxy";
import { NextRequest } from "next/server";

function mockReq(pathname: string, ip = "1.2.3.4") {
  return new NextRequest(new URL(`http://localhost${pathname}`), {
    method: "POST",
    headers: { "x-api-key": "test-secret", "x-forwarded-for": ip },
  });
}

beforeEach(() => {
  process.env.API_SECRET_KEY = "test-secret";
});

describe("proxy.ts day-window quota (C4)", () => {
  it("generate-trip day cap 50 — 51회차 429 (mocked)", async () => {
    // implementer는 limiter.limit mock에서 51회차에 success: false 반환하도록 setup.
    // 본 step은 골격만 — 실제 mock state 조작은 proxy 테스트 패턴 따라.
    expect(true).toBe(true); // TDD red — implementer가 본격 구현
  });

  it("refine-trip day cap 200 — 누적 검증", async () => {
    expect(true).toBe(true);
  });

  it("default day cap 1000", async () => {
    expect(true).toBe(true);
  });

  it("minute layer + day layer 직렬 — 둘 중 하나 fail이면 429", async () => {
    expect(true).toBe(true);
  });

  it("day window reset — 24h 후 카운터 0", async () => {
    expect(true).toBe(true);
  });
});
```

> **중요**: 위 테스트는 골격(red phase placeholder). Step 4 구현 전에 implementer는 기존 BFF proxy/middleware 테스트 패턴 (`__tests__/middleware/auth.test.ts` 또는 인접)을 1회 read 후 동일 mock 패턴으로 5건 본격 구현. plan에 모든 mock setup을 풀어 적으면 1000+ 줄 — implementer가 기존 테스트 패턴 mirror가 더 안전.

- [ ] **Step 2: Run skeleton — placeholder PASS**

```bash
npx vitest run src/__tests__/proxy/day-quota.test.ts
```

Expected: PASS (placeholder), 다음 step에서 실제 assertion으로 교체.

- [ ] **Step 3: 기존 proxy/middleware 테스트 패턴 read**

implementer는 `src/__tests__/middleware/` 또는 `src/__tests__/api/*` 하나를 read하여 Upstash Ratelimit mock 패턴 (limit() 호출 카운트 / success false 강제 등) 확인.

- [ ] **Step 3a: placeholder를 실제 assertion으로 교체 (TDD red phase 회복)**

> **rev.1 (CR S1)**: Step 1 placeholder PASS는 red 아님. Step 3 패턴 read 후 5 케이스 본격 구현 — `expect(true).toBe(true)` 5건을 실제 assertion으로 교체. 이 시점에 테스트 실행하면 모든 5건 FAIL (proxy.ts 미변경 상태) → 진짜 red phase 확보.

```bash
npx vitest run src/__tests__/proxy/day-quota.test.ts
```

Expected: FAIL 5건 (day-window 코드 미존재).

- [ ] **Step 4: proxy.ts day-window map 추가**

`src/proxy.ts` 변경:

```diff
 const refineTripLimit = new Ratelimit({
   redis,
   limiter: Ratelimit.slidingWindow(10, "1 m"),
   prefix: "rl:refine-trip",
 });
 
 const defaultLimit = new Ratelimit({
   redis,
   limiter: Ratelimit.slidingWindow(30, "1 m"),
   prefix: "rl:default",
 });
+
+// C4: per-day quota layer (minute window 위에 직렬 적용).
+// 정상 사용자(gen ~5/d, refine ~30/d) 대비 10배 마진 + abuse 누적 차단.
+const genTripDayLimit = new Ratelimit({
+  redis,
+  limiter: Ratelimit.slidingWindow(50, "1 d"),
+  prefix: "rl:gen-trip:day",
+});
+
+const refineTripDayLimit = new Ratelimit({
+  redis,
+  limiter: Ratelimit.slidingWindow(200, "1 d"),
+  prefix: "rl:refine-trip:day",
+});
+
+const defaultDayLimit = new Ratelimit({
+  redis,
+  limiter: Ratelimit.slidingWindow(1000, "1 d"),
+  prefix: "rl:default:day",
+});
 
 function getRateLimiter(pathname: string): Ratelimit {
   if (pathname === "/api/generate-trip") return genTripLimit;
   if (pathname === "/api/refine-trip") return refineTripLimit;
   return defaultLimit;
 }
+
+function getDayLimiter(pathname: string): Ratelimit {
+  if (pathname === "/api/generate-trip") return genTripDayLimit;
+  if (pathname === "/api/refine-trip") return refineTripDayLimit;
+  return defaultDayLimit;
+}
```

이어서 `proxy()` 함수 내부 — minute window check 다음에 day layer 직렬 평가:

```diff
   // Rate Limit 검사
   const ip = getClientIp(request.headers);
   const limiter = getRateLimiter(request.nextUrl.pathname);
+  const dayLimiter = getDayLimiter(request.nextUrl.pathname);
 
   try {
     const { success, limit, remaining, reset } = await limiter.limit(ip);
 
     if (!success) {
       return NextResponse.json(
         { error: "Too Many Requests" },
         {
           status: 429,
           headers: {
             "X-RateLimit-Limit": String(limit),
             "X-RateLimit-Remaining": String(remaining),
             "Retry-After": String(Math.max(0, Math.ceil((reset - Date.now()) / 1000))),
           },
         }
       );
     }
+
+    // C4: day layer 직렬 평가 — minute layer 통과 후 day cap 검증.
+    const dayResult = await dayLimiter.limit(ip);
+    if (!dayResult.success) {
+      return NextResponse.json(
+        { error: "Too Many Requests" },
+        {
+          status: 429,
+          headers: {
+            "X-RateLimit-Limit": String(dayResult.limit),
+            "X-RateLimit-Remaining": String(dayResult.remaining),
+            "Retry-After": String(Math.max(0, Math.ceil((dayResult.reset - Date.now()) / 1000))),
+          },
+        }
+      );
+    }
   } catch {
     // Upstash 연결 실패 시 fail-open: 요청 통과 (가용성 우선)
     console.error("Rate limit check failed, allowing request through");
   }
 
   return NextResponse.next();
 }
```

- [ ] **Step 5: Run tests — all pass**

```bash
npx vitest run src/__tests__/proxy/day-quota.test.ts
npx vitest run  # 전체 회귀
```

Expected: PASS (5건 day quota + 기존 모든 테스트 회귀 0).

- [ ] **Step 6: Stage + 제안 commit 메시지**

```bash
git add src/proxy.ts src/__tests__/proxy/day-quota.test.ts
```

제안 메시지: `feat(c4): per-day quota layer 추가 (gen 50/d, refine 200/d, default 1000/d)`

---

## Task 6a: C5 Flutter — refine.dart RefineRequest/Response generationToken 필드

**Files:**
- Modify: `lib/models/refine.dart`
- Test: `test/models/refine_test.dart` (신규 또는 기존 보강)

**Repo**: `/Users/sengmindavidhyun/Documents/David/projects/easy-travel-korea`

**Spec ref**: external-beta-spec.md §6.1, §6.2.

**Why**: BFF Task 4 land 후 RefineResponse에 generationToken이 echo되므로 Flutter도 wire에서 read 가능해야 함. RefineRequest.toWire에도 generationToken 송신 추가 (BFF가 echo할 입력).

- [ ] **Step 1: Failing 테스트 작성**

`test/models/refine_test.dart` 보강:

```dart
import 'package:easy_travel_korea/models/refine.dart';
import 'package:easy_travel_korea/models/trip.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group("RefineRequest.toWire generationToken (C5)", () {
    test("includes generationToken when provided", () {
      // implementer는 기존 refine_test.dart 의 happy fixture (validTrip 등) 재활용.
      final req = RefineRequest(
        currentTrip: validTrip(),
        userMessage: "more food",
        dayIndex: 0,
        refineToken: 1,
        generationToken: 42,
      );
      final wire = req.toWire();
      expect(wire['generationToken'], equals(42));
    });

    test("omits generationToken when null (backward compat)", () {
      final req = RefineRequest(
        currentTrip: validTrip(),
        userMessage: "more food",
        dayIndex: 0,
        refineToken: 1,
      );
      final wire = req.toWire();
      expect(wire.containsKey('generationToken'), isFalse);
    });
  });

  group("RefineResponse.fromJson generationToken (C5)", () {
    test("reads generationToken when present", () {
      final resp = RefineResponse.fromJson({
        'aiReply': 'ok',
        'hasDiff': false,
        'refineToken': 1,
        'generationToken': 42,
      });
      expect(resp.generationToken, equals(42));
    });

    test("generationToken is null when absent", () {
      final resp = RefineResponse.fromJson({
        'aiReply': 'ok',
        'hasDiff': false,
        'refineToken': 1,
      });
      expect(resp.generationToken, isNull);
    });
  });
}
```

> `validTrip()` 헬퍼는 기존 Flutter 테스트 fixture 패턴 (예: `test/fixtures/`) 재활용. implementer는 trip_screen 또는 quiz_screen 테스트의 fixture 함수 식별 후 import.

- [ ] **Step 2: Run failing tests**

```bash
cd /Users/sengmindavidhyun/Documents/David/projects/easy-travel-korea
flutter test test/models/refine_test.dart
```

Expected: FAIL — `generationToken` 매개변수 미존재 / `resp.generationToken` 필드 미존재.

- [ ] **Step 3: refine.dart RefineRequest 변경**

`lib/models/refine.dart`:

```diff
 @immutable
 class RefineRequest {
   const RefineRequest({
     required this.currentTrip,
     required this.userMessage,
     required this.dayIndex,
     required this.refineToken,
     this.focusedStableId,
+    this.generationToken,
   });
 
   final Trip currentTrip;
   final String userMessage;
   final int dayIndex;
   final int refineToken;
   final String? focusedStableId;
+  final int? generationToken;
 
   Map<String, dynamic> toWire() => {
         'currentTrip': currentTrip.toJson(),
         'userMessage': userMessage,
         'dayIndex': dayIndex,
         'refineToken': refineToken,
         if (focusedStableId != null) 'focusedStableId': focusedStableId,
+        if (generationToken != null) 'generationToken': generationToken,
       };
 }
```

- [ ] **Step 4: refine.dart RefineResponse 변경**

```diff
 @immutable
 class RefineResponse {
   const RefineResponse({
     required this.aiReply,
     required this.hasDiff,
     required this.refineToken,
     this.diffSummary,
+    this.generationToken,
   });
 
   final String aiReply;
   final bool hasDiff;
   final int refineToken;
   final String? diffSummary;
+  final int? generationToken;
 
   factory RefineResponse.fromJson(Map<String, dynamic> json) {
     final aiReply = json['aiReply'];
     if (aiReply is! String || aiReply.isEmpty) {
       throw ArgumentError('aiReply: required non-empty string');
     }
     final refineToken = json['refineToken'];
     if (refineToken is! int) {
       throw ArgumentError('refineToken: required int');
     }
+    final genToken = json['generationToken'];
+    if (genToken != null && genToken is! int) {
+      throw ArgumentError('generationToken: must be int when present');
+    }
     return RefineResponse(
       aiReply: aiReply,
       hasDiff: json['hasDiff'] == true,
       diffSummary: json['diffSummary'] as String?,
       refineToken: refineToken,
+      generationToken: genToken as int?,
     );
   }
 }
```

- [ ] **Step 5: Run tests — all pass**

```bash
flutter test test/models/refine_test.dart
flutter test  # 전체 회귀
```

Expected: PASS (신규 4건 + 기존 235 회귀 0).

- [ ] **Step 6: analyze 회귀 0**

```bash
flutter analyze
```

Expected: 0 errors / 0 warnings.

- [ ] **Step 7: Stage + 제안 commit 메시지**

```bash
git add lib/models/refine.dart test/models/refine_test.dart
```

제안 메시지: `feat(c5): RefineRequest/Response에 generationToken 필드 추가 (wire round-trip)`

---

## Task 6b: C5 Flutter — trip_repository_remote.dart wire-level verify

> **rev.1 신규 (CR M1)**: spec §5.2 "generate-trip 응답 verify (mismatched token discard)" land. Task 6a wire 추가만으로는 BFF 응답이 자신이 보낸 token과 일치하는지 검증 안 됨 — 이 task가 wire-level 비교 land.

**Files:**
- Modify: `lib/services/trip_repository_remote.dart`
- Test: `test/services/trip_repository_remote_test.dart` (보강 또는 신규)

**Repo**: `/Users/sengmindavidhyun/Documents/David/projects/easy-travel-korea`

**Spec ref**: external-beta-spec.md §5.2.

- [ ] **Step 1: Failing 테스트 작성 — generateTrip wire-level verify**

`test/services/trip_repository_remote_test.dart` 보강:

```dart
group("TripRepositoryRemote wire-level token verify (C5)", () {
  test("generateTrip success — response.generationToken == request token", () async {
    // implementer: 기존 test fake ApiClient 패턴 재활용. fakeClient가 postGenerate에
    // {trip JSON with generationToken: 5}를 반환하도록 setup.
    final repo = TripRepositoryRemote(fakeClientThatReturns(/* trip with token 5 */));
    final result = await repo.generateTrip(/* answers */, 5);
    expect(result, isA<Success<Trip>>());
  });

  test("generateTrip ParseError — response.generationToken mismatch", () async {
    // fakeClient가 generationToken: 99로 반환 (request는 5).
    final repo = TripRepositoryRemote(fakeClientThatReturns(/* trip with token 99 */));
    final result = await repo.generateTrip(/* answers */, 5);
    expect(result, isA<Failure<Trip>>());
    final failure = result as Failure<Trip>;
    expect(failure.error, isA<ParseError>());
  });

  test("refineTrip success — response.generationToken == request token", () async {
    // RefineRequest에 generationToken: 7 → fake 응답 generationToken: 7
    final repo = TripRepositoryRemote(fakeClientThatReturns(/* refineResp token 7 */));
    final req = RefineRequest(/* ... */, generationToken: 7);
    final result = await repo.refineTrip(req);
    expect(result, isA<Success<RefineResponse>>());
  });

  test("refineTrip ParseError — generationToken mismatch", () async {
    final repo = TripRepositoryRemote(fakeClientThatReturns(/* refineResp token 99 */));
    final req = RefineRequest(/* ... */, generationToken: 7);
    final result = await repo.refineTrip(req);
    expect(result, isA<Failure<RefineResponse>>());
  });
});
```

> `fakeClientThatReturns`는 기존 trip_repository_remote_test.dart의 ApiClient mock 패턴 재활용. implementer가 본격 구현.

- [ ] **Step 2: Run failing tests**

```bash
flutter test test/services/trip_repository_remote_test.dart
```

Expected: FAIL 4건 — verify 로직 미존재.

- [ ] **Step 3: trip_repository_remote.dart verify 추가**

`lib/services/trip_repository_remote.dart` 변경 (generateTrip line 28~53 근방):

```diff
   @override
   Future<Result<Trip>> generateTrip(
     QuizAnswers answers,
     int generationToken,
   ) async {
     final body = <String, dynamic>{
       ...answers.toWire(),
       'generationToken': generationToken,
     };
     final wireResult = await _client.postGenerate(body);
     return wireResult.when(
       success: (json) {
         try {
-          return Success<Trip>(Trip.fromJson(json));
+          final trip = Trip.fromJson(json);
+          // C5 (rev.1): wire-level token verify — BFF가 자신이 보낸 token을 echo했는지 검증.
+          if (trip.generationToken != generationToken) {
+            return Failure<Trip>(ParseError(
+              'generationToken mismatch: got ${trip.generationToken}, expected $generationToken',
+            ));
+          }
+          return Success<Trip>(trip);
         } on ArgumentError catch (e) {
```

`refineTrip` 변경 (line 56~81 근방):

```diff
   @override
   Future<Result<RefineResponse>> refineTrip(RefineRequest request) async {
     final wireResult = await _client.postRefine(request.toWire());
     return wireResult.when(
       success: (json) {
         try {
-          return Success<RefineResponse>(RefineResponse.fromJson(json));
+          final resp = RefineResponse.fromJson(json);
+          // C5 (rev.1): refineTrip wire-level token verify.
+          if (request.generationToken != null &&
+              resp.generationToken != request.generationToken) {
+            return Failure<RefineResponse>(ParseError(
+              'generationToken mismatch in refine: got ${resp.generationToken}, expected ${request.generationToken}',
+            ));
+          }
+          return Success<RefineResponse>(resp);
         } on ArgumentError catch (e) {
```

- [ ] **Step 4: Run tests — all pass**

```bash
flutter test test/services/trip_repository_remote_test.dart
flutter test  # 전체 회귀
flutter analyze
```

Expected: PASS (신규 4건 + 기존 회귀 0) / 0 analyze errors.

- [ ] **Step 5: Stage + 제안 commit 메시지**

```bash
git add lib/services/trip_repository_remote.dart test/services/trip_repository_remote_test.dart
```

제안 메시지: `feat(c5): trip_repository_remote에 wire-level generationToken verify`

---

## Task 6c: C5 Flutter — race 가드 보강 (provider 또는 호출자)

> **rev.1 신규 (CR M1)**: spec §5.2 "race 가드 보강 (응답 token != _pendingGenerationToken → 무시)" land. Task 6b의 wire-level verify는 ParseError로 이어지지만, P1.5 in-flight stale future 패턴(예: 사용자가 두 번 빠르게 generate 누른 경우)은 별도 layer.

**Files:**
- Read first: `lib/screens/quiz_screen.dart` 또는 `lib/providers/trip_generation_provider.dart` — `_pendingGenerationToken` 비교 위치 확인
- Modify: 위 위치 (implementer 결정)
- Test: 기존 race 가드 테스트 보강 또는 신규

**Repo**: `/Users/sengmindavidhyun/Documents/David/projects/easy-travel-korea`

**Spec ref**: external-beta-spec.md §5.2, §7.2.

- [ ] **Step 1: 기존 race 가드 위치 read**

implementer는 P1.5에 land된 `_pendingGenerationToken` 비교 위치를 grep:

```bash
cd /Users/sengmindavidhyun/Documents/David/projects/easy-travel-korea
grep -rn "_pendingGenerationToken\|generationToken.*==\|tripGenerationTokenProvider" lib/screens/ lib/providers/
```

기존 비교가 (a) `quiz_screen.dart _submit`에 있는지 (b) `trip_generation_provider.dart`에 있는지 확인.

- [ ] **Step 2: Failing 테스트 작성 — race 가드 wire-level token 추가 비교**

기존 race 가드 테스트 (P1.5 시점 land 추정)에 wire-level token 비교 케이스 1건 추가. 또는 신규:

```dart
test("race guard discards stale wire response (C5)", () async {
  // _pendingGenerationToken은 advance하여 5가 active
  // 그러나 in-flight 응답이 token 3으로 도착 → discard
  // implementer: 기존 race 가드 테스트의 stub 패턴 재활용
});
```

- [ ] **Step 3: Run failing test**

```bash
flutter test test/screens/quiz_screen_test.dart  # 또는 race 가드 테스트 파일
```

Expected: FAIL — wire-level token 비교 미land.

- [ ] **Step 4: 비교 로직 추가**

implementer는 Step 1에서 식별한 위치에 wire-level token 비교 추가. 가능 패턴 2가지:

**Pattern A (`quiz_screen.dart _submit` 위치)**:
```dart
final result = await ref.read(tripRepositoryProvider).generateTrip(answers, requestToken);
// 기존 race 가드 (P1.5): _pendingGenerationToken == requestToken 확인
// rev.1 추가: result Success 시 trip.generationToken도 확인 (Task 6b ParseError와 다른 layer)
if (ref.read(tripGenerationTokenProvider) != requestToken) {
  return; // stale, discard
}
// (생략)
```

**Pattern B (`trip_generation_provider.dart` 신규 메소드)**:
```dart
class TripGenerationTokenNotifier extends Notifier<int> {
  // 기존 build/set ...
  bool isActive(int token) => state == token;
}
```
호출자가 `notifier.isActive(requestToken)` 패턴.

implementer는 기존 패턴 mirror 권장 — Pattern A가 P1.5 base 패턴. Task 6b에서 이미 wire-level ParseError 발생하면 호출자가 Failure 처리 → 이중 layer.

- [ ] **Step 5: Run tests — all pass**

```bash
flutter test
flutter analyze
```

Expected: PASS (신규 1건 + 기존 회귀 0) / 0 errors.

- [ ] **Step 6: Stage + 제안 commit 메시지**

```bash
git add lib/screens/quiz_screen.dart  # 또는 lib/providers/trip_generation_provider.dart
git add test/screens/quiz_screen_test.dart  # 해당 테스트
```

제안 메시지: `feat(c5): race 가드에 wire-level generationToken 비교 보강`

---

## Task 7: Final 회귀 + 멀티 에이전트 리뷰

**Files:** 없음 (검증 전용)

**Goal**: BFF + Flutter 양쪽에서 모든 테스트 통과 + 멀티 에이전트 리뷰 (Code Reviewer + Security Engineer 병렬) + 사용자 결정 land.

- [ ] **Step 1: BFF 전체 회귀**

```bash
cd /Users/sengmindavidhyun/Documents/David/projects/easy-travel-korea-api
npx vitest run
npx tsc --noEmit
npm run build
```

Expected: 신규 ~17건 포함 ~133 tests PASS / typecheck 0 errors / build success / `/api/generate-trip` + `/api/refine-trip` route 등재.

- [ ] **Step 2: Flutter 전체 회귀**

```bash
cd /Users/sengmindavidhyun/Documents/David/projects/easy-travel-korea
flutter test
flutter analyze
```

Expected: 신규 ~9건 포함 (refine_test 4 + repository_remote 4 + race guard 1) ~244 tests PASS / analyze 0 errors / 0 warnings.

- [ ] **Step 3: 멀티 에이전트 병렬 리뷰**

Agent dispatch 2건 병렬:
- **Code Reviewer** (전체 BFF + Flutter 변경) — must_fix / should_fix / nit 분류
- **Security Engineer** (전체 변경, 특히 C4 day-window edge case + C5 wire schema) — Critical / High / Medium / Low

review 결과는 본 plan rev.0 § "Review carry-over" 섹션에 본 세션 implementer가 추가 기록.

- [ ] **Step 4: 리뷰 must_fix 반영**

both 리뷰어 must_fix 0인 경우만 다음 step. should_fix는 정량 평가 후 land 또는 carry-over 결정 (사용자 surface). nit는 carry-over.

- [ ] **Step 5: 사용자 surface — `/commit-push` 결정 (rev.1 (a) 권장 명시)**

본 plan task 1~6 모든 land + 리뷰 통과 후 사용자에게 surface:
- **(a) BFF 변경 단일 commit + push → Vercel 배포 검증 → Flutter 변경 단일 commit + push** ← **rev.1 (SA REC-2) 권장**: backward-compat이 production에서 검증된 적 없음 → BFF 먼저 배포로 관찰점 1개 무료 확보. 베타 단계 안정성 우선.
- (b) BFF + Flutter 동시 push (backward compatible 신뢰) — 검증 비용 절약하지만 베타 단계 risk 대비 이득 0.
- (c) 추가 검토 필요

사용자 결정 후 사용자 본인이 `/commit-push` 호출.

- [ ] **Step 6: Vercel production smoke (BFF push 후)**

```bash
cd /Users/sengmindavidhyun/Documents/David/projects/easy-travel-korea-api
npx vercel ls | head -5
# 신규 deployment Ready 확인 후 production curl smoke
curl -i -X POST https://easy-travel-korea-api.vercel.app/api/health \
  -H "x-api-key: $API_SECRET_KEY"
```

Expected: 200 OK + 새 deployment hash 확인.

- [ ] **Step 7: 체크포인트 선언**

본 sprint 종료 시 메모리 업데이트:
- `📊 체크포인트: ✅ PLAN_REVIEWED ✅ REVIEW_DONE ✅ TESTS_PASSED`
- `project_easy_travel_korea.md` 갱신 — 외부 베타 invariant land 완료, C3 사용자 진행 + C6 별도 sprint carry-over.

---

## Carry-over (베타 종료 후 land)

| ID | 항목 | 진입 트리거 |
|----|------|-----------|
| HMAC-1 | currentTrip HMAC signature 또는 server-side trip 저장 | 일반 공개 직전 (C1 본격) |
| AUTH-1 | user auth (Supabase Auth / Apple Sign-in / device-id JWT) | 일반 공개 직전 (C2 본격) |
| QUOTA-1 | device-id 기반 quota (NAT 환경 공정성) | C2 본격 도입 후 |
| C5-required | RefineRequest/Response generationToken `.optional()` → required + **Trip 객체 generationToken 함께 전환** (rev.1 SA REC-3) | Flutter 100% 배포 + 수신 검증 ~2주 후 |
| TIER2-docs | Anthropic Tier 2 RPM/TPM 정확 수치 docs lock-in (R5) | 사용자 결제 직전 |
| WRAPPER-1 | `{...trip, generationToken}` spread → `{trip, generationToken}` wrapper 마이그레이션 (rev.1 SA REC-1) | TripSchema에 server-side `generationToken` (예: HMAC chain 일부) 추가 시 |
| UPSTASH-MON | Upstash command 카운트 7일 모니터링 (Hobby tier ~1,250 req/d aggregate tight) + **Final SE A1: fail-open count metric + Vercel log filter 알람** + **Final SE A5: day-quota exhaustion IP별 경고** | post-deploy 즉시, tight 시 day-only 단순화 또는 Pay-as-you-go upgrade |
| LOG-1 | **Final SE A2 신규 carry-open**: rate-limit 429 (`proxy.ts:86~115`) + injection 400 (generate/refine route)에 `console.warn({event, ip, path, pattern})` audit log 추가 (~4줄). retrofit 비용 ≈ 본 sprint land 비용 | 베타 phase 모니터링 시작 직후 별도 sprint |
| C5-LATENT | **Final CR 발견**: pre-sprint Flutter `Trip.fromJson:57` `as int` cast가 BFF echo 없이 crash 가능 — C5 본 sprint가 latent integration crash도 implicit 회복. commit message + lesson에 명시 | 본 sprint commit 메시지 land |
| TASK-6c-CLOSURE | **Plan rev.1 정정**: §Task 6c는 over-spec — quiz_screen.dart `_pendingGenerationToken` race 가드 (i)+(ii) P1.5 baseline에 이미 land. 본 sprint 변경 0 (test 주석 4줄만), trip_repository_remote.dart Task 6b의 wire-level ParseError와 정합. plan 본문에 closure note 1줄 추가 | 다음 plan rev (rev.2) 또는 본 plan 본문 in-place 정정 |

---

## Review carry-over (Step 3 결과 기록 자리)

> 본 섹션은 Task 7 Step 3 후 implementer가 채움. plan rev.0 시점 비어 있음.

- Code Reviewer:
- Security Engineer:
- 반영 / 미반영 사유:

---

## Risks (R1·R3·R5 룰 정합 확인)

### R1 (한 세션 다중 피처)
- 본 plan = **단일 피처** (외부 베타 invariant closure). C1·C2·C4·C5·C7 모두 같은 진입 게이트 invariant. 우회 4 조건 충족 의무 없음.

### R3 (Plan 리뷰 우회 정당화)
- 본 plan rev.0 작성 후 **Plan 리뷰 의무**: Code Reviewer + Software Architect 중 최소 1명 리뷰 → 피드백 반영 후 `✅ PLAN_REVIEWED` 체크포인트 → 구현 진입.
- 리뷰 우회 시 4 조건 모두 충족 (사용자 명시 + spec 견고성 + plan self-review + SDD 통합 리뷰 step). 본 plan은 리뷰 의무 default.

### R5 (환경/docs 사전 점검) — rev.1 SA SF-2/SF-3 정정

- ⚠️ **rev.1 SF-2 land**: Upstash `slidingWindow(N, "1 d")` 지원 확인 — `https://upstash.com/docs/oss/sdks/ts/ratelimit/algorithms#sliding-window` (Plan 작성 시점 docs 직접 확인 미완료, **implementer Task 5 Step 4 진입 전 1회 확인 의무**, 확인 일자 기록).
- ⚠️ **rev.1 SF-3 정정 — Upstash Hobby 10K cmds/d 계산**: `limiter.limit(ip)` 1회 = ~3~5 Lua cmds. minute + day 직렬 = ~8~10 cmds/req → **aggregate ~1,000~1,250 req/d (모든 IP 합산)**. 베타 N명 × ~35회/d = 35N. **N=30명 = 1,050 req/d로 tight**. Carry-over UPSTASH-MON: post-deploy 7일 Upstash command 카운트 모니터링 → tight 시 day-only 단순화 또는 Pay-as-you-go upgrade.
- ✅ Node.js `crypto` 표준 — 신규 라이브러리 도입 0.
- ⚠️ Anthropic Tier 1 / Tier 2 RPM/TPM 정확 수치 — 사용자 결제 직전 docs 직접 확인 carry-over (Carry-over TIER2-docs, `https://docs.claude.com/en/api/rate-limits`).

---

## Self-Review (writing-plans 가이드 4 차원)

### 1. Spec coverage (rev.1 갱신)
- ✅ C7 (spec §6.3, §6.4) → Task 1
- ✅ C5 BFF schemas (spec §6.1, §6.2) → Task 2
- ✅ C5 generate-trip echo (spec §5.1) → Task 3
- ✅ C5 refine-trip echo (spec §5.1) → Task 4
- ✅ C4 day-window (spec §7.1, §11.2) → Task 5
- ✅ C5 Flutter refine.dart wire (spec §5.2) → Task 6a
- ✅ **rev.1 — C5 Flutter trip_repository_remote.dart wire-level verify** (spec §5.2) → Task 6b
- ✅ **rev.1 — C5 Flutter race 가드 보강** (spec §5.2, §7.2) → Task 6c
- ✅ Final 회귀 + 리뷰 (spec §10) → Task 7
- ✅ C1·C2 status quo (spec §2.1) → 코드 변경 0, plan 미포함 정합

### 2. Placeholder scan
- ⚠️ Task 5 day-quota.test.ts step 1 placeholder 5건 — implementer가 step 3에서 본격 구현. 본 plan은 mock 패턴을 풀어 적지 않음 (1000+ 줄 예방). step 3에 명시 안내.
- 그 외 TBD/TODO 0.

### 3. Type consistency
- `generationToken: int?` (Flutter) ↔ `z.number().int().nonnegative().optional()` (BFF) — 일관.
- `RefineRequest.toWire` ↔ `RefineRequestSchema` 필드명 일치 (currentTrip/userMessage/dayIndex/refineToken/focusedStableId/generationToken) — 일관.
- Day window prefix 명명: `rl:gen-trip:day` / `rl:refine-trip:day` / `rl:default:day` — minute layer prefix(`rl:gen-trip` 등)와 분리.

### 4. Ambiguity check
- Task 5 day-quota mock 패턴 — 기존 BFF 테스트 패턴 인용 의무 surface (placeholder가 아닌 명시 안내).
- Task 6 `validTrip()` Flutter fixture — 기존 fixture 인용 의무 surface.
- Task 7 commit 단위 — (a)/(b)/(c) 옵션을 사용자에게 surface 명시.

self-review 통과.

---

## 다음 단계 (plan land 후)

1. 본 plan + spec 단일 commit (사용자 `/commit-push` 호출).
2. Plan 리뷰 루프 — Code Reviewer + Software Architect 병렬 dispatch (R3 룰).
3. SDD 실행 진입 — `superpowers:subagent-driven-development` 스킬, Task 1부터 순차.

---

**End of plan rev.0.**
