import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { checkAuth } from "@/lib/middleware/auth";

describe("checkAuth", () => {
  const originalKey = process.env.API_SECRET_KEY;

  beforeEach(() => {
    process.env.API_SECRET_KEY = "test-secret-key";
  });

  afterEach(() => {
    process.env.API_SECRET_KEY = originalKey;
  });

  it("올바른 키를 전달하면 true를 반환한다", () => {
    expect(checkAuth("test-secret-key")).toBe(true);
  });

  it("잘못된 키를 전달하면 false를 반환한다", () => {
    expect(checkAuth("wrong-key")).toBe(false);
  });

  it("undefined을 전달하면 false를 반환한다", () => {
    expect(checkAuth(undefined)).toBe(false);
  });

  it("빈 문자열을 전달하면 false를 반환한다", () => {
    expect(checkAuth("")).toBe(false);
  });

  it("API_SECRET_KEY 환경변수가 없으면 false를 반환한다", () => {
    delete process.env.API_SECRET_KEY;
    expect(checkAuth("any-key")).toBe(false);
  });

  it("길이가 다른 키는 throw 없이 false를 반환한다 (timing-safe)", () => {
    process.env.API_SECRET_KEY = "a".repeat(32);
    expect(checkAuth("b".repeat(31))).toBe(false);
    expect(checkAuth("b".repeat(33))).toBe(false);
  });

  it("같은 길이의 prefix-match 키는 false를 반환한다 (prefix attack 방어)", () => {
    process.env.API_SECRET_KEY = "a".repeat(32);
    expect(checkAuth("a".repeat(31) + "b")).toBe(false);
    expect(checkAuth("a".repeat(16) + "b".repeat(16))).toBe(false);
  });

  it("null을 전달하면 false를 반환한다", () => {
    expect(checkAuth(null)).toBe(false);
  });

  it("API_SECRET_KEY가 빈 문자열이면 false를 반환한다", () => {
    process.env.API_SECRET_KEY = "";
    expect(checkAuth("any-key")).toBe(false);
  });
});
