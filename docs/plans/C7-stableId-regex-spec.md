# C7 — StopSchema.stableId regex 미러링 spec

작성일: 2026-05-10
작성자: 분석 단계 (Plan/Implement는 별 sprint)
trigger: 외부 베타 진입 묶음 (C1~C5+C7) 또는 Apply UI sprint 직전.

---

## 1. 배경

F1 sprint(`19e5c06 fix(schemas): focusedStableId slug regex (M1)`)에서 `RefineRequestSchema.focusedStableId`에만 regex `/^[a-zA-Z0-9_-]+$/` 적용. 이는 Security advisory M1(`prompts.ts:89` `stableId="${focusedStableId}"` interpolation prompt-injection 방어)에 대응한 land.

C7은 같은 regex를 **`StopSchema.stableId` 본체**(trip 내 모든 stop의 식별자)에 미러링하는 작업. 핸드오프 우선순위 4번. 외부 베타 진입 묶음의 일부.

---

## 2. 현재 상태

| 위치 | 현재 검증 | F1 land |
|------|----------|---------|
| `RefineRequestSchema.focusedStableId` | `min(1).max(120).regex(/^[a-zA-Z0-9_-]+$/).optional()` | ✅ |
| `StopSchema.stableId` (`src/lib/schemas.ts:32`) | `string().min(1).max(120)` | ❌ regex 없음 |
| `prompts.ts:11` (TRIP_SYSTEM_PROMPT directive 5) | "stable, slug-like identifier (e.g. 'gyeongbokgung-palace')" — 자연어 가이드라인 | ❌ regex 명시 없음 |

**비대칭 결과**: focusedStableId(currentTrip 내부 stableId의 부분집합) regex 검증은 강제되나, currentTrip 자체의 stableId는 미검증. F1 방어 의미가 부분적 — currentTrip의 days[].stops[].stableId가 regex 위반 시 LLM이 그것을 그대로 인용하면 같은 prompt-injection 위험.

---

## 3. 미러링 대상 + 변경 범위

### 3.1. 코드 변경 (총 ~3줄)

**`src/lib/schemas.ts:32`**
```diff
- stableId: z.string().min(1).max(120),
+ stableId: z.string().min(1).max(120).regex(/^[a-zA-Z0-9_-]+$/),
```

**`src/lib/prompts.ts:11` (directive 5 강화)**
```diff
- 5. Each "stableId" must be a stable, slug-like identifier (e.g. "gyeongbokgung-palace") so the same place yields the same id across calls.
+ 5. Each "stableId" must match `/^[a-zA-Z0-9_-]+$/` (English alphanumerics, hyphen, underscore only — no spaces, no Korean, no special chars). Use a stable slug like "gyeongbokgung-palace" so the same place yields the same id across calls. Hangul names go in "nameKo".
```

**테스트 추가 (~30줄)**
- `src/__tests__/lib/schemas.test.ts` "StopSchema" describe 블록에 regex 케이스 5건 추가
- `src/__tests__/lib/prompts.test.ts` directive 5 강화 검증 1건 추가

### 3.2. 변경 영향 (downstream)

`StopSchema`는 `DayPlanSchema.stops[]` → `TripSchema.days[].stops[]` → `RefineRequestSchema.currentTrip` 체인. 따라서:
- `/api/generate-trip` 응답 검증: 강화 ✅ (LLM hallucination 차단)
- `/api/refine-trip` 요청 검증: currentTrip 내부 stableId도 강화 ✅ (호환성 우려는 §5 참조)

---

## 4. LLM hallucination 영향 분석

### 4.1. 위반 가능성 추정

prompts.ts directive 5에 자연어 가이드라인 존재 + 예시("gyeongbokgung-palace") 명시. Anthropic Claude는 일반적으로 영문 slug 안전하게 생성:
- 정상 케이스 다수: `myeongdong`, `bukchon-hanok`, `tongin-market` 등 (test fixture 참조)
- 위반 빈도 추정: **<1%** (단 exact 측정 데이터 없음)

