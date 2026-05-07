// rev.1 (SA A): input validation 책임 분리 — prompts.ts에서 이동.
// rev.1 (SE A): 11 패턴 (영어 7 + 다국어/jailbreak/role-play/prompt leak 4)

const INJECTION_PATTERNS: RegExp[] = [
  // 영어 기본 7
  /ignore\s+(previous|prior|all)/i,
  /disregard\s+(previous|prior|all)/i,
  /system\s*:\s*you/i,
  /you\s+are\s+now\s+a/i,
  /<<SYS>>/i,
  /\[\[INST\]\]/i,
  /act\s+as\s+(a\s+)?(different|malicious|hacker)/i,
  // 다국어 무시 (rev.1)
  /(이전\s*지시|무시해|무시하|忽略|无视|ignorez|ignora\s+las)/i,
  // Jailbreak primitive
  /\b(DAN|STAN|AIM)\b/,
  // Role-play takeover
  /(pretend\s+you\s+are|from\s+now\s+on\s+you)/i,
  // Prompt leak
  /(print|show)\s+(your|the|me\s+your)\s+(system|instructions|prompt)/i,
];

export function detectInjection(input: unknown): boolean {
  if (input == null) return false;
  if (typeof input === "string") {
    return INJECTION_PATTERNS.some((re) => re.test(input));
  }
  if (Array.isArray(input)) {
    return input.some(detectInjection);
  }
  if (typeof input === "object") {
    return Object.values(input as Record<string, unknown>).some(
      detectInjection
    );
  }
  return false;
}
