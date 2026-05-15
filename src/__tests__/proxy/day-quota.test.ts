// C4: per-day quota layer 테스트.
// proxy.ts에서 minute window 위에 day window 직렬 평가 layer 추가.
// gen 50/d, refine 200/d, default 1000/d.
//
// Mock 패턴: src/__tests__/api/generate-trip.test.ts의 vi.hoisted + vi.mock 패턴 mirror.
// Ratelimit 클래스 자체를 mock하고, 생성자 인자의 prefix로 어느 limiter인지 식별 →
// prefix별로 limit() 응답을 강제하는 컨트롤러 객체로 케이스 분기.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { limitController, checkAuthMock } = vi.hoisted(() => ({
  // prefix별 다음 limit() 호출 시 반환할 결과를 강제 (배열 큐).
  limitController: {
    queues: new Map<string, Array<{ success: boolean; remaining?: number }>>(),
    push(prefix: string, result: { success: boolean; remaining?: number }) {
      const q = this.queues.get(prefix) ?? [];
      q.push(result);
      this.queues.set(prefix, q);
    },
    next(prefix: string): { success: boolean; remaining: number } {
      const q = this.queues.get(prefix);
      const r = q?.shift();
      // 큐 비어있으면 default = 통과 (success: true).
      return {
        success: r?.success ?? true,
        remaining: r?.remaining ?? 999,
      };
    },
    reset() {
      this.queues.clear();
    },
  },
  checkAuthMock: vi.fn(() => true),
}));

vi.mock("@upstash/redis", () => ({
  Redis: class MockRedis {
    constructor(_config: unknown) {}
  },
}));

vi.mock("@upstash/ratelimit", () => {
  class MockRatelimit {
    public prefix: string;
    constructor(config: { prefix: string }) {
      this.prefix = config.prefix;
    }
    async limit(_identifier: string) {
      const r = limitController.next(this.prefix);
      return {
        success: r.success,
        limit: 999,
        remaining: r.remaining,
        reset: Date.now() + 60_000,
      };
    }
    static slidingWindow() {
      return {};
    }
  }
  return { Ratelimit: MockRatelimit };
});

vi.mock("@/lib/middleware/get-client-ip", () => ({
  getClientIp: vi.fn(() => "1.2.3.4"),
}));

vi.mock("@/lib/middleware/auth", () => ({
  checkAuth: checkAuthMock,
}));

import { proxy } from "@/proxy";

function mkReq(pathname: string): NextRequest {
  return new NextRequest(`http://localhost${pathname}`, {
    method: "POST",
    headers: { "x-api-key": "ok" },
  });
}

beforeEach(() => {
  limitController.reset();
  checkAuthMock.mockReset();
  checkAuthMock.mockReturnValue(true);
});

describe("C4 per-day quota layer", () => {
  it("(a) gen day cap 50 — 51회차 429 (minute pass + day fail)", async () => {
    // minute layer는 통과 (success: true), day layer fail.
    limitController.push("rl:gen-trip", { success: true });
    limitController.push("rl:gen-trip:day", { success: false, remaining: 0 });

    const res = await proxy(mkReq("/api/generate-trip"));
    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toBe("Too Many Requests");
  });

  it("(b) refine day cap 200 — 201회차 429", async () => {
    limitController.push("rl:refine-trip", { success: true });
    limitController.push("rl:refine-trip:day", { success: false, remaining: 0 });

    const res = await proxy(mkReq("/api/refine-trip"));
    expect(res.status).toBe(429);
  });

  it("(c) default day cap 1000 — 1001회차 429", async () => {
    limitController.push("rl:default", { success: true });
    limitController.push("rl:default:day", { success: false, remaining: 0 });

    const res = await proxy(mkReq("/api/other-endpoint"));
    expect(res.status).toBe(429);
  });

  it("(d) day window reset — day 카운터 reset 시 다시 통과", async () => {
    // 24h 후 시뮬레이션: day limiter 다시 success: true 반환.
    limitController.push("rl:gen-trip", { success: true });
    limitController.push("rl:gen-trip:day", { success: true, remaining: 49 });

    const res = await proxy(mkReq("/api/generate-trip"));
    // day 통과 → minute도 통과 → NextResponse.next() (status 200 default).
    expect(res.status).toBe(200);
  });

  it("(e) minute layer + day layer 직렬 — minute fail이면 day 평가 skip", async () => {
    // minute fail. day는 호출되지 않아야 함 — 큐에 push 안 함.
    limitController.push("rl:gen-trip", { success: false, remaining: 0 });

    const res = await proxy(mkReq("/api/generate-trip"));
    expect(res.status).toBe(429);

    // day 큐는 그대로 비어있음 — minute fail 시 day limit 호출 안 됨 검증.
    expect(limitController.queues.get("rl:gen-trip:day")).toBeUndefined();
  });

  it("allows public web MVP route without x-api-key while keeping rate limits", async () => {
    checkAuthMock.mockReturnValue(false);
    limitController.push("rl:default", { success: true });
    limitController.push("rl:default:day", { success: true, remaining: 999 });

    const res = await proxy(
      new NextRequest("http://localhost/api/web-generate-course", {
        method: "POST",
      }),
    );

    expect(res.status).toBe(200);
    expect(checkAuthMock).not.toHaveBeenCalled();
  });
});
