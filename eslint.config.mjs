import nextConfig from "eslint-config-next";

const baseConfigs = Array.isArray(nextConfig) ? nextConfig : nextConfig.default ?? [];

const config = [
  ...baseConfigs,
  {
    // Client components (*.tsx) — process.env 직접 접근 차단 (rev.1, M4).
    // server-only(route.ts, lib/, proxy.ts)는 정당 사용이라 스코프 제외.
    files: ["src/app/**/*.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "MemberExpression[object.name='process'][property.name='env']",
          message:
            "Direct process.env access in client components is forbidden — env vars must stay server-only.",
        },
      ],
    },
  },
];

export default config;
