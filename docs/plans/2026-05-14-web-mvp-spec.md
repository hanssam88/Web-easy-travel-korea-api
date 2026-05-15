# Web MVP Spec

## Goal
Build the smallest useful web MVP inside `easy-travel-korea-api`: a no-login quiz that generates a one-day Korea travel course and shows the route on a map or map fallback.

## Scope
- Include: quiz, trip generation request, four-stop course normalization, map markers, route line, course list, loading and empty states.
- Exclude: login, signup, accounts, payment, reservation, admin, saved trips, refine chat, multi-day editor.

## Architecture
- Web UI lives in the existing Next.js app router under `src/app`.
- The browser submits quiz answers to a web-facing route. The route keeps server-only secrets off the client and reuses the existing trip schema and generation behavior.
- Course selection converts `Trip.days[].stops[]` into four display categories: attraction, restaurant, culture, cafe.
- Course ranking uses available `rating`, `reviewCount`, `distanceMin`, and original stop order. Missing fields are tolerated with conservative defaults.
- Map rendering uses Google Maps JavaScript API when `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` is present. Without a key, the UI shows a non-interactive route fallback so the MVP remains usable.

## Existing Context
- Flutter already has a five-step quiz in `easy-travel-korea/lib/screens/quiz_screen.dart`.
- Flutter has a placeholder route renderer in `easy-travel-korea/lib/widgets/trip_map.dart`.
- Backend already exposes `TripSchema`, `StopSchema`, Naver hydration, and `/api/generate-trip`.
- Existing `/api/generate-trip` requires `x-api-key`; browser code must not expose `API_SECRET_KEY`.

## Success Criteria
- Visiting `/` shows the quiz immediately.
- Completing the quiz returns a route in this order: travel spot, restaurant, culture/experience, cafe.
- Each selected place has a marker in the map area.
- Places are connected in the selected order.
- The list shows name, category, rating/review count when present, and distance when present.
- Missing Google Maps key does not block the MVP.
- Checklist items are updated after verified implementation steps.

## Risks
- API key and server-only secret separation must stay intact.
- Existing Naver Local Search often cannot provide rating/review count; the scoring logic must handle missing data.
- AI-generated stops may not include clear restaurant/cafe/category labels. The MVP must infer categories from `kindEn` and text fields, then fall back to original order.
