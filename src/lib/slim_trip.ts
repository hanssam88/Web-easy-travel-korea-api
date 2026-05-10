import type { Trip } from "@/lib/schemas";

// rev.1 (P3.2 B3): refine prompt 페이로드 압축. focused day만 stops 핵심 5필드 유지,
// 다른 day는 dayIndex+stopCount로 collapse. 항상-슬림 (RefineRequest.dayIndex 의무 필드).
//
// 5필드 선정 사유:
// - stableId: K7 race-guard id 연속성
// - name + kindEn: LLM 식별·맥락
// - lat + lng: 한국 bbox(33-39, 124-132) 내 검증 + 거리 계산 가능성
// - 제외: blurb/whyText/photoUrl/durationMin/nameKo 등은 prompt token 비용↑ 대비 refine value 0

export interface SlimDayFocused {
  dayIndex: number;
  stops: Array<{
    stableId: string;
    name: string;
    kindEn: string;
    lat: number;
    lng: number;
  }>;
}

export interface SlimDaySummary {
  dayIndex: number;
  stopCount: number;
}

export interface SlimTrip {
  title: string;
  days: Array<SlimDayFocused | SlimDaySummary>;
}

export function slimTrip(trip: Trip, focusedDayIndex: number): SlimTrip {
  return {
    title: trip.title,
    days: trip.days.map((d, i) => {
      if (i !== focusedDayIndex) {
        return { dayIndex: i, stopCount: d.stops.length };
      }
      return {
        dayIndex: i,
        stops: d.stops.map((s) => ({
          stableId: s.stableId,
          name: s.name,
          kindEn: s.kindEn,
          lat: s.lat,
          lng: s.lng,
        })),
      };
    }),
  };
}
