import Anthropic, { APIError } from "@anthropic-ai/sdk";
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

const MODEL = "claude-haiku-4-5";
const MAX_TOKENS = 4096;
const ATTEMPT_TIMEOUT_MS = 20_000;
const DEFAULT_DEADLINE_MS = 25_000;
const ZOD_RETRIES = 2; // attempt 인덱스 0, 1 (rev.2: 단일 모델 정책, 폴백 제거)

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

  // rev.2: 단일 모델(haiku-only) — 외부 폴백 루프 제거. zod retry만.
  for (let attempt = 0; attempt < ZOD_RETRIES; attempt++) {
    const remaining = remainingMs();
    if (remaining <= 0) {
      throw new AiUnavailableError();
    }
    const attemptTimeout = Math.min(ATTEMPT_TIMEOUT_MS, remaining);

    try {
      const raw = await client.messages.create(
        {
          model: MODEL,
          max_tokens: MAX_TOKENS,
          system: args.systemPrompt,
          messages: [{ role: "user", content: args.userMessage }],
        },
        { timeout: attemptTimeout }
      );
      const text = extractText(raw);
      if (!text) continue; // non-text 응답 — 다음 zod attempt
      const parsed = args.schema.safeParse(safeJsonParse(text));
      if (parsed.success) return parsed.data;
      // zod 실패 → continue (다음 attempt)
    } catch (e) {
      // rev.2 carry-over (SF-2, CWE-755): SDK 발신 에러(APIError 우산: Auth/RateLimit/Connection/Timeout/UserAbort/...)
      // + native fetch AbortError → AiUnavailable로 분류 (route 502).
      // 그 외(zod parse 예외, 알 수 없는 런타임 에러)는 throw e 재전파 → route 500.
      if (
        e instanceof APIError ||
        (e instanceof Error && e.name === "AbortError")
      ) {
        throw new AiUnavailableError();
      }
      throw e;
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
