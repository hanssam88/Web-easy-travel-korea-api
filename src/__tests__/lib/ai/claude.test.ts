import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod";

const createMock = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class Anthropic {
    messages = { create: createMock };
  },
}));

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
  it("throws AiUnavailableError immediately on haiku SDK throw (no fallback)", async () => {
    createMock.mockRejectedValueOnce(new Error("haiku API error"));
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
  it("throws AiUnavailableError on haiku SDK timeout (no next-model fallback)", async () => {
    const tErr = new Error("APIConnectionTimeoutError");
    tErr.name = "APIConnectionTimeoutError";
    createMock.mockRejectedValueOnce(tErr);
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
    createMock.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) =>
          setTimeout(() => reject(new Error("simulated 21s timeout")), 21_000)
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
});