위반 패턴 예측:
- 한글 발음 영문 표기 실패 → 한글 직접 삽입 ("경복궁")
- 띄어쓰기 → 공백 포함 ("Tongin Market")
- 특수문자 → 마침표 또는 괄호 ("N. Seoul Tower (Namsan)")

### 4.2. 위반 시 동작

`src/app/api/generate-trip/route.ts:34-39`은 `askClaude({schema: TripSchema, ...})` 호출 (route는 zod safeParse 직접 안 함 — askClaude 내부 처리).
`src/lib/ai/claude.ts:50` 내부 loop:
- `MAX_ZOD_ATTEMPTS = 2` (initial 1 + zod-fail retry 1, 단일 haiku 모델 — 외부 폴백 루프 제거됨)
- 두 attempt 모두 zod fail 시 `AiUnavailableError` throw → `route.ts:44-50` catch → 502 응답

→ 사용자 경험 영향 = retry 1회 추가 latency (~5~10s) 또는 502 발생 시 재시도 안내.

### 4.3. 완화 효과

- **Defense-in-depth**: prompts.ts directive 강화 + zod regex = 두 layer 방어.
- **prompt-injection 차단**: F1 M1 advisory의 본 원인 — `stableId="${focusedStableId}"` interpolation에서 stableId가 영숫자/하이픈/언더스코어로만 제한되면 prompt 탈출 불가.
- **URL 안전성**: Flutter `/spot/:stableId` go_router path parameter — regex 통과 시 URL 인코딩 우회 가능, 디버깅 단순화.

---

## 5. 마이그레이션 우려 (in-flight 사용자 호환성)

### 5.1. 위험 시나리오

기존 사용자가 본 변경 land 이전에 받은 trip을 보관 → refine 요청 시 currentTrip의 stableId가 regex 위반 → `400 INVALID_REFINE_REQUEST`.

### 5.2. 영향 평가

- 현재 외부 베타 미진입 (Flutter `3c95845`, BFF `f853fad`).
- 사용자 수: **0~수십명** (개발/테스트 한정 추정).
- in-flight trip 보관: 클라이언트 측 caching 정책 미상 — Flutter 측 `SharedPreferences` 또는 Hive 사용 여부 plan 단계에서 확인 의무.

### 5.3. 완화안

**옵션 A (Recommended)**: 외부 베타 진입 **이전** land — 호환성 위험 zero.
**옵션 B**: 베타 진입 후 land — 마이그레이션 헬퍼 추가 (기존 trip의 stableId를 regex-safe로 sanitize). 추가 sprint 1일 + Flutter 측 변경 동반 → 비용 ↑.

→ **결론**: 옵션 A. C7은 외부 베타 진입 묶음의 _선결_ 조건.

---

## 6. 테스트 매트릭스

### 6.1. 추가 PASS 케이스 (`schemas.test.ts`)

| 입력 | 의도 |
|------|------|
| `"gyeongbokgung-palace"` | 표준 slug |
| `"stop_a"` | 언더스코어 |
| `"day1-stop2"` | 숫자 포함 |
| `"S"` (단일 문자) | min(1) 경계 |
| `"x".repeat(120)` | max(120) 경계 |

### 6.2. 추가 FAIL 케이스

| 입력 | 위반 사유 |
|------|----------|
| `"경복궁"` | 한글 (Hangul) |
| `"stop 1"` | 공백 |
| `"🏯-palace"` | 이모지 |
| `"stop?id=1"` | URL 특수문자 (`?`, `=`) |
| `"stop/sub"` | URL path separator |
| `"stop.name"` | 마침표 |

### 6.3. prompts.test.ts (directive 5 강화)

- `TRIP_SYSTEM_PROMPT.includes("/^[a-zA-Z0-9_-]+$/")` truthy 검증.
- `TRIP_SYSTEM_PROMPT.includes("Hangul names go in")` truthy 검증 (분기 명시).

---

## 7. 위험 + 완화안

