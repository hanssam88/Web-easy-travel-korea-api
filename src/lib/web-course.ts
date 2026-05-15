import type { Stop, Trip } from "@/lib/schemas";

export type WebCourseCategory = "attraction" | "restaurant" | "culture" | "cafe";

export interface WebCoursePlace {
  category: WebCourseCategory;
  categoryLabel: string;
  stableId: string;
  name: string;
  nameKo?: string;
  lat: number;
  lng: number;
  kindEn: string;
  blurb: string;
  whyText: string;
  rating?: number;
  reviewCount?: number;
  distanceMin?: number;
  reviewSourceUrl?: string;
}

export interface GooglePlaceAttribution {
  provider?: string;
  providerURI?: string;
}

export interface GooglePlacePhotoDetail {
  uri: string;
  width?: number;
  height?: number;
  attributions: GooglePlaceAttribution[];
}

export interface GooglePlaceReviewDetail {
  author?: string;
  rating?: number;
  text?: string;
  relativeTime?: string;
}

export interface GoogleMoney {
  currencyCode?: string;
  units?: number | string;
  nanos?: number;
}

export interface GooglePriceRange {
  startPrice?: GoogleMoney;
  endPrice?: GoogleMoney;
}

export interface GooglePlaceCandidate {
  displayName?: string;
  formattedAddress?: string;
  lat?: number;
  lng?: number;
}

export interface GooglePlaceDetail {
  displayName?: string;
  primaryType?: string;
  primaryTypeDisplayName?: string;
  types?: string[];
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  googleMapsURI?: string;
  websiteURI?: string;
  editorialSummary?: string;
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  priceRangeText?: string;
  plusCode?: string;
  businessStatus?: string;
  isReservable?: boolean;
  openingHours: string[];
  photos: GooglePlacePhotoDetail[];
  reviews: GooglePlaceReviewDetail[];
  foodAndVisitInfo: string[];
  paymentInfo: string[];
  parkingInfo: string[];
  accessibilityInfo: string[];
}

export interface RawGooglePlaceDetail {
  displayName?: string;
  primaryType?: string;
  primaryTypeDisplayName?: string;
  types?: string[];
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  googleMapsURI?: string;
  websiteURI?: string;
  editorialSummary?: string;
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  priceRange?: GooglePriceRange;
  regularOpeningHours?: {
    weekdayDescriptions?: string[];
  };
  plusCode?: {
    compoundCode?: string;
    globalCode?: string;
  };
  businessStatus?: string;
  isReservable?: boolean | null;
  paymentOptions?: {
    acceptsCashOnly?: boolean | null;
    acceptsCreditCards?: boolean | null;
    acceptsDebitCards?: boolean | null;
    acceptsNFC?: boolean | null;
  };
  parkingOptions?: {
    hasFreeParkingLot?: boolean | null;
    hasFreeStreetParking?: boolean | null;
    hasPaidParkingLot?: boolean | null;
    hasPaidStreetParking?: boolean | null;
    hasValetParking?: boolean | null;
  };
  accessibilityOptions?: {
    hasWheelchairAccessibleEntrance?: boolean | null;
    hasWheelchairAccessibleParking?: boolean | null;
    hasWheelchairAccessibleRestroom?: boolean | null;
    hasWheelchairAccessibleSeating?: boolean | null;
  };
  photos?: GooglePlacePhotoDetail[];
  reviews?: Array<{
    author?: string;
    rating?: number;
    text?: string;
    relativePublishTimeDescription?: string;
  }>;
  foodAndVisitInfo?: string[];
}

