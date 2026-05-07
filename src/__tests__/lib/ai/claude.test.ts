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

describe("askClaude<T>", () => {
  it("returns parsed data on first sonnet success", async () => {
    createMock.mockResolvedValueOnce(mkResponse('{"ok":true,"value":"hello"}'));
    const result = await askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
    });
    expect(result).toEqual({ ok: true, value: "hello" });
    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock.mock.calls[0][0].model).toBe("claude-sonnet-4-6");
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
    expect(createMock.mock.calls[0][0].model).toBe("claude-sonnet-4-6");
    expect(createMock.mock.calls[1][0].model).toBe("claude-sonnet-4-6");
  });

  // M2: SDK throw → 즉시 다음 모델 (catch에서 inner loop break, sonnet attempt 2 호출 안 함)
  it("falls back to haiku IMMEDIATELY on sonnet SDK throw (no sonnet retry)", async () => {
    createMock
      .mockRejectedValueOnce(new Error("sonnet API error"))
      .mockResolvedValueOnce(mkResponse('{"ok":true,"value":"haiku"}'));
    const result = await askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
    });
    expect(result.value).toBe("haiku");
    expect(createMock).toHaveBeenCalledTimes(2); // sonnet x1 (throw → break) + haiku x1
    expect(createMock.mock.calls[0][0].model).toBe("claude-sonnet-4-6");
    expect(createMock.mock.calls[1][0].model).toBe("claude-haiku-4-5");
  });

  it("treats SDK timeout throw as immediate next-model trigger", async () => {
    const tErr = new Error("APIConnectionTimeoutError");
    tErr.name = "APIConnectionTimeoutError";
    createMock
      .mockRejectedValueOnce(tErr)
      .mockResolvedValueOnce(mkResponse('{"ok":true,"value":"haiku-timeout"}'));
    const result = await askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
    });
    expect(result.value).toBe("haiku-timeout");
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(createMock.mock.calls[1][0].model).toBe("claude-haiku-4-5");
  });

  it("falls back to haiku after sonnet zod retries both fail (zod x2 = max sonnet attempts)", async () => {
    createMock
      .mockResolvedValueOnce(mkResponse('{"wrong":true}'))
      .mockResolvedValueOnce(mkResponse('{"wrong":true}'))
      .mockResolvedValueOnce(mkResponse('{"ok":true,"value":"haiku-after-zod"}'));
    const result = await askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
    });
    expect(result.value).toBe("haiku-after-zod");
    expect(createMock).toHaveBeenCalledTimes(3); // sonnet x2 (zod) + haiku x1
    expect(createMock.mock.calls[2][0].model).toBe("claude-haiku-4-5");
  });

  // M3: AiUnavailableError name 정확 — route.ts e?.name fallback과 정합
  it("throws AiUnavailableError with .name === 'AiUnavailableError' when both models fail", async () => {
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
    expect(createMock).toHaveBeenCalledTimes(4); // sonnet zod x2 + haiku zod x2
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

  it("handles non-text content blocks (continues to next attempt)", async () => {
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

  // M1: deadline budget exhaustion (fakeTimers)
  it("throws AiUnavailableError when deadline budget exhausted", async () => {
    vi.useFakeTimers();
    // sonnet attempt 1: 12s 후 throw → break → 다음 모델
    createMock.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) =>
          setTimeout(() => reject(new Error("simulated 12s timeout")), 12_000)
        )
    );
    // haiku attempt 1: 14s 후 throw — 잔여 13s에서 14s 호출 throw
    createMock.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) =>
          setTimeout(() => reject(new Error("simulated 14s timeout")), 14_000)
        )
    );

    const promise = askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
      deadline: 25_000,
    });
    // rev.2 fix: assertion을 timer advance 전에 attach
    // — promise 생성 직후 reject handler register하여 PromiseRejectionHandledWarning 차단
    const expectation = expect(promise).rejects.toMatchObject({
      name: "AiUnavailableError",
    });
    // 모든 timer 진행
    await vi.advanceTimersByTimeAsync(30_000);
    await expectation;
    expect(createMock).toHaveBeenCalledTimes(2); // sonnet x1 (break) + haiku x1
  });

  // M1 보강: deadline 인자가 attempt timeout으로 전파 (SDK 0.52: 두 번째 RequestOptions 인자)
  it("passes attempt timeout as min(15s, deadline_remaining) to SDK call", async () => {
    createMock.mockResolvedValueOnce(mkResponse('{"ok":true,"value":"x"}'));
    await askClaude({
      systemPrompt: "x",
      userMessage: "y",
      schema: TestSchema,
      deadline: 5_000,
    });
    expect(createMock.mock.calls[0][1]?.timeout).toBeLessThanOrEqual(5_000);
  });
});
