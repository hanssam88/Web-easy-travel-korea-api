import Anthropic from "@anthropic-ai/sdk";
import type { ZodSchema } from "zod";
import type { Trip } from "@/lib/schemas";

// rev.1 (S1): production NODE_ENV 가드 — 모듈 로드 시점 1회 평가.
// Vercel env console에 ANTHROPIC_MOCK=1 휴먼 실수가 있어도 모듈 로드 자체가 throw → endpoint 503.
if (
  process.env.NODE_ENV === "production" &&
  process.env.ANTHROPIC_MOCK === "1"
) {
  throw new Error("ANTHROPIC_MOCK forbidden in production");
}

export class AiUnavailableError extends Error {
  constructor() {
    super("AI_UNAVAILABLE");
    this.name = "AiUnavailableError";
  }
}

const MODEL_PRIMARY = "claude-sonnet-4-6";
const MODEL_FALLBACK = "claude-haiku-4-5";
const MAX_TOKENS = 4096;
const ATTEMPT_TIMEOUT_MS = 15_000;
const DEFAULT_DEADLINE_MS = 25_000;
const ZOD_RETRIES_PER_MODEL = 2; // attempt 인덱스 0, 1 (master plan 정합)

export interface AskClaudeArgs<T> {
  systemPrompt: string;
  userMessage: string;
  schema: ZodSchema<T>;
  mockResponse?: T; // ANTHROPIC_MOCK=1 시 SDK 호출 우회 + 이 값 반환
  deadline?: number; // total budget in ms — 모든 attempt 합산 한도 (default 25_000)
}

export async function askClaude<T>(args: AskClaudeArgs<T>): Promise<T> {
  if (process.env.ANTHROPIC_MOCK === "1") {
    if (args.mockResponse !== undefined) return args.mockResponse;
    throw new Error("ANTHROPIC_MOCK=1 but mockResponse not provided");
  }

  const startedAt = Date.now();
  const totalDeadline = args.deadline ?? DEFAULT_DEADLINE_MS;
  const remainingMs = () =>
    Math.max(0, totalDeadline - (Date.now() - startedAt));

  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  for (const model of [MODEL_PRIMARY, MODEL_FALLBACK]) {
    let attemptedThisModel = false;
    for (let attempt = 0; attempt < ZOD_RETRIES_PER_MODEL; attempt++) {
      const remaining = remainingMs();
      if (remaining <= 0) {
        // deadline 소진 — 시도조차 못 함. 첫 모델에서 일어나면 다음 모델 진입도 막힘.
        if (attemptedThisModel) break;
        throw new AiUnavailableError();
      }
      const attemptTimeout = Math.min(ATTEMPT_TIMEOUT_MS, remaining);
      attemptedThisModel = true;

      try {
        const raw = await client.messages.create(
          {
            model,
            max_tokens: MAX_TOKENS,
            system: args.systemPrompt,
            messages: [{ role: "user", content: args.userMessage }],
          },
          { timeout: attemptTimeout }
        );
        const text = extractText(raw);
        if (!text) continue; // 같은 모델 다음 attempt
        const parsed = args.schema.safeParse(safeJsonParse(text));
        if (parsed.success) return parsed.data;
        // zod 실패 → 같은 모델 1회 retry (continue)
      } catch {
        // M2: SDK throw → inner attempt loop break, 즉시 다음 모델로
        break;
      }
    }
  }
  throw new AiUnavailableError();
}

// rev.1 (S1, SA B): STUB_TRIP은 ai/claude.ts 내부에 — route.ts는 mock-blind로 import하여 mockResponse 전달
export const STUB_TRIP: Trip = {
  id: "stub-trip",
  title: "Mock Korea Trip",
  totalBudget: 150_000,
  vibesSummary: "Mock summary for dev curl.",
  days: [
    {
      dayIndex: 0,
      totalKm: 5,
      totalBudget: 150_000,
      stops: [
        {
          stableId: "stub-gyeongbokgung",
          name: "Stub Gyeongbokgung",
          lat: 37.579,
          lng: 126.977,
          kindEn: "stub-palace",
          blurb: "Mock stop blurb.",
          whyText: "Mock why for dev curl verification.",
        },
      ],
    },
  ],
};

function extractText(raw: unknown): string | null {
  const r = raw as { content?: Array<{ type: string; text?: string }> };
  if (!r?.content?.length) return null;
  const block = r.content.find((b) => b.type === "text");
  return block?.text ?? null;
}

function safeJsonParse(text: string): unknown {
  // 코드펜스 안에 있을 가능성 처리
  const match =
    text.match(/```json\s*([\s\S]*?)\s*```/) ?? text.match(/(\{[\s\S]*\})/);
  const rawJson = match ? match[1] : text;
  try {
    return JSON.parse(rawJson);
  } catch {
    return null;
  }
}
