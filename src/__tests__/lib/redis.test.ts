import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
  vi.resetModules();
});

describe("lib/redis", () => {
  beforeEach(() => {
    process.env.UPSTASH_REDIS_REST_URL = "https://x.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "tok";
  });

  it("U1a exports redis client and 6 ratelimits when env present", async () => {
    const mod = await import("@/lib/redis");
    expect(mod.redis).toBeDefined();
    expect(mod.rl).toBeDefined();
    expect(mod.rl.genTrip).toBeDefined();
    expect(mod.rl.refineTrip).toBeDefined();
    expect(mod.rl.default).toBeDefined();
    expect(mod.rl.genTripDay).toBeDefined();
    expect(mod.rl.refineTripDay).toBeDefined();
    expect(mod.rl.defaultDay).toBeDefined();
  });

  it("U1b throws on module load when UPSTASH_REDIS_REST_URL missing (fail-fast)", async () => {
    delete process.env.UPSTASH_REDIS_REST_URL;
    vi.resetModules();
    await expect(import("@/lib/redis")).rejects.toThrow(
      /UPSTASH_REDIS_REST_URL/,
    );
  });

  it("U1c throws on module load when UPSTASH_REDIS_REST_TOKEN missing", async () => {
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    vi.resetModules();
    await expect(import("@/lib/redis")).rejects.toThrow(
      /UPSTASH_REDIS_REST_TOKEN/,
    );
  });
});
