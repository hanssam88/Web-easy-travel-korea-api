"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { loadGooglePlaces, WebMap } from "@/app/web-map";
import {
  buildGoogleMapsPlaceUrl,
  buildGooglePlacesFallbackQueries,
  buildGooglePlacesTextQuery,
  normalizeGooglePlaceDetail,
  selectBestGooglePlaceCandidate,
  type GooglePlaceAttribution,
  type GooglePlaceDetail,
  type GooglePriceRange,
  type GooglePlacePhotoDetail,
  type WebCoursePlace,
} from "@/lib/web-course";

type Vibe = "foodie" | "culture" | "nature" | "nightlife";
type Budget = "low" | "mid" | "high";
type Pace = "relaxed" | "balanced" | "packed";

interface WebCourseResponse {
  trip: {
    id: string;
    title: string;
    totalBudget: number;
    vibesSummary: string;
  };
  course: WebCoursePlace[];
}

const vibeOptions: Array<{ value: Vibe; label: string; hint: string }> = [
  { value: "foodie", label: "Foodie", hint: "Markets, local meals, cafes" },
  { value: "culture", label: "Culture", hint: "Palaces, museums, workshops" },
  { value: "nature", label: "Nature", hint: "Parks, views, slower walks" },
  { value: "nightlife", label: "Nightlife", hint: "Bright streets and late stops" },
];

const budgetOptions: Array<{ value: Budget; label: string }> = [
  { value: "low", label: "Budget" },
  { value: "mid", label: "Standard" },
  { value: "high", label: "Premium" },
];

const paceOptions: Array<{ value: Pace; label: string }> = [
  { value: "relaxed", label: "Relaxed" },
  { value: "balanced", label: "Balanced" },
  { value: "packed", label: "Packed" },
];

const GOOGLE_PLACE_SEARCH_FIELDS = [
  "id",
  "displayName",
  "formattedAddress",
  "location",
] as const;
const GOOGLE_PLACE_CORE_DETAIL_FIELDS = [
  "displayName",
  "primaryType",
  "primaryTypeDisplayName",
  "types",
  "formattedAddress",
  "nationalPhoneNumber",
  "googleMapsURI",
  "websiteURI",
  "editorialSummary",
  "rating",
  "userRatingCount",
  "priceLevel",
  "priceRange",
  "regularOpeningHours",
  "plusCode",
  "businessStatus",
  "photos",
  "reviews",
] as const;
const GOOGLE_PLACE_OPTIONAL_DETAIL_FIELDS = [
  "isReservable",
  "paymentOptions",
  "parkingOptions",
  "accessibilityOptions",
  "hasDineIn",
  "hasTakeout",
  "hasDelivery",
  "hasOutdoorSeating",
  "servesBreakfast",
  "servesLunch",
  "servesDinner",
  "servesCoffee",
  "servesDessert",
  "servesVegetarianFood",
] as const;

