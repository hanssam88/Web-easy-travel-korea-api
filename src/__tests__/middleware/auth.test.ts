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
});
