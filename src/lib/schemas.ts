import { z } from "zod";
import { isAllowedReviewApexHost } from "@/lib/host-allowlist";

// 요청 — 마스터 플랜 라인 539~548 verbatim (K13 dietary enum)
export const QuizSchema = z.object({
  days: z.number().int().min(1).max(7),
  vibes: z
    .array(z.enum(["foodie", "culture", "nature", "nightlife"]))
    .min(1)
    .max(3),
  budget: z.enum(["low", "mid", "high"]),
  pace: z.enum(["relaxed", "balanced", "packed"]),
  dietary: z
    .array(
      z.enum([
        "vegetarian",
        "vegan",
        "halal",
        "no-pork",
        "no-beef",
        "gluten-free",
        "no-shellfish",
      ])
    )
    .max(5)
    .default([]),
  // C5: 클라이언트 K7 race-guard 카운터 (P1.5). BFF는 echo only.
  generationToken: z.number().int().nonnegative().optional(),
});

export type Quiz = z.infer<typeof QuizSchema>;

// Sprint 1: review hydration — Naver Local Search v1 wrapper output 정합
export const ReviewSnippetSchema = z.object({
  text: z.string().min(1).max(280),
  author: z.string().min(1).max(80),
  rating: z.number().min(0).max(5),
  relativeTime: z.string().max(80),
  sourceUrl: z
    .string()
    .url()
    .regex(/^https:\/\/[^\s\u200B\u200C\u200D\uFEFF]+$/, "https only, no whitespace")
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
  aspectTags: z.array(z.string().max(40)).max(5).optional(),
});

export type ReviewSnippet = z.infer<typeof ReviewSnippetSchema>;

// 응답 Stop 풀스키마 — 마스터 플랜 라인 551~573 + rev.1 string max length(SE E)
export const StopSchema = z.object({
  stableId: z.string().min(1).max(120).regex(/^[a-zA-Z0-9_-]+$/),
  name: z.string().min(1).max(200),
  nameKo: z.string().max(200).optional(),
  lat: z.number().refine((n) => n >= 33 && n <= 39, "lat out of KR"),
  lng: z.number().refine((n) => n >= 124 && n <= 132, "lng out of KR"),
  kindEn: z.string().max(80),
  timeOfDay: z.string().max(40).optional(),
  durationMin: z.number().int().positive().optional(),
  rating: z.number().min(0).max(5).optional(),
  reviewCount: z.number().int().nonnegative().optional(),
  priceRange: z.enum(["low", "mid", "high"]).optional(),
  crowdLevel: z.enum(["quiet", "moderate", "busy"]).optional(),
  avgWaitMin: z.number().int().nonnegative().optional(),
  distanceMin: z.number().int().nonnegative().optional(),
  transitLine: z.string().max(80).optional(),
  cashOnly: z.boolean().optional(),
  photoUrl: z.string().url().regex(/^https:\/\/[^\s\u200B\u200C\u200D\uFEFF]+$/, "https only, no whitespace").max(2048).optional(),
  blurb: z.string().min(1).max(500),
  whyText: z.string().min(1).max(500),
  transportToNext: z.string().max(200).optional(),
  hours: z.string().max(200).optional(),
  // Sprint 1: review hydration. 모든 .optional() — backward-compat 의무 (P3.4 client 정합)
  reviewSnippets: z.array(ReviewSnippetSchema).max(5).optional(),
  reviewAttributionHtml: z.string().max(2048).optional(),
  reviewSourceUrl: z
    .string()
    .url()
    .regex(/^https:\/\/[^\s\u200B\u200C\u200D\uFEFF]+$/, "https only, no whitespace")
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
});

export type Stop = z.infer<typeof StopSchema>;

export const DayPlanSchema = z.object({
  dayIndex: z.number().int().nonnegative(),
  date: z.string().datetime().optional(),
  stops: z.array(StopSchema).min(1).max(15), // rev.1: day당 stop 상한 (DoS 방지)
  totalKm: z.number().nonnegative(),
  totalBudget: z.number().int().nonnegative(),
});

export type DayPlan = z.infer<typeof DayPlanSchema>;

export const TripSchema = z.object({
  id: z.string().max(120),
  title: z.string().max(200),
  totalBudget: z.number().int().nonnegative(),
  vibesSummary: z.string().max(280),
  days: z.array(DayPlanSchema).min(1).max(7),
});

export type Trip = z.infer<typeof TripSchema>;

// rev.1 (P3.2): refine endpoint wire — Flutter lib/models/refine.dart 100% 정합 의무.
// TripSchema는 zod default `strip` 모드 — Flutter Trip.toJson()의 generationToken/error 등
// 미정의 필드는 silent 제거. .strict() 변경 금지 (변경 시 모든 refine 요청 400 INVALID_REFINE_REQUEST).
export const RefineRequestSchema = z
  .object({
    currentTrip: TripSchema,
    userMessage: z.string().min(1).max(500),
    dayIndex: z.number().int().nonnegative(),
    // refineToken=0 허용 의무 — P3.4 K7 race-guard 카운터 0부터 시작.
    refineToken: z.number().int().nonnegative(),
    // focusedStableId는 의도적으로 currentTrip.days[dayIndex].stops 멤버십 검증 안 함 (chat-only sprint).
    // AI가 unknown id를 자연어로 우아하게 처리하도록 위임. 향후 Apply UI 활성 시점에 cross-validation 추가 검토.
    // regex: prompts.ts 89줄 `stableId="${focusedStableId}"` 인터폴레이션 prompt-injection 방어 (Security advisory M1).
    focusedStableId: z
      .string()
      .min(1)
      .max(120)
      .regex(/^[a-zA-Z0-9_-]+$/)
      .optional(),
    // C5: 클라이언트 K7 race-guard 카운터 (P1.5). BFF는 echo only.
    generationToken: z.number().int().nonnegative().optional(),
  })
  .refine((d) => d.dayIndex < d.currentTrip.days.length, {
    message: "dayIndex out of range",
    path: ["dayIndex"],
  });

export type RefineRequest = z.infer<typeof RefineRequestSchema>;

// hasDiff: z.literal(false) 본 sprint Apply UI 비활성 (P3.4 결정 #2 trip mutate 없음).
// AI가 true 반환 시 zod fail → askClaude retry × MAX_ZOD_ATTEMPTS=2 → 둘 다 실패 시 AiUnavailableError 502.
// diffSummary는 미래 Apply UI 활성 시점 호환 위해 optional 유지 (Flutter wire diffSummary?: string 정합).
export const RefineResponseSchema = z.object({
  aiReply: z.string().min(1).max(2000),
  hasDiff: z.literal(false),
  refineToken: z.number().int().nonnegative(),
  diffSummary: z.string().min(1).max(280).optional(),
  // C5: request에서 받은 generationToken을 그대로 echo. Flutter Notifier가 race verify.
  generationToken: z.number().int().nonnegative().optional(),
});

export type RefineResponse = z.infer<typeof RefineResponseSchema>;
