import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    // ALLOWED_ORIGIN="" (production default) = deny-all-web by design.
    // Flutter native HTTP는 Origin 미전송 → CORS 우회. 미래 web client 추가 시
    // production env ALLOWED_ORIGIN을 https://...로 명시 정정 후 fallback 정책 재검토.
    // CAUTION: `??`를 `||`로 바꾸지 말 것 — 빈 문자열도 falsy라 localhost로 fallback돼 의도 깨짐.
    const allowedOrigin = process.env.ALLOWED_ORIGIN ?? "http://localhost:3000";

    return [
      {
        source: "/api/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: allowedOrigin },
          { key: "Access-Control-Allow-Methods", value: "POST, OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "Content-Type, X-API-Key" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
