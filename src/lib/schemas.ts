import { z } from "zod";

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
});

export type Quiz = z.infer<typeof QuizSchema>;

// 응답 Stop 풀스키마 — 마스터 플랜 라인 551~573 + rev.1 string max length(SE E)
export const StopSchema = z.object({
  stableId: z.string().min(1).max(120),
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
  photoUrl: z.string().url().max(2048).optional(),
  blurb: z.string().min(1).max(500),
  whyText: z.string().min(1).max(500),
  transportToNext: z.string().max(200).optional(),
  hours: z.string().max(200).optional(),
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
