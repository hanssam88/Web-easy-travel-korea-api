import { NextRequest, NextResponse } from "next/server";
import {
  RefineRequestSchema,
  RefineResponseSchema,
  type RefineResponse,
} from "@/lib/schemas";
import { REFINE_SYSTEM_PROMPT, buildRefineUserMessage } from "@/lib/prompts";
import { detectInjection } from "@/lib/security";
import {
  askClaude,
  AiUnavailableError,
  buildStubRefine,
} from "@/lib/ai/claude";
import { slimTrip } from "@/lib/slim_trip";

// rev.1 (P3.2): generate-trip 패턴 정합 — askClaude default deadline 25s + route 처리 5s.
export const maxDuration = 30;

export async function POST(request: NextRequest): Promise<NextResponse> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  // Injection guard (raw 전체 deep scan, zod parse 전 우선) — security.ts에 분리.
  if (detectInjection(raw)) {
    return NextResponse.json({ error: "INJECTION_DETECTED" }, { status: 400 });
  }

  const parsed = RefineRequestSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "INVALID_REFINE_REQUEST", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const slim = slimTrip(parsed.data.currentTrip, parsed.data.dayIndex);
    const userMsg = buildRefineUserMessage(
      slim,
      parsed.data.userMessage,
      parsed.data.dayIndex,
      parsed.data.refineToken,
      parsed.data.focusedStableId
    );
    const refineResp = await askClaude<RefineResponse>({
      systemPrompt: REFINE_SYSTEM_PROMPT,
      userMessage: userMsg,
      schema: RefineResponseSchema,
      mockResponse: buildStubRefine(parsed.data.refineToken),
    });
    // C5 (rev.1): request.generationToken을 RefineResponse에 spread echo. Flutter race verify.
    const body = parsed.data.generationToken !== undefined
      ? { ...refineResp, generationToken: parsed.data.generationToken }
      : refineResp;
    return NextResponse.json(body, { status: 200 });
  } catch (e) {
    // generate-trip rev.1 (M3) 패턴 정합: instanceof + name + message 3-fallback ladder
    // — vi.importActual 모듈 격리 회귀 차단 (M3 regression guard 보존).
    const err = e as { name?: string; message?: string };
    if (
      e instanceof AiUnavailableError ||
      err?.name === "AiUnavailableError" ||
      err?.message === "AI_UNAVAILABLE"
    ) {
      return NextResponse.json({ error: "AI_UNAVAILABLE" }, { status: 502 });
    }
    return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
  }
}
