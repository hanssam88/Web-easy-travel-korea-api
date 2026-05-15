"use client";

import { useEffect, useRef, useState } from "react";
import { buildPlaceSummaryText, type WebCoursePlace } from "@/lib/web-course";

declare global {
  interface Window {
    gm_authFailure?: () => void;
    google?: {
      maps: {
        Map: new (
          element: HTMLElement,
          options: {
            center: { lat: number; lng: number };
            zoom: number;
            disableDefaultUI?: boolean;
          },
        ) => GoogleMapInstance;
        Marker: new (options: {
          map: GoogleMapInstance;
          position: { lat: number; lng: number };
          label: string;
          title: string;
        }) => GoogleMapMarker;
        Polyline: new (options: {
          map: GoogleMapInstance;
          path: Array<{ lat: number; lng: number }>;
          strokeColor: string;
          strokeOpacity: number;
          strokeWeight: number;
        }) => GoogleMapOverlay;
        InfoWindow: new (options?: {
          content?: string | Node;
        }) => GoogleMapInfoWindow;
        LatLngBounds: new () => GoogleLatLngBounds;
        importLibrary?: (libraryName: "places") => Promise<unknown>;
        places?: unknown;
      };
    };
  }
}

interface GoogleMapInstance {
  fitBounds(bounds: GoogleLatLngBounds): void;
}

interface GoogleLatLngBounds {
  extend(point: { lat: number; lng: number }): void;
}

interface GoogleMapOverlay {
  setMap(map: GoogleMapInstance | null): void;
}

interface GoogleMapMarker extends GoogleMapOverlay {
  addListener(eventName: "click", handler: () => void): GoogleMapListener;
}

interface GoogleMapInfoWindow {
  close(): void;
  open(options: { anchor: GoogleMapMarker; map: GoogleMapInstance }): void;
  setContent(content: string | Node): void;
}

interface GoogleMapListener {
  remove(): void;
}

let googleMapsLoader: Promise<void> | null = null;

export function WebMap({
  places,
  googleMapsApiKey,
  mode = "route",
  onPlaceSelect,
}: {
  places: WebCoursePlace[];
  googleMapsApiKey?: string;
  mode?: "route" | "place";
  onPlaceSelect?: (place: WebCoursePlace) => void;
}) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const [mapFailed, setMapFailed] = useState(false);

  useEffect(() => {
    if (!googleMapsApiKey || places.length === 0 || !mapRef.current) return;
    let cancelled = false;
    const overlays: GoogleMapOverlay[] = [];
    const listeners: GoogleMapListener[] = [];
    let routeInfoWindow: GoogleMapInfoWindow | null = null;
    const previousAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      if (!cancelled) setMapFailed(true);
      previousAuthFailure?.();
    };

    loadGoogleMaps(googleMapsApiKey)
      .then(() => {
        if (cancelled || !window.google || !mapRef.current) return;
        const center = { lat: places[0].lat, lng: places[0].lng };
        const map = new window.google.maps.Map(mapRef.current, {
          center,
          zoom: mode === "place" ? 15 : 13,
          disableDefaultUI: true,
        });
        const bounds = new window.google.maps.LatLngBounds();
        routeInfoWindow =
          mode === "route" && onPlaceSelect ? new window.google.maps.InfoWindow() : null;
        const path = places.map((place, index) => {
          const position = { lat: place.lat, lng: place.lng };
          bounds.extend(position);
          const marker = new window.google!.maps.Marker({
            map,
            position,
            label: String(index + 1),
            title: place.name,
          });
          overlays.push(marker);
          if (routeInfoWindow && onPlaceSelect) {
            listeners.push(
              marker.addListener("click", () => {
                routeInfoWindow?.setContent(buildInfoWindowContent(place, () => {
                  routeInfoWindow?.close();
                  onPlaceSelect(place);
                }));
                routeInfoWindow?.open({ anchor: marker, map });
              }),
            );
          }
          return position;
        });
        if (mode === "route" && path.length > 1) {
          const routeLine = new window.google.maps.Polyline({
            map,
            path,
            strokeColor: "#0f766e",
            strokeOpacity: 0.95,
            strokeWeight: 4,
          });
          overlays.push(routeLine);
          map.fitBounds(bounds);
        }
        setMapFailed(false);
      })
      .catch(() => setMapFailed(true));

    return () => {
      cancelled = true;
      routeInfoWindow?.close();
      listeners.forEach((listener) => listener.remove());
      overlays.forEach((overlay) => overlay.setMap(null));
      window.gm_authFailure = previousAuthFailure;
    };
  }, [googleMapsApiKey, places, mode, onPlaceSelect]);

  if (!googleMapsApiKey || mapFailed || places.length === 0) {
    return <FallbackRoute places={places} mode={mode} />;
  }

  return (
    <div
      className={mode === "place" ? "mapCanvas detailMapCanvas" : "mapCanvas"}
      ref={mapRef}
      aria-label={mode === "place" ? "Google map place location" : "Google map route"}
    />
  );
}

function buildInfoWindowContent(place: WebCoursePlace, onViewDetails: () => void): HTMLElement {
  const container = document.createElement("div");
  container.className = "mapInfoWindow";

  const category = document.createElement("span");
  category.className = "categoryLabel";
  category.textContent = place.categoryLabel;

  const title = document.createElement("strong");
  title.textContent = place.name;

  const why = document.createElement("p");
  why.textContent = buildPlaceSummaryText(place.whyText);

  const action = document.createElement("button");
  action.className = "mapInfoAction";
  action.type = "button";
  action.textContent = "View details";
  action.addEventListener("click", onViewDetails);

  container.append(category, title, why, action);
  return container;
}

export function loadGoogleMaps(apiKey: string): Promise<void> {
  if (window.google?.maps) return Promise.resolve();
  if (googleMapsLoader) return googleMapsLoader;

  googleMapsLoader = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      googleMapsLoader = null;
      script.remove();
      reject(new Error("GOOGLE_MAPS_LOAD_FAILED"));
    };
    document.head.appendChild(script);
  });

  return googleMapsLoader;
}

export async function loadGooglePlaces(apiKey: string): Promise<unknown> {
  await loadGoogleMaps(apiKey);
  if (window.google?.maps.places) return window.google.maps.places;
  if (!window.google?.maps.importLibrary) {
    throw new Error("GOOGLE_PLACES_LIBRARY_UNAVAILABLE");
  }
  return window.google.maps.importLibrary("places");
}

function FallbackRoute({
  places,
  mode,
}: {
  places: WebCoursePlace[];
  mode: "route" | "place";
}) {
  if (places.length === 0) {
    return (
      <div className="fallbackMap empty">
        <span>Map preview</span>
      </div>
    );
  }

  if (mode === "place") {
    const place = places[0];
    return (
      <div className="fallbackMap detailFallbackMap" aria-label="Fallback place preview">
        <div className="fallbackPin">
          <span>1</span>
          <strong>{place.name}</strong>
        </div>
      </div>
    );
  }

  return (
    <div className="fallbackMap" aria-label="Fallback route preview">
      <div className="routeLine" />
      {places.map((place, index) => (
        <div className="fallbackPin" key={place.stableId}>
          <span>{index + 1}</span>
          <strong>{place.name}</strong>
        </div>
      ))}
    </div>
  );
}