export function buildGoogleMapsPlaceUrl(
  place: Pick<WebCoursePlace, "name" | "lat" | "lng">,
): string {
  const query = encodeURIComponent(`${place.name} ${place.lat},${place.lng}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

export function buildGooglePlacesTextQuery(
  place: Pick<WebCoursePlace, "name" | "lat" | "lng">,
): string {
  return `${place.name} ${place.lat},${place.lng}`;
}

export function buildGooglePlacesFallbackQueries(
  place: Pick<WebCoursePlace, "name" | "lat" | "lng" | "kindEn">,
): string[] {
  const romanizedName = romanizeKoreanText(place.name);
  return [
    `${romanizedName} Seoul`,
    `${romanizedName} Seoul Gangnam`,
    `${place.kindEn} Seoul ${place.lat},${place.lng}`,
  ].filter((query, index, queries) => query.trim() && queries.indexOf(query) === index);
}

export function buildPlaceSummaryText(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= 120) return trimmed;
  return `${trimmed.slice(0, 117)}...`;
}

export function romanizeKoreanText(text: string): string {
  return text
    .split("")
    .map(romanizeCharacter)
    .join("")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function selectBestGooglePlaceCandidate<T extends GooglePlaceCandidate>(
  place: Pick<WebCoursePlace, "name" | "lat" | "lng">,
  candidates: T[],
): T | undefined {
  return candidates
    .slice()
    .sort(
      (a, b) =>
        scoreGooglePlaceCandidate(place, b) - scoreGooglePlaceCandidate(place, a),
    )[0];
}

export function formatGooglePriceRange(priceRange: GooglePriceRange | undefined): string | undefined {
  const start = formatGoogleMoney(priceRange?.startPrice);
  const end = formatGoogleMoney(priceRange?.endPrice, { omitCurrencySymbol: true });
  if (start && end) return `${start}~${end}`;
  if (start) return `${start}+`;
  return undefined;
}

export function normalizeGooglePlaceDetail(
  detail: RawGooglePlaceDetail,
): GooglePlaceDetail {
  const normalized: GooglePlaceDetail = {
    openingHours: detail.regularOpeningHours?.weekdayDescriptions ?? [],
    photos: detail.photos ?? [],
    reviews:
      detail.reviews?.map((review) => ({
        author: review.author,
        rating: review.rating,
        text: review.text,
        relativeTime: review.relativePublishTimeDescription,
      })) ?? [],
    foodAndVisitInfo: detail.foodAndVisitInfo ?? [],
    paymentInfo: buildPaymentInfo(detail.paymentOptions),
    parkingInfo: buildParkingInfo(detail.parkingOptions),
    accessibilityInfo: buildAccessibilityInfo(detail.accessibilityOptions),
  };
  assignIfDefined(normalized, "displayName", detail.displayName);
  assignIfDefined(normalized, "primaryType", detail.primaryType);
  assignIfDefined(normalized, "primaryTypeDisplayName", detail.primaryTypeDisplayName);
  assignIfDefined(normalized, "types", detail.types);
  assignIfDefined(normalized, "formattedAddress", detail.formattedAddress);
  assignIfDefined(normalized, "nationalPhoneNumber", detail.nationalPhoneNumber);
  assignIfDefined(normalized, "googleMapsURI", detail.googleMapsURI);
  assignIfDefined(normalized, "websiteURI", detail.websiteURI);
  assignIfDefined(normalized, "editorialSummary", detail.editorialSummary);
  assignIfDefined(normalized, "rating", detail.rating);
  assignIfDefined(normalized, "userRatingCount", detail.userRatingCount);
  assignIfDefined(normalized, "priceLevel", detail.priceLevel);
  assignIfDefined(normalized, "priceRangeText", formatGooglePriceRange(detail.priceRange));
  assignIfDefined(normalized, "plusCode", detail.plusCode?.compoundCode ?? detail.plusCode?.globalCode);
  assignIfDefined(normalized, "businessStatus", detail.businessStatus);
  if (typeof detail.isReservable === "boolean") {
    normalized.isReservable = detail.isReservable;
  }
  return normalized;
}

function scoreGooglePlaceCandidate(
  place: Pick<WebCoursePlace, "name" | "lat" | "lng">,
  candidate: GooglePlaceCandidate,
): number {
  const nameScore = scoreNameMatch(place.name, candidate.displayName);
  const distanceMeters =
    typeof candidate.lat === "number" && typeof candidate.lng === "number"
      ? calculateDistanceMeters(place.lat, place.lng, candidate.lat, candidate.lng)
      : 5000;
  const distanceScore = Math.max(0, 100 - distanceMeters / 10);
  return nameScore + distanceScore;
}

function scoreNameMatch(placeName: string, candidateName: string | undefined): number {
  if (!candidateName) return 0;
  const source = normalizeName(placeName);
  const candidate = normalizeName(candidateName);
  if (source === candidate) return 300;
  if (candidate.includes(source) || source.includes(candidate)) return 220;
  const sourceTokens = new Set(source.split(" ").filter(Boolean));
  const matchingTokens = candidate
    .split(" ")
    .filter((token) => sourceTokens.has(token)).length;
  return matchingTokens * 60;
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9가-힣\s]/g, " ").replace(/\s+/g, " ").trim();
}

function calculateDistanceMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const earthRadiusMeters = 6371000;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function formatGoogleMoney(
  money: GoogleMoney | undefined,
  options: { omitCurrencySymbol?: boolean } = {},
): string | undefined {
  if (!money || money.units === undefined) return undefined;
  const units = Number(money.units);
  if (!Number.isFinite(units)) return undefined;
  const symbol = options.omitCurrencySymbol ? "" : currencySymbol(money.currencyCode);
  return `${symbol}${new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(units)}`;
}

function currencySymbol(currencyCode: string | undefined): string {
  if (currencyCode === "KRW") return "₩";
  if (currencyCode === "USD") return "$";
  if (currencyCode === "JPY") return "¥";
  if (currencyCode === "EUR") return "€";
  return currencyCode ? `${currencyCode} ` : "";
}

function buildPaymentInfo(options: RawGooglePlaceDetail["paymentOptions"]): string[] {
  return [
    options?.acceptsCashOnly ? "Cash only" : null,
    options?.acceptsCreditCards ? "Credit cards" : null,
    options?.acceptsDebitCards ? "Debit cards" : null,
    options?.acceptsNFC ? "NFC payments" : null,
  ].filter((item): item is string => item !== null);
}

function buildParkingInfo(options: RawGooglePlaceDetail["parkingOptions"]): string[] {
  return [
    options?.hasFreeParkingLot ? "Free parking lot" : null,
    options?.hasFreeStreetParking ? "Free street parking" : null,
    options?.hasPaidParkingLot ? "Paid parking lot" : null,
    options?.hasPaidStreetParking ? "Paid street parking" : null,
    options?.hasValetParking ? "Valet parking" : null,
  ].filter((item): item is string => item !== null);
}

function buildAccessibilityInfo(options: RawGooglePlaceDetail["accessibilityOptions"]): string[] {
  return [
    options?.hasWheelchairAccessibleEntrance ? "Wheelchair accessible entrance" : null,
    options?.hasWheelchairAccessibleParking ? "Wheelchair accessible parking" : null,
    options?.hasWheelchairAccessibleRestroom ? "Wheelchair accessible restroom" : null,
    options?.hasWheelchairAccessibleSeating ? "Wheelchair accessible seating" : null,
  ].filter((item): item is string => item !== null);
}

function assignIfDefined<T extends object, K extends keyof T>(target: T, key: K, value: T[K] | undefined) {
  if (value !== undefined) {
    target[key] = value;
  }
}

const HANGUL_BASE = 0xac00;
const HANGUL_LAST = 0xd7a3;
const HANGUL_MEDIALS = 21;
const HANGUL_FINALS = 28;
const INITIAL_ROMANIZATION = [
  "g",
  "kk",
  "n",
  "d",
  "tt",
  "r",
  "m",
  "b",
  "pp",
  "s",
  "ss",
  "",
  "j",
  "jj",
  "ch",
  "k",
  "t",
  "p",
  "h",
];
const MEDIAL_ROMANIZATION = [
  "a",
  "ae",
  "ya",
  "yae",
  "eo",
  "e",
  "yeo",
  "ye",
  "o",
  "wa",
  "wae",
  "oe",
  "yo",
  "u",
  "wo",
  "we",
  "wi",
  "yu",
  "eu",
  "ui",
  "i",
];
const FINAL_ROMANIZATION = [
  "",
  "k",
  "k",
  "ks",
  "n",
  "nj",
  "nh",
  "t",
  "l",
  "lk",
  "lm",
  "lb",
  "ls",
  "lt",
  "lp",
  "lh",
  "m",
  "p",
  "ps",
  "t",
  "t",
  "ng",
  "t",
  "t",
  "k",
  "t",
  "p",
  "t",
];

function romanizeCharacter(character: string): string {
  const code = character.charCodeAt(0);
  if (code < HANGUL_BASE || code > HANGUL_LAST) {
    return character;
  }
  const offset = code - HANGUL_BASE;
  const initialIndex = Math.floor(offset / (HANGUL_MEDIALS * HANGUL_FINALS));
  const medialIndex = Math.floor((offset % (HANGUL_MEDIALS * HANGUL_FINALS)) / HANGUL_FINALS);
  const finalIndex = offset % HANGUL_FINALS;
  return `${INITIAL_ROMANIZATION[initialIndex]}${MEDIAL_ROMANIZATION[medialIndex]}${FINAL_ROMANIZATION[finalIndex]}`;
}

const CATEGORY_ORDER: WebCourseCategory[] = [
  "attraction",
  "restaurant",
  "culture",
  "cafe",
];

const CATEGORY_LABELS: Record<WebCourseCategory, string> = {
  attraction: "Travel spot",
  restaurant: "Restaurant",
  culture: "Culture",
  cafe: "Coffee shop",
};

const CATEGORY_KEYWORDS: Record<WebCourseCategory, string[]> = {
  attraction: [
    "palace",
    "park",
    "landmark",
    "view",
    "observatory",
    "village",
    "market",
    "temple",
    "street",
    "spot",
    "attraction",
  ],
  restaurant: [
    "restaurant",
    "food",
    "bbq",
    "kitchen",
    "dining",
    "lunch",
    "dinner",
    "bistro",
  ],
  culture: [
    "museum",
    "gallery",
    "culture",
    "experience",
    "theater",
    "exhibition",
    "workshop",
    "hanbok",
  ],
  cafe: ["cafe", "coffee", "bakery", "dessert", "tea"],
};

const MVP_FALLBACK_PLACES: Record<WebCourseCategory, WebCoursePlace> = {
  attraction: {
    category: "attraction",
    categoryLabel: CATEGORY_LABELS.attraction,
    stableId: "mvp-fallback-gyeongbokgung-palace",
    name: "Gyeongbokgung Palace",
    nameKo: "경복궁",
    lat: 37.579617,
    lng: 126.977041,
    kindEn: "palace",
    blurb: "A landmark Joseon palace in central Seoul.",
    whyText: "A reliable first stop for orientation, photos, and Korean history.",
    rating: 4.6,
    reviewCount: 42000,
    distanceMin: 0,
  },
  restaurant: {
    category: "restaurant",
    categoryLabel: CATEGORY_LABELS.restaurant,
    stableId: "mvp-fallback-gwangjang-market",
    name: "Gwangjang Market",
    nameKo: "광장시장",
    lat: 37.570039,
    lng: 126.999603,
    kindEn: "market restaurant",
    blurb: "A classic Seoul food market for casual Korean dishes.",
    whyText: "It gives testers an easy lunch stop with plenty of local food options.",
    rating: 4.2,
    reviewCount: 25000,
    distanceMin: 15,
  },
  culture: {
    category: "culture",
    categoryLabel: CATEGORY_LABELS.culture,
    stableId: "mvp-fallback-national-folk-museum",
    name: "National Folk Museum of Korea",
    nameKo: "국립민속박물관",
    lat: 37.581611,
    lng: 126.979137,
    kindEn: "museum culture",
    blurb: "A museum covering Korean everyday life and traditions.",
    whyText: "It adds a clear culture stop close to the main palace area.",
    rating: 4.5,
    reviewCount: 6000,
    distanceMin: 10,
  },
  cafe: {
    category: "cafe",
    categoryLabel: CATEGORY_LABELS.cafe,
    stableId: "mvp-fallback-cafe-onion-anguk",
    name: "Cafe Onion Anguk",
    nameKo: "카페 어니언 안국",
    lat: 37.577535,
    lng: 126.986246,
    kindEn: "coffee shop cafe",
    blurb: "A popular hanok-style coffee shop near Anguk.",
    whyText: "It works well as a final coffee stop after a compact Seoul route.",
    rating: 4.1,
    reviewCount: 8000,
    distanceMin: 12,
  },
};

interface Candidate {
  stop: Stop;
  index: number;
}

export function buildWebCourse(trip: Trip): WebCoursePlace[] {
  const candidates = trip.days
    .flatMap((day) => day.stops)
    .map((stop, index) => ({ stop, index }));
  const used = new Set<string>();
  const selected: WebCoursePlace[] = [];

  for (const category of CATEGORY_ORDER) {
    const match = chooseBestCandidate(
      candidates.filter(
        (candidate) =>
          !used.has(candidate.stop.stableId) &&
          candidateMatchesCategory(candidate.stop, category),
      ),
    );

    const fallback =
      match ??
      candidates.find((candidate) => !used.has(candidate.stop.stableId));

    if (fallback) {
      used.add(fallback.stop.stableId);
      selected.push(toWebCoursePlace(fallback.stop, category));
      continue;
    }

    selected.push(MVP_FALLBACK_PLACES[category]);
  }

  return selected;
}

function chooseBestCandidate(candidates: Candidate[]): Candidate | undefined {
  return candidates
    .slice()
    .sort((a, b) => scoreCandidate(b) - scoreCandidate(a) || a.index - b.index)[0];
}

function scoreCandidate(candidate: Candidate): number {
  const { stop, index } = candidate;
  const ratingScore = (stop.rating ?? 0) * 100;
  const reviewScore = Math.log10((stop.reviewCount ?? 0) + 1) * 10;
  const distancePenalty = (stop.distanceMin ?? 20) * 1.5;
  const orderPenalty = index * 0.1;
  return ratingScore + reviewScore - distancePenalty - orderPenalty;
}

function candidateMatchesCategory(stop: Stop, category: WebCourseCategory): boolean {
  const haystack = `${stop.kindEn} ${stop.name} ${stop.blurb} ${stop.whyText}`.toLowerCase();
  return CATEGORY_KEYWORDS[category].some((keyword) => haystack.includes(keyword));
}

function toWebCoursePlace(stop: Stop, category: WebCourseCategory): WebCoursePlace {
  return {
    category,
    categoryLabel: CATEGORY_LABELS[category],
    stableId: stop.stableId,
    name: stop.name,
    nameKo: stop.nameKo,
    lat: stop.lat,
    lng: stop.lng,
    kindEn: stop.kindEn,
    blurb: stop.blurb,
    whyText: stop.whyText,
    rating: stop.rating,
    reviewCount: stop.reviewCount,
    distanceMin: stop.distanceMin,
    reviewSourceUrl: stop.reviewSourceUrl,
  };
}
