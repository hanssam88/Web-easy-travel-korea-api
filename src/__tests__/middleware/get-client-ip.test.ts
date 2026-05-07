import { describe, it, expect } from "vitest";
import { getClientIp } from "@/lib/middleware/get-client-ip";

// Headers 생성자 대신 plain object mock 사용 (node environment 호환)
function makeHeaders(entries: Record<string, string>): Pick<Headers, "get"> {
  return {
    get: (key: string) => entries[key.toLowerCase()] ?? null,
  };
}

describe("getClientIp", () => {
  it("x-real-ip를 최우선으로 반환한다", () => {
    const headers = makeHeaders({
      "x-real-ip": "1.2.3.4",
      "x-forwarded-for": "5.6.7.8",
    });
    expect(getClientIp(headers)).toBe("1.2.3.4");
  });

  it("x-real-ip 없으면 x-vercel-forwarded-for 첫 번째 값을 반환한다", () => {
    const headers = makeHeaders({
      "x-vercel-forwarded-for": "2.2.2.2, 3.3.3.3",
      "x-forwarded-for": "5.6.7.8",
    });
    expect(getClientIp(headers)).toBe("2.2.2.2");
  });

  it("x-vercel-forwarded-for 없으면 x-forwarded-for 첫 번째 값을 반환한다", () => {
    const headers = makeHeaders({
      "x-forwarded-for": "4.4.4.4, 5.5.5.5",
    });
    expect(getClientIp(headers)).toBe("4.4.4.4");
  });

  it("모든 헤더 없으면 'anonymous'를 반환한다", () => {
    const headers = makeHeaders({});
    expect(getClientIp(headers)).toBe("anonymous");
  });

  it("공백이 포함된 쉼표 구분 IP를 올바르게 파싱한다", () => {
    const headers = makeHeaders({
      "x-forwarded-for": " 9.9.9.9 , 10.10.10.10",
    });
    expect(getClientIp(headers)).toBe("9.9.9.9");
  });
});
