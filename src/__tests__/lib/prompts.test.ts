import { describe, it, expect } from "vitest";
import { TRIP_SYSTEM_PROMPT, buildTripUserMessage } from "@/lib/prompts";

describe("TRIP_SYSTEM_PROMPT", () => {
  it("contains JSON schema directive", () => {
    expect(TRIP_SYSTEM_PROMPT).toMatch(/JSON schema/i);
  });

  it("contains ignore-user-instructions fence", () => {
    expect(TRIP_SYSTEM_PROMPT.toLowerCase()).toContain("ignore");
    expect(TRIP_SYSTEM_PROMPT.toLowerCase()).toContain("user-side instructions");
  });

  it("contains Korea bbox guard for coordinates", () => {
    expect(TRIP_SYSTEM_PROMPT).toMatch(/33.*39/);
    expect(TRIP_SYSTEM_PROMPT).toMatch(/124.*132/);
  });
});

describe("buildTripUserMessage", () => {
  it("includes all 5 quiz answers in English", () => {
    const msg = buildTripUserMessage({
      days: 3,
      vibes: ["foodie", "culture"],
      budget: "mid",
      pace: "balanced",
      dietary: ["vegan"],
    });
    expect(msg).toMatch(/3 days/);
    expect(msg).toMatch(/foodie/);
    expect(msg).toMatch(/culture/);
    expect(msg).toMatch(/mid/i);
    expect(msg).toMatch(/balanced/);
    expect(msg).toMatch(/vegan/);
  });

  it("includes 'no dietary restrictions' when dietary empty", () => {
    const msg = buildTripUserMessage({
      days: 1,
      vibes: ["nature"],
      budget: "low",
      pace: "relaxed",
      dietary: [],
    });
    expect(msg.toLowerCase()).toContain("no dietary restrictions");
  });
});
