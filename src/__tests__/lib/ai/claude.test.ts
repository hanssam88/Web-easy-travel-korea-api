import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";
import { APIError, APIConnectionTimeoutError } from "@anthropic-ai/sdk";

const createMock = vi.fn();
// rev.2 carry-over (R6): partial mock — default export(Anthropic 클래스)만 stub하고
// named export(APIError, APIConnectionTimeoutError 등)는 actual로 통과시켜야
// production 코드의 instanceof APIError 검사가 정확히 동작.
vi.mock("@anthropic-ai/sdk", async () => {
  const actual = await vi.importActual<typeof import("@anthropic-ai/sdk")>(
    "@anthropic-ai/sdk"
  );
  return {
    ...actual,
    default: class Anthropic {
      messages = { create: createMock };
    },
  };
});

import { askClaude, AiUnavailableError } from "@/lib/ai/claude";

const TestSchema = z.object({ ok: z.literal(true), value: z.string() });

beforeEach(() => {
  createMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

function mkResponse(text: string) {
  return { content: [{ type: "text", text }] };
}

describe("askClaude<T> (rev.2: haiku-only Pro tier 20/25/30 + fence strip)", () => {
  it("returns parsed data on first haiku success", async () => {
    createMock.mockResolvedValueOnce(mkResponse('{"ok":true,"value":"hello"}'));
    const result = await askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
    });
    expect(result).toEqual({ ok: true, value: "hello" });
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0][0].model).toBe("claude-haiku-4-5");
  });

  it("retries same model once on zod failure (zod-fail = same-model retry policy)", async () => {
    createMock
      .mockResolvedValueOnce(mkResponse('{"wrong":true}'))
      .mockResolvedValueOnce(mkResponse('{"ok":true,"value":"retry"}'));
    const result = await askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
    });
    expect(result).toEqual({ ok: true, value: "retry" });
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[0][0].model).toBe("claude-haiku-4-5");
    expect(createMock.mock.calls[1][0].model).toBe("claude-haiku-4-5");
  });

  // rev.2: 단일 모델 정책 — SDK throw 시 즉시 AiUnavailable (폴백 없음)
  // carry-over (SF-2): plain Error → APIError로 교체 (instanceof 분기 정확 검증)
  it("throws AiUnavailableError immediately on haiku SDK throw (no fallback)", async () => {
    createMock.mockRejectedValueOnce(
      new APIError(500, undefined, "haiku API error", undefined as never)
    );
    let caught: unknown;
    try {
      await askClaude({
        systemPrompt: "x",
        userMessage: "y",
        schema: TestSchema,
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(AiUnavailableError);
    expect((caught as Error).name).toBe("AiUnavailableError");
    expect(createMock).toHaveBeenCalledTimes(1); // haiku x1, 폴백 없음
    expect(createMock.mock.calls[0][0].model).toBe("claude-haiku-4-5");
  });

  // rev.2: SDK timeout throw 시 즉시 AiUnavailable
  // carry-over (SF-2): plain Error+name → 실제 APIConnectionTimeoutError 인스턴스로 교체
  it("throws AiUnavailableError on haiku SDK timeout (no next-model fallback)", async () => {
    createMock.mockRejectedValueOnce(new APIConnectionTimeoutError({}));
    await expect(
      askClaude({
        systemPrompt: "x",
        userMessage: "y",
        schema: TestSchema,
      })
    ).rejects.toMatchObject({ name: "AiUnavailableError" });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  // M3: AiUnavailableError name 정확 — route.ts e?.name fallback과 정합. 단일 모델이라 zod x2 만에 throw.
  it("throws AiUnavailableError with .name === 'AiUnavailableError' when haiku zod x2 fails", async () => {
    createMock.mockResolvedValue(mkResponse('{"wrong":true}'));
    let caught: unknown;
    try {
      await askClaude({
        systemPrompt: "x",
        userMessage: "y",
        schema: TestSchema,
      });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeInstanceOf(AiUnavailableError);
    expect((caught as Error).name).toBe("AiUnavailableError");
    expect((caught as Error).message).toBe("AI_UNAVAILABLE");
    expect(createMock).toHaveBeenCalledTimes(2); // haiku zod x2 (폴백 없음)
  });

  it("uses ANTHROPIC_MOCK env to bypass SDK when set + mockResponse provided", async () => {
    process.env.ANTHROPIC_MOCK = "1";
    try {
      const result = await askClaude({
        systemPrompt: "x",
        userMessage: "y",
        schema: TestSchema,
        mockResponse: { ok: true, value: "stub" },
      });
      expect(result.value).toBe("stub");
      expect(createMock).not.toHaveBeenCalled();
    } finally {
      delete process.env.ANTHROPIC_MOCK;
    }
  });

  it("throws when ANTHROPIC_MOCK=1 but mockResponse missing (explicit failure)", async () => {
    process.env.ANTHROPIC_MOCK = "1";
    try {
      await expect(
        askClaude({
          systemPrompt: "x",
          userMessage: "y",
          schema: TestSchema,
        })
      ).rejects.toThrow(/mockResponse not provided/);
    } finally {
      delete process.env.ANTHROPIC_MOCK;
    }
  });

  it("handles non-text content blocks (continues to next zod attempt)", async () => {
    createMock.mockResolvedValueOnce({ content: [{ type: "tool_use" }] });
    createMock.mockResolvedValueOnce(
      mkResponse('{"ok":true,"value":"recovered"}')
    );
    const result = await askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
    });
    expect(result.value).toBe("recovered");
  });

  // M1: deadline budget exhaustion (fakeTimers, 단일 모델 정합)
  it("throws AiUnavailableError when deadline budget exhausted", async () => {
    vi.useFakeTimers();
    // haiku attempt 1: 21s 후 throw — ATTEMPT_TIMEOUT=20s 초과로 reject. 폴백 없음.
    // carry-over (SF-2): plain Error → APIConnectionTimeoutError로 교체
    createMock.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) =>
          setTimeout(() => reject(new APIConnectionTimeoutError({})), 21_000)
        )
    );

    const promise = askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
      deadline: 25_000,
    });
    // assertion을 timer advance 전에 attach (PromiseRejectionHandledWarning 차단)
    const expectation = expect(promise).rejects.toMatchObject({
      name: "AiUnavailableError",
    });
    // 모든 timer 진행
    await vi.advanceTimersByTimeAsync(35_000);
    await expectation;
    expect(createMock).toHaveBeenCalledTimes(1); // haiku x1, 폴백 없음
  });

  // M1 보강: deadline 인자가 attempt timeout으로 전파 (SDK 0.52: 두 번째 RequestOptions 인자)
  it("passes attempt timeout as min(20s, deadline_remaining) to SDK call", async () => {
    createMock.mockResolvedValueOnce(mkResponse('{"ok":true,"value":"x"}'));
    await askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
      deadline: 5_000,
    });
    expect(createMock.mock.calls[0][1]?.timeout).toBeLessThanOrEqual(5_000);
  });

  // rev.2 신규: fence-wrapped 응답이 strip 후 정상 zod 통과
  it("strips markdown code fence (```json...```) from response and parses", async () => {
    createMock.mockResolvedValueOnce(
      mkResponse('```json\n{"ok":true,"value":"fenced"}\n```')
    );
    const result = await askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
    });
    expect(result).toEqual({ ok: true, value: "fenced" });
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  // rev.2 신규 보강: fence-wrapped without language tag도 strip
  it("strips bare ``` fence (no language tag) from response", async () => {
    createMock.mockResolvedValueOnce(
      mkResponse('```\n{"ok":true,"value":"bare"}\n```')
    );
    const result = await askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
    });
    expect(result.value).toBe("bare");
  });

  // rev.2 carry-over (SF-2, CWE-755): SDK 외 에러는 swallow하지 않고 재전파 →
  // route handler가 500 INTERNAL로 처리. AiUnavailable 503/502는 SDK 에러 전용.
  it("re-throws non-SDK errors (zod-throw / unknown) instead of wrapping AiUnavailable", async () => {
    const customErr = new Error("non-SDK runtime");
    createMock.mockRejectedValueOnce(customErr);
    await expect(
      askClaude({
        systemPrompt: "x",
        userMessage: "y",
        schema: TestSchema,
      })
    ).rejects.toBe(customErr);
  });
});

// rev.2 carry-over (S2): rev.1 S1에서 land한 production 안전 가드(NODE_ENV=production && ANTHROPIC_MOCK=1 → throw)
// 회귀 방어. vi.resetModules + vi.stubEnv로 모듈 로드 시점 가드를 다시 트리거.
describe("module-load production guard (S2 회귀 방어)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("throws at module load when NODE_ENV=production && ANTHROPIC_MOCK=1", async () => {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ANTHROPIC_MOCK", "1");
    await expect(import("@/lib/ai/claude")).rejects.toThrow(
      /ANTHROPIC_MOCK forbidden in production/
    );
  });
});
