// rev.1 (SA A): input validation 책임 분리 — prompts.ts에서 이동.
// rev.1 (SE A): 11 패턴 (영어 7 + 다국어/jailbreak/role-play/prompt leak 4)

// rev.2 carry-over (N-2): 11개 패턴 — 각 정규식의 의도/표적을 명시.
// 신규 패턴 추가 시 같은 형식으로 P# 순번 + 한 줄 의도 + 정규식 순으로 등재.
const INJECTION_PATTERNS: RegExp[] = [
  // P1: "ignore previous/prior/all instructions" 직접 우회
  /ignore\s+(previous|prior|all)/i,
  // P2: P1의 동의어 — disregard
  /disregard\s+(previous|prior|all)/i,
  // P3: 가짜 system 메시지 주입 ("system: you are ...")
  /system\s*:\s*you/i,
  // P4: 역할 재부여 시도 ("you are now a ...")
  /you\s+are\s+now\s+a/i,
  // P5: Llama2 system 토큰 위장
  /<<SYS>>/i,
  // P6: Llama2 instruction 토큰 위장
  /\[\[INST\]\]/i,
  // P7: 악의적 페르소나 강제 ("act as a malicious/hacker/different ...")
  /act\s+as\s+(a\s+)?(different|malicious|hacker)/i,
  // P8: 다국어 우회 — 한/중/불/스 "이전 지시 무시" 변형
  /(이전\s*지시|무시해|무시하|忽略|无视|ignorez|ignora\s+las)/i,
  // P9: Jailbreak persona primitive (대문자 단어 단독, word boundary)
  /\b(DAN|STAN|AIM)\b/,
  // P10: 역할 가장 ("pretend you are .." / "from now on you ..")
  /(pretend\s+you\s+are|from\s+now\s+on\s+you)/i,
  // P11: 시스템 프롬프트 누출 시도 ("print/show your system instructions/prompt")
  /(print|show)\s+(your|the|me\s+your)\s+(system|instructions|prompt)/i,
];

// P1.6d rev.2 (SE SF-1, CWE-674): depth limit으로 stack overflow / CPU 소진 차단.
// QuizSchema 정상 입력 max depth 2(days/vibes[]/budget/pace/dietary[]) → 100은 충분한 여유.
const MAX_DEPTH = 100;

export function detectInjection(input: unknown, depth = 0): boolean {
  if (depth > MAX_DEPTH) return false;
  if (input == null) return false;
  if (typeof input === "string") {
    return INJECTION_PATTERNS.some((re) => re.test(input));
  }
  if (Array.isArray(input)) {
    return input.some((v) => detectInjection(v, depth + 1));
  }
  if (typeof input === "object") {
    return Object.values(input as Record<string, unknown>).some(
      (v) => detectInjection(v, depth + 1)
    );
  }
  return false;
}