export function WebMvpClient({ googleMapsApiKey }: { googleMapsApiKey?: string }) {
  const [selectedVibes, setSelectedVibes] = useState<Vibe[]>(["foodie", "culture"]);
  const [budget, setBudget] = useState<Budget>("mid");
  const [pace, setPace] = useState<Pace>("balanced");
  const [result, setResult] = useState<WebCourseResponse | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<WebCoursePlace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const canSubmit = selectedVibes.length > 0 && !isLoading;
  const routeSummary = useMemo(
    () => result?.course.map((place) => place.categoryLabel).join(" -> "),
    [result],
  );
  const handleSelectPlace = useCallback((place: WebCoursePlace) => {
    setSelectedPlace(place);
  }, []);

  function toggleVibe(vibe: Vibe) {
    setSelectedVibes((current) => {
      if (current.includes(vibe)) return current.filter((item) => item !== vibe);
      if (current.length >= 3) return current;
      return [...current, vibe];
    });
  }

  async function submitQuiz() {
    if (!canSubmit) return;
    setSelectedPlace(null);
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/web-generate-course", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          days: 1,
          vibes: selectedVibes,
          budget,
          pace,
          dietary: [],
        }),
      });
      const body = (await response.json()) as WebCourseResponse | { error?: string };
      if (!response.ok) {
        throw new Error("error" in body && body.error ? body.error : "REQUEST_FAILED");
      }
      setResult(body as WebCourseResponse);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "REQUEST_FAILED");
      setResult(null);
      setSelectedPlace(null);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="appShell">
      <section className="quizPanel" aria-label="Travel style quiz">
        <div className="brandBlock">
          <p className="eyebrow">Easy Travel Korea</p>
          <h1>Build a one-day Korea route</h1>
          <p>
            Pick a travel style and get a simple route with a travel spot, restaurant,
            culture stop, and coffee shop.
          </p>
        </div>

        <div className="controlGroup">
          <div className="groupHeader">
            <span>Vibe</span>
            <small>Pick 1 to 3</small>
          </div>
          <div className="vibeGrid">
            {vibeOptions.map((option) => {
              const selected = selectedVibes.includes(option.value);
              return (
                <button
                  key={option.value}
                  className={selected ? "optionCard selected" : "optionCard"}
                  type="button"
                  onClick={() => toggleVibe(option.value)}
                >
                  <span>{option.label}</span>
                  <small>{option.hint}</small>
                </button>
              );
            })}
          </div>
        </div>

        <SegmentedControl
          label="Budget"
          value={budget}
          options={budgetOptions}
          onChange={setBudget}
        />
        <SegmentedControl
          label="Pace"
          value={pace}
          options={paceOptions}
          onChange={setPace}
        />

        <button className="primaryAction" type="button" onClick={submitQuiz} disabled={!canSubmit}>
          {isLoading ? "Generating route..." : "Generate route"}
        </button>
        {error ? <p className="errorText">Route generation failed: {error}</p> : null}
      </section>

      <section className="resultPanel" aria-label="Generated route">
        {selectedPlace ? (
          <PlaceDetail
            googleMapsApiKey={googleMapsApiKey}
            place={selectedPlace}
            title={result?.trip.title ?? "Generated course"}
            onBack={() => setSelectedPlace(null)}
          />
        ) : (
          <>
            <div className="resultHeader">
              <div>
                <p className="eyebrow">Generated course</p>
                <h2>{result?.trip.title ?? "Your route appears here"}</h2>
              </div>
              {routeSummary ? <span className="routeChip">{routeSummary}</span> : null}
            </div>

            <WebMap
              places={result?.course ?? []}
              googleMapsApiKey={googleMapsApiKey}
              onPlaceSelect={handleSelectPlace}
            />

            <div className="courseList">
              {isLoading ? <RouteSkeleton /> : null}
              {!isLoading && !result ? (
                <div className="emptyState">
                  Answer the quiz to create a route. No login is required.
                </div>
              ) : null}
              {!isLoading &&
                result?.course.map((place, index) => (
                  <button
                    className="placeRow"
                    key={place.stableId}
                    type="button"
                    onClick={() => handleSelectPlace(place)}
                  >
                    <div className="placeIndex">{index + 1}</div>
                    <div>
                      <span className="categoryLabel">{place.categoryLabel}</span>
                      <h3>{place.name}</h3>
                      <p>{place.whyText}</p>
                      <div className="placeMeta">
                        <span>{place.kindEn}</span>
                        {place.rating ? <span>{place.rating.toFixed(1)} rating</span> : null}
                        {place.reviewCount ? <span>{place.reviewCount} reviews</span> : null}
                        {place.distanceMin ? <span>{place.distanceMin} min away</span> : null}
                      </div>
                    </div>
                  </button>
                ))}
            </div>
          </>
        )}
      </section>
    </main>
  );
}

