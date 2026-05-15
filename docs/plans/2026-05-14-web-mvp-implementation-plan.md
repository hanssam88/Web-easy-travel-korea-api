# Web MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a no-login web MVP that turns quiz answers into a four-stop travel route and renders it on a map or fallback route view.

**Architecture:** Add focused web helpers and React components to the existing Next.js API repo. Keep secret-bearing trip generation on the server, keep route scoring as pure TypeScript, and keep map rendering isolated in one client component.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript, Vitest, Google Maps JavaScript API loaded from a plain script tag.

---

## File Structure
- `WEB_MVP_CHECKLIST.md`: user-facing progress checklist.
- `docs/plans/2026-05-14-web-mvp-spec.md`: short accepted spec.
- `src/lib/web-course.ts`: pure route normalization, category inference, and score logic.
- `src/__tests__/lib/web-course.test.ts`: TDD coverage for route selection.
- `src/app/api/web-generate-course/route.ts`: browser-safe API route that accepts quiz answers and returns normalized course data.
- `src/app/page.tsx`: no-login web MVP screen.
- `src/app/web-mvp-client.tsx`: interactive quiz, submission, and result state.
- `src/app/web-map.tsx`: Google Maps script loading, markers, polyline, and fallback route display.
- `src/app/globals.css`: minimal responsive UI styling.
- `src/app/layout.tsx`: required app shell and metadata.

## Task 1: Course Normalization
- [ ] Write `src/__tests__/lib/web-course.test.ts` for four category selection and score ordering.
- [ ] Run `npm run test -- src/__tests__/lib/web-course.test.ts` and verify it fails because `src/lib/web-course.ts` does not exist.
- [ ] Implement `src/lib/web-course.ts`.
- [ ] Re-run the focused test and verify it passes.

## Task 2: Web API Route
- [ ] Write tests or focused type checks for `buildCourseFromTrip` behavior used by the route.
- [ ] Add `src/app/api/web-generate-course/route.ts` that validates `QuizSchema`, calls existing trip generation logic without exposing `API_SECRET_KEY`, and returns normalized course data.
- [ ] Verify invalid quiz input returns `400`.
- [ ] Verify mock generation can return a course with `ANTHROPIC_MOCK=1`.

## Task 3: Web UI
- [ ] Add `src/app/layout.tsx`, `src/app/page.tsx`, and `src/app/web-mvp-client.tsx`.
- [ ] Implement the quiz as the first screen with no auth gate.
- [ ] Submit to `/api/web-generate-course`.
- [ ] Render loading, error, empty, and result states.

## Task 4: Map And Fallback
- [ ] Add `src/app/web-map.tsx`.
- [ ] If `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` exists, render Google markers and route polyline.
- [ ] If the key is missing or Google fails to load, render the fallback route line.
- [ ] Show route order consistently with the course list.

## Task 5: Verification And Checklist
- [ ] Run `npm run test`.
- [ ] Run `npm run typecheck`.
- [ ] Run `npm run build`.
- [ ] Update `WEB_MVP_CHECKLIST.md` only for items verified by the commands above.