| ID | 위험 | 가능성 | 영향 | 완화안 |
|----|------|--------|------|--------|
| R1 | 기존 trip 호환성 깨짐 | 낮음 (베타 미진입) | refine 400 발생 | 베타 진입 전 land (§5.3 옵션 A) |
| R2 | LLM 위반 시 502 빈도 ↑ | <1% | retry latency 또는 fallback | MAX_ZOD_ATTEMPTS=2 기존 활용 + prompts directive 강화 |
| R3 | regex 너무 엄격 → legitimate 케이스 거부 | 낮음 | 일부 stop 누락 | slug 가이드라인 명시 + Hangul은 nameKo로 분리 (현재 schema 정합) |
| R4 | F1 focusedStableId regex와 미세 차이 (escape, casing) | 낮음 | bug | 동일 regex `/^[a-zA-Z0-9_-]+$/` 미러링 — 차이 없음을 lint/test로 강제 |

---

## 8. Apply UI sprint와의 연관성

Apply UI sprint = trip mutation 활성화 (P3.4 결정 #2 trip mutate 비활성을 해제). Apply UI 활성 시:
- `RefineResponseSchema.hasDiff: z.literal(false)` → `z.boolean()` 또는 `z.literal(true)` 분기 land
- diff 적용 시 **새로운 stableId 생성** 가능 (새 stop 추가 / 기존 stop 교체)
- 새 stableId도 regex 통과 의무 → C7이 invariant 선결 조건

→ **권장 land 순서**:
1. C7 (본 spec) land — 외부 베타 진입 직전 또는 묶음 일부.
2. Apply UI sprint — C7 invariant 위에서 mutation 활성.

C7 미land 시 Apply UI에서 새 stableId regex 위반 가능성 → mutation 후 refine 재호출 시 400 발생 가능.

---

## 9. sprint 진입 trigger + 비용 추정

### 9.1. trigger

- 외부 베타 진입 묶음(C1~C5+C7) 일부로 묶어 land. 또는
- Apply UI sprint 직전 단독 land (~1일).

### 9.2. 비용 추정

| 항목 | 시간 |
|------|------|
| 코드 변경 (schemas.ts 1줄 + prompts.ts 1줄) | 5분 |
| 테스트 추가 (schemas.test.ts ~5건 + prompts.test.ts 1건) | 30분 |
| 회귀 테스트 (기존 fixture 모두 PASS 확인) | 15분 |
| Plan + 리뷰 + 커밋 | 30분 |
| **총** | **~1.5시간** (단독 sprint 시) |

번들 land(외부 베타 묶음) 시 plan/리뷰 비용 분산 → 실효 1시간 미만.

### 9.3. 선결 점검 항목 (plan 단계)

- [x] `src/app/api/generate-trip/route.ts:34-39` `askClaude({schema:TripSchema,...})` + `claude.ts:50` `MAX_ZOD_ATTEMPTS=2` loop — 본 spec self-review에서 read 완료
- [ ] Flutter 측 client caching 정책 grep (`SharedPreferences`/`Hive`/`Drift`) — in-flight trip 보관 여부
- [ ] 기존 test fixture(`__tests__/api/generate-trip.test.ts:36`/`52`, `__tests__/lib/slim_trip.test.ts:17`/`36`/`45`/`61`)의 stableId 값(`gyeongbokgung`, `myeongdong`, `namsan`, `bukchon`, `stop-a`)이 모두 regex `/^[a-zA-Z0-9_-]+$/` PASS인지 직접 검증 — grep 결과 모두 PASS 예상이나 plan 단계에서 자동화 검증

---

## 10. 결론

- **변경 규모**: schemas.ts 1줄 + prompts.ts 1줄 + 테스트 ~30줄.
- **위험**: 낮음 (베타 미진입 + retry 메커니즘 기존 활용).
- **선결 조건**: Apply UI sprint의 invariant.
- **권장 land 시점**: 외부 베타 진입 묶음(C1~C5+C7) 일부 또는 Apply UI sprint 직전.
- **다음 단계**: 본 spec 사용자 승인 → C1~C5와 묶음 plan 작성 또는 단독 plan 작성.
