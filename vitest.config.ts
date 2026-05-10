import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    env: {
      // iter 2 [N1]: fail-fast guard 회귀 차단 — 기존 3 test 파일이 module load 시 throw 차단.
      // U1b/U1c (redis.test.ts)는 `delete process.env...` 명시 후 import 하므로 PASS 유지.
      UPSTASH_REDIS_REST_URL: "https://stub.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "stub-token",
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