function PlaceDetail({
  googleMapsApiKey,
  place,
  title,
  onBack,
}: {
  googleMapsApiKey?: string;
  place: WebCoursePlace;
  title: string;
  onBack: () => void;
}) {
  const googleMapsUrl = buildGoogleMapsPlaceUrl(place);

  return (
    <>
      <div className="resultHeader detailHeader">
        <button className="backButton" type="button" onClick={onBack}>
          Back
        </button>
        <div>
          <p className="eyebrow">{title}</p>
          <h2>{place.name}</h2>
          {place.nameKo ? <p className="detailNameKo">{place.nameKo}</p> : null}
        </div>
      </div>

      <WebMap places={[place]} googleMapsApiKey={googleMapsApiKey} mode="place" />

      <div className="placeDetailBody">
        <div className="detailTitleRow">
          <span className="categoryLabel">{place.categoryLabel}</span>
          <a href={googleMapsUrl} target="_blank" rel="noreferrer">
            Open in Google Maps
          </a>
        </div>
        <p className="detailWhy">{place.whyText}</p>
        <p className="detailBlurb">{place.blurb}</p>
        <div className="placeMeta detailMeta">
          <span>{place.kindEn}</span>
          {place.rating ? <span>{place.rating.toFixed(1)} rating</span> : null}
          {place.reviewCount ? <span>{place.reviewCount} reviews</span> : null}
          {place.distanceMin ? <span>{place.distanceMin} min away</span> : null}
        </div>
        <GooglePlaceEnrichment
          key={`${place.stableId}-${googleMapsApiKey ?? "no-key"}`}
          googleMapsApiKey={googleMapsApiKey}
          place={place}
        />
      </div>
    </>
  );
}

