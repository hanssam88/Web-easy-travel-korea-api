# Web MVP Checklist

## 0. Repository And Context
- [x] `easy-travel-korea` 저장소 구조 확인
- [x] `easy-travel-korea-api` 저장소 구조 확인
- [x] 기존 지도/장소/추천/코스 생성 관련 코드 확인
- [x] 웹 구현에 재사용 가능한 API 또는 데이터 구조 정리

## 1. Minimal Web App Setup
- [x] Next.js 웹 첫 화면 구성
- [x] 로그인 없이 퀴즈부터 시작하도록 구성
- [x] 웹 MVP용 서버 라우트 또는 데이터 흐름 구성

## 2. Travel Style Quiz
- [x] 최소 질문 목록 정의
- [x] 여행 스타일 결과 타입 정의
- [x] 퀴즈 선택 상태 구현
- [x] 퀴즈 완료 시 추천 요청 흐름 연결

## 3. Place Data And Recommendation Logic
- [x] 기존 `Trip`/`Stop` 응답을 웹 코스 구조로 정규화
- [x] 장소 카테고리 정의: 관광지, 식당, 문화/체험, 카페
- [x] 리뷰 점수 기반 정렬 로직 구현
- [x] 거리 기반 정렬 또는 가중치 로직 구현
- [x] 퀴즈 결과와 장소 카테고리를 연결하는 최소 추천 로직 구현
- [x] 카테고리별 추천 장소 1개 이상 반환

## 4. Map Integration
- [x] Google Maps JavaScript API 방식으로 지도 선택
- [x] 지도 API 키/환경변수 설정 방식 정리
- [x] 지도 컴포넌트 구현
- [x] 추천 장소 좌표를 지도에 마커로 표시
- [x] 추천 순서대로 마커를 선으로 연결
- [x] 지도 키가 없을 때 fallback 코스 시각화 표시

## 5. Generated Travel Course UI
- [x] 지도 아래 또는 옆에 추천 코스 리스트 표시
- [x] 코스 순서 표시: 여행할 곳 -> 식당 -> 문화/체험 -> 커피숍
- [x] 장소명, 카테고리, 리뷰 점수, 거리 정보 표시
- [x] 추천 결과가 없을 때 빈 상태 표시
- [x] 로딩 상태 표시

## 6. Verification
- [x] 퀴즈 완료 후 지도 또는 fallback route에 마커가 표시되는지 확인
- [x] 마커가 추천 순서대로 선으로 연결되는지 확인
- [x] 리뷰와 거리 로직이 추천 결과에 반영되는지 확인
- [x] `/api/web-generate-course`가 4개 좌표 포함 코스를 반환하는지 확인
- [x] 모바일 화면에서도 핵심 흐름이 사용 가능한지 확인
- [x] 실제 `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` 설정 상태에서 Google Map 마커/선/bounds 확인
- [x] `npm run test` 실행
- [x] `npm run typecheck` 실행
- [x] `npm run lint` 실행
- [x] `npm run build` 실행

## 7. Place Detail Depth
- [ ] Course place rows are clickable after route generation
- [ ] Clicking a place opens a one-depth detail view
- [ ] Detail view shows name, category, recommendation reason, description, rating, reviews, and distance
- [ ] Detail view shows a focused Google Map or fallback map for the selected place
- [ ] Detail view provides an external Google Maps link with a new-tab target
- [ ] Back returns to the full generated course list and route map
- [ ] Starting a new generation clears the selected place
- [ ] Mobile detail view keeps the map, content, and Back button readable without overlap

## 8. Rich Place Detail
- [ ] Detail view loads Google Places information only for the selected place
- [ ] Detail view shows Google Maps photos when available
- [ ] Detail view shows a no-photo fallback when photos are unavailable
- [ ] Detail view shows overview fields such as address, Google rating, website, and opening hours when available
- [ ] Detail view shows visitor review cards when Google reviews are available
- [ ] Food and cafe places show food and visit info when Google attributes are available
- [ ] Missing or invalid Google Maps key does not break the detail view
- [ ] Mobile detail view keeps photos, reviews, map, and Back button readable without overlap
