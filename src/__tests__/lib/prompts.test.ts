import { describe, it, expect } from "vitest";
import {
  TRIP_SYSTEM_PROMPT,
  buildTripUserMessage,
  REFINE_SYSTEM_PROMPT,
  buildRefineUserMessage,
} from "@/lib/prompts";
import type { SlimTrip } from "@/lib/slim_trip";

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

  it("directive 5 강화 — regex + Hangul → nameKo 명시 (C7)", () => {
    expect(TRIP_SYSTEM_PROMPT).toContain("/^[a-zA-Z0-9_-]+$/");
    expect(TRIP_SYSTEM_PROMPT).toMatch(/Hangul.*nameKo/i);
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

describe("REFINE_SYSTEM_PROMPT", () => {
  it("contains hasDiff=false strict directive + Apply UI deferred mention", () => {
    expect(REFINE_SYSTEM_PROMPT.toLowerCase()).toContain("hasdiff");
    expect(REFINE_SYSTEM_PROMPT.toLowerCase()).toMatch(/false/);
    expect(REFINE_SYSTEM_PROMPT.toLowerCase()).toContain("apply");
  });

  it("contains refineToken echo directive + ignore-user-side override fence + JSON-only format", () => {
    expect(REFINE_SYSTEM_PROMPT).toMatch(/refineToken/i);
    expect(REFINE_SYSTEM_PROMPT.toLowerCase()).toMatch(/(echo|verbatim)/);
    expect(REFINE_SYSTEM_PROMPT.toLowerCase()).toMatch(/ignore.*user/);
    expect(REFINE_SYSTEM_PROMPT.toLowerCase()).toMatch(/raw json|no.*code fence/);
  });
});

describe("buildRefineUserMessage", () => {
  const slim: SlimTrip = {
    title: "Test",
    days: [
      {
        dayIndex: 0,
        stops: [
          {
            stableId: "stop-a",
            name: "Stop A",
            kindEn: "kind",
            lat: 37.5,
            lng: 127.0,
          },
        ],
      },
      { dayIndex: 1, stopCount: 3 },
    ],
  };

  it("embeds slim trip JSON, userMessage, dayIndex, refineToken, focusedStableId", () => {
    const msg = buildRefineUserMessage(slim, "swap please", 1, 42, "stop-x");
    expect(msg).toContain("Test"); // slim.title
    expect(msg).toContain("stop-a"); // slim focused day stops
    expect(msg).toContain('"stopCount": 3'); // collapsed day
    expect(msg).toContain("swap please"); // userMessage
    expect(msg).toContain("dayIndex=1"); // dayIndex
    expect(msg).toContain("refineToken: 42"); // refineToken in body
    expect(msg).toContain("stop-x"); // focusedStableId
  });

  it("requests refineToken=42 echo verbatim in trailing instruction (echo invariant)", () => {
    const msg = buildRefineUserMessage(slim, "any", 0, 42);
    expect(msg).toMatch(/Echo refineToken=42 verbatim/);
  });
});