function GooglePlaceEnrichment({
  googleMapsApiKey,
  place,
}: {
  googleMapsApiKey?: string;
  place: WebCoursePlace;
}) {
  const [detailState, setDetailState] = useState<{
    detail: GooglePlaceDetail | null;
    status: "loading" | "ready" | "empty" | "error";
    errorMessage?: string;
  }>(() => ({
    detail: null,
    status: googleMapsApiKey ? "loading" : "empty",
  }));

  useEffect(() => {
    if (!googleMapsApiKey) return;

    let cancelled = false;

    fetchGooglePlaceDetail(googleMapsApiKey, place)
      .then((nextDetail) => {
        if (cancelled) return;
        setDetailState({
          detail: nextDetail,
          status: nextDetail ? "ready" : "empty",
        });
      })
      .catch((caught) => {
        if (cancelled) return;
        setDetailState({
          detail: null,
          status: "error",
          errorMessage: formatCaughtError(caught),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [googleMapsApiKey, place]);

  if (detailState.status === "loading") {
    return (
      <section className="detailSection" aria-label="Google Maps place details">
        <h3>Google Maps details</h3>
        <div className="detailLoading">Loading photos and visitor details...</div>
      </section>
    );
  }

  if (!detailState.detail || detailState.status === "empty" || detailState.status === "error") {
    return (
      <section className="detailSection" aria-label="Google Maps place details">
        <h3>Google Maps details</h3>
        <p className="detailEmpty">
          {detailState.errorMessage ??
            "Google Maps photos and reviews are not available for this place yet."}
        </p>
      </section>
    );
  }

  return (
    <div className="detailSections">
      <section className="detailSection" aria-label="Google Maps photos">
        <div className="sectionHeader">
          <h3>Photos</h3>
          <span>Google Maps photos</span>
        </div>
        {detailState.detail.photos.length > 0 ? (
          <div className="photoStrip">
            {detailState.detail.photos.slice(0, 5).map((photo) => (
              <figure className="placePhoto" key={photo.uri}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.uri} alt={`${place.name} place photo`} />
                {photo.attributions.length > 0 ? (
                  <figcaption>{formatAttributions(photo.attributions)}</figcaption>
                ) : null}
              </figure>
            ))}
          </div>
        ) : (
          <p className="detailEmpty">Photos are not available for this place yet.</p>
        )}
      </section>

      <section className="detailSection" aria-label="Place overview">
        <h3>Overview</h3>
        <div className="overviewGrid">
          {detailState.detail.displayName ? (
            <DetailFact label="Google place" value={detailState.detail.displayName} />
          ) : null}
          {detailState.detail.primaryTypeDisplayName ? (
            <DetailFact label="Category" value={detailState.detail.primaryTypeDisplayName} />
          ) : null}
          {detailState.detail.formattedAddress ? (
            <DetailFact label="Address" value={detailState.detail.formattedAddress} />
          ) : null}
          {detailState.detail.nationalPhoneNumber ? (
            <DetailFact label="Phone" value={detailState.detail.nationalPhoneNumber} />
          ) : null}
          {detailState.detail.rating ? (
            <DetailFact
              label="Google rating"
              value={`${detailState.detail.rating.toFixed(1)}${
                detailState.detail.userRatingCount
                  ? ` (${detailState.detail.userRatingCount} reviews)`
                  : ""
              }`}
            />
          ) : null}
          {detailState.detail.priceRangeText ?? detailState.detail.priceLevel ? (
            <DetailFact
              label="Price"
              value={detailState.detail.priceRangeText ?? detailState.detail.priceLevel ?? ""}
            />
          ) : null}
          {detailState.detail.businessStatus ? (
            <DetailFact
              label="Status"
              value={formatBusinessStatus(detailState.detail.businessStatus)}
            />
          ) : null}
          {typeof detailState.detail.isReservable === "boolean" ? (
            <DetailFact
              label="Reservation"
              value={detailState.detail.isReservable ? "Reservable" : "Not marked reservable"}
            />
          ) : null}
          {detailState.detail.plusCode ? (
            <DetailFact label="Plus code" value={detailState.detail.plusCode} />
          ) : null}
          {detailState.detail.websiteURI ? (
            <a
              className="detailLink"
              href={detailState.detail.websiteURI}
              target="_blank"
              rel="noreferrer"
            >
              Website
            </a>
          ) : null}
          {detailState.detail.googleMapsURI ? (
            <a
              className="detailLink"
              href={detailState.detail.googleMapsURI}
              target="_blank"
              rel="noreferrer"
            >
              Google Maps profile
            </a>
          ) : null}
        </div>
        {detailState.detail.editorialSummary ? (
          <p className="detailBlurb">{detailState.detail.editorialSummary}</p>
        ) : null}
        {detailState.detail.openingHours.length > 0 ? (
          <details className="hoursDetails">
            <summary>Opening hours</summary>
            <ul>
              {detailState.detail.openingHours.map((hours) => (
                <li key={hours}>{hours}</li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {detailState.detail.foodAndVisitInfo.length > 0 ||
      detailState.detail.paymentInfo.length > 0 ||
      detailState.detail.parkingInfo.length > 0 ||
      detailState.detail.accessibilityInfo.length > 0 ? (
        <section className="detailSection" aria-label="Food and visit info">
          <h3>
            {place.category === "restaurant" || place.category === "cafe"
              ? "Food & visit info"
              : "Visit info"}
          </h3>
          <div className="placeMeta detailMeta">
            {[
              ...detailState.detail.foodAndVisitInfo,
              ...detailState.detail.paymentInfo,
              ...detailState.detail.parkingInfo,
              ...detailState.detail.accessibilityInfo,
            ].map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
        </section>
      ) : null}

      <section className="detailSection" aria-label="Visitor reviews">
        <h3>Visitor reviews</h3>
        {detailState.detail.reviews.length > 0 ? (
          <div className="reviewList">
            {detailState.detail.reviews.slice(0, 3).map((review, index) => (
              <article className="reviewCard" key={`${review.author ?? "review"}-${index}`}>
                <div className="reviewHeader">
                  <strong>{review.author ?? "Google Maps user"}</strong>
                  {review.rating ? <span>{review.rating.toFixed(1)} rating</span> : null}
                </div>
                {review.text ? <p>{review.text}</p> : <p>No review text provided.</p>}
                {review.relativeTime ? <small>{review.relativeTime}</small> : null}
              </article>
            ))}
          </div>
        ) : (
          <p className="detailEmpty">Visitor review text is not available for this place yet.</p>
        )}
      </section>
    </div>
  );
}

function DetailFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="detailFact">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

interface GooglePlacesLibrary {
  Place: {
    searchByText(request: {
      textQuery: string;
      fields: readonly string[];
      maxResultCount: number;
    }): Promise<{ places: GooglePlaceResult[] }>;
  };
}

interface GooglePlaceResult {
  fetchFields?: (request: { fields: readonly string[] }) => Promise<void>;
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
  location?: GoogleLatLngValue;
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
  photos?: GooglePlacePhoto[];
  reviews?: GooglePlaceReview[];
  hasDineIn?: boolean | null;
  hasTakeout?: boolean | null;
  hasDelivery?: boolean | null;
  hasOutdoorSeating?: boolean | null;
  servesBreakfast?: boolean | null;
  servesLunch?: boolean | null;
  servesDinner?: boolean | null;
  servesCoffee?: boolean | null;
  servesDessert?: boolean | null;
  servesVegetarianFood?: boolean | null;
}

class GooglePlaceDetailError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GooglePlaceDetailError";
  }
}

interface GoogleLatLngValue {
  lat?: number | (() => number);
  lng?: number | (() => number);
}

interface GooglePlacePhoto {
  getURI?: (options?: { maxWidth?: number; maxHeight?: number }) => string;
  getUrl?: (options?: { maxWidth?: number; maxHeight?: number }) => string;
  width?: number;
  height?: number;
  authorAttributions?: GooglePlaceAttribution[];
  attributions?: GooglePlaceAttribution[];
}

interface GooglePlaceReview {
  authorAttribution?: {
    displayName?: string;
  };
  author?: string;
  rating?: number;
  text?: string;
  relativePublishTimeDescription?: string;
}

async function fetchGooglePlaceDetail(
  googleMapsApiKey: string,
  place: WebCoursePlace,
): Promise<GooglePlaceDetail | null> {
  const placesLibrary = (await loadGooglePlaces(googleMapsApiKey)) as
    | GooglePlacesLibrary
    | undefined;
  if (!placesLibrary?.Place) {
    throw new GooglePlaceDetailError("Google Places library loaded without Place search support.");
  }

  const places = await searchGooglePlacesWithFallbacks(placesLibrary, place);
  const match = selectBestGooglePlaceCandidate(
    place,
    places.map((candidate) => ({
      candidate,
      displayName: candidate.displayName,
      formattedAddress: candidate.formattedAddress,
      ...extractGoogleLocation(candidate.location),
    })),
  )?.candidate;
  if (!match) return null;
  if (!match.fetchFields) {
    throw new GooglePlaceDetailError("Google Places result cannot fetch details.");
  }
  try {
    await match.fetchFields({ fields: GOOGLE_PLACE_CORE_DETAIL_FIELDS });
  } catch (error) {
    throw new GooglePlaceDetailError(
      `Google Places core details failed: ${formatCaughtError(error)}`,
    );
  }
  try {
    await match.fetchFields({ fields: GOOGLE_PLACE_OPTIONAL_DETAIL_FIELDS });
  } catch (error) {
    console.warn("Google Places optional detail fields failed", error);
  }

  return normalizeGooglePlaceDetail({
    displayName: match.displayName,
    primaryType: match.primaryType,
    primaryTypeDisplayName: match.primaryTypeDisplayName,
    types: match.types,
    formattedAddress: match.formattedAddress,
    nationalPhoneNumber: match.nationalPhoneNumber,
    googleMapsURI: match.googleMapsURI,
    websiteURI: match.websiteURI,
    editorialSummary: match.editorialSummary,
    rating: match.rating,
    userRatingCount: match.userRatingCount,
    priceLevel: match.priceLevel,
    priceRange: match.priceRange,
    regularOpeningHours: match.regularOpeningHours,
    plusCode: match.plusCode,
    businessStatus: match.businessStatus,
    isReservable: match.isReservable,
    paymentOptions: match.paymentOptions,
    parkingOptions: match.parkingOptions,
    accessibilityOptions: match.accessibilityOptions,
    photos: normalizeGooglePhotos(match.photos),
    reviews: match.reviews?.map((review) => ({
      author: review.authorAttribution?.displayName ?? review.author,
      rating: review.rating,
      text: review.text,
      relativePublishTimeDescription: review.relativePublishTimeDescription,
    })),
    foodAndVisitInfo: buildFoodAndVisitInfo(match),
  });
}

function formatCaughtError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return String(error);
}

function normalizeGooglePhotos(photos: GooglePlacePhoto[] | undefined): GooglePlacePhotoDetail[] {
  return (
    photos?.flatMap((photo) => {
        const uri = photo.getURI?.({ maxWidth: 720, maxHeight: 540 }) ?? photo.getUrl?.({ maxWidth: 720, maxHeight: 540 });
        if (!uri) return [];
        const detail: GooglePlacePhotoDetail = {
          uri,
          width: photo.width,
          height: photo.height,
          attributions: photo.authorAttributions ?? photo.attributions ?? [],
        };
        return [detail];
      }) ?? []
  );
}

function extractGoogleLocation(location: GoogleLatLngValue | undefined): {
  lat?: number;
  lng?: number;
} {
  const lat = typeof location?.lat === "function" ? location.lat() : location?.lat;
  const lng = typeof location?.lng === "function" ? location.lng() : location?.lng;
  return { lat, lng };
}

async function searchGooglePlacesWithFallbacks(
  placesLibrary: GooglePlacesLibrary,
  place: WebCoursePlace,
): Promise<GooglePlaceResult[]> {
  const queries = [
    buildGooglePlacesTextQuery(place),
    ...buildGooglePlacesFallbackQueries(place),
  ];

  for (const query of queries) {
    const { places } = await placesLibrary.Place.searchByText({
      textQuery: query,
      fields: GOOGLE_PLACE_SEARCH_FIELDS,
      maxResultCount: 5,
    });
    if (places.length > 0) return places;
  }

  return [];
}

function buildFoodAndVisitInfo(place: GooglePlaceResult): string[] {
  return [
    place.hasDineIn ? "Dine-in" : null,
    place.hasTakeout ? "Takeout" : null,
    place.hasDelivery ? "Delivery" : null,
    place.hasOutdoorSeating ? "Outdoor seating" : null,
    place.servesBreakfast ? "Breakfast" : null,
    place.servesLunch ? "Lunch" : null,
    place.servesDinner ? "Dinner" : null,
    place.servesCoffee ? "Coffee" : null,
    place.servesDessert ? "Dessert" : null,
    place.servesVegetarianFood ? "Vegetarian options" : null,
  ].filter((item): item is string => item !== null);
}

function formatAttributions(attributions: GooglePlaceAttribution[]): string {
  return attributions
    .map((attribution) => attribution.provider)
    .filter((provider): provider is string => Boolean(provider))
    .join(", ");
}

function formatBusinessStatus(status: string): string {
  return status
    .toLowerCase()
    .split("_")
    .map((word) => `${word.charAt(0).toUpperCase()}${word.slice(1)}`)
    .join(" ");
}

function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="controlGroup">
      <div className="groupHeader">
        <span>{label}</span>
      </div>
      <div className="segmented">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={value === option.value ? "segment selected" : "segment"}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function RouteSkeleton() {
  return (
    <>
      <div className="skeletonRow" />
      <div className="skeletonRow" />
      <div className="skeletonRow" />
      <div className="skeletonRow" />
    </>
  );
}
