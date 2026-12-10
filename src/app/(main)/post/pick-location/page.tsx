"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Autocomplete, useLoadScript } from "@react-google-maps/api";
import { toast } from "sonner";

import LocationPickerMap from "@/components/LocationPickerMap";
import PostFooter from "../components/PostFooter";
import { useFromReview } from "../wizard/useFromReview";
import { usePostFormStore } from "../store/postFormStore";
import { useWizardGuard } from "../wizard/guard";
import { useAuthStore } from "@/store/authStore";
import { useCountryConfig } from "@/lib/hooks/useCountryConfig";
import { getMarketDefaultLocation, getTimezoneLocation } from "@/lib/timezoneLocation";
import { cn } from "@/lib/utils";
import { locationSearchCountries } from "@/posting/form-schema/singaporeShortLets";
import type { GeoResult } from "@/app/api/geo/route";

type LocationAccuracy = "precise" | "approximate" | "default";

const libraries: ("places")[] = ["places"];

/** "Use Current Location" zooms to street level. */
const CURRENT_LOCATION_ZOOM = 17;

export default function SelectLocationPage() {
  useWizardGuard("pick-location");

  const router = useRouter();
  const fromReview = useFromReview();

  const location = usePostFormStore((s) => s.location);
  const setField = usePostFormStore((s) => s.setField);
  const userLocality = useAuthStore((s) => s.user?.locality);
  // The market this ad is posted in — defaults and suggestions stay inside it,
  // so an India or UK ad never starts out located in another country.
  const { countryCode } = useCountryConfig();
  const market = countryCode.toUpperCase();
  // Search may reach past the market for overseas holiday homes (see
  // locationSearchCountries); auto-detection still stays inside it.
  const category = usePostFormStore((s) => s.category);
  const subcategory = usePostFormStore((s) => s.subcategory);
  const searchCountries = useMemo(
    () => locationSearchCountries(countryCode, category, subcategory),
    [countryCode, category, subcategory],
  );

  const [query, setQuery] = useState(location?.address ?? "");
  // True only while the text in the box is the user's own typing (not an
  // address we filled in), so "couldn't find" never shows for our own text.
  const [typedSearch, setTypedSearch] = useState(false);
  // The search text Google had no suggestions for (null = none / found some)
  const [notFoundFor, setNotFoundFor] = useState<string | null>(null);
  const noResults = typedSearch && notFoundFor !== null && notFoundFor === query;

  // "Couldn't find" — read Google's own suggestion list (.pac-container) rather
  // than running a second, billed search. Checked shortly after typing stops,
  // and cleared as soon as suggestions show up.
  useEffect(() => {
    if (!typedSearch || query.trim().length < 3) return;

    const suggestionCount = () =>
      Array.from(document.querySelectorAll(".pac-container")).reduce(
        (n, c) => n + c.querySelectorAll(".pac-item").length,
        0
      );
    const timer = setTimeout(() => setNotFoundFor(suggestionCount() === 0 ? query : null), 900);
    const observer = new MutationObserver(() => {
      if (suggestionCount() > 0) setNotFoundFor(null);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [query, typedSearch]);
  const [accuracy, setAccuracy] = useState<LocationAccuracy | null>(null);
  const [detecting, setDetecting] = useState(false);

  const hasSelection = useMemo(() => Boolean(location?.address), [location]);

  const { isLoaded } = useLoadScript({
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY as string,
    libraries,
  });

  const acRef = useRef<google.maps.places.Autocomplete | null>(null);

  // The box already holds an address (auto-detected or picked before), so
  // select it on focus: typing then replaces it instead of appending to it
  // ("London, UKDidsbury…" found the wrong place). The mouseup that follows
  // a focusing click would clear the selection in Safari, so skip that one.
  const focusingClick = useRef(false);
  const noteFocusingClick = (e: React.MouseEvent<HTMLInputElement>) => {
    focusingClick.current = document.activeElement !== e.currentTarget;
  };
  const selectAllOnFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    if (e.currentTarget.value) e.currentTarget.select();
  };
  const keepSelectionOnMouseUp = (e: React.MouseEvent<HTMLInputElement>) => {
    if (!focusingClick.current) return;
    focusingClick.current = false;
    if (e.currentTarget.selectionStart !== e.currentTarget.selectionEnd) e.preventDefault();
  };

  /* ---------- helpers ---------- */

  const forwardGeocode = useCallback(async (address: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/geo/forward?address=${encodeURIComponent(address)}`);
      if (!res.ok) return false;
      const data = await res.json();
      if (typeof data.lat !== "number" || typeof data.lng !== "number") return false;
      if (data.countryCode && data.countryCode !== market) return false;
      setField("location", { lat: data.lat, lng: data.lng, address: data.address });
      setQuery(data.address);
      setAccuracy("approximate");
      return true;
    } catch {
      return false;
    }
  }, [setField, market]);

  const reverseGeocode = useCallback(async (lat: number, lng: number): Promise<string> => {
    try {
      const res = await fetch(`/api/geo/reverse?lat=${lat}&lng=${lng}`);
      if (!res.ok) return "Current Location";
      const data = await res.json();
      return data.address || "Current Location";
    } catch {
      return "Current Location";
    }
  }, []);

  const applyTimezoneDefault = useCallback(() => {
    const tz = getTimezoneLocation();
    const geo = tz.countryCode === market ? tz : getMarketDefaultLocation(market);
    setField("location", { lat: geo.lat, lng: geo.lng, address: geo.address });
    setQuery(geo.address);
    setAccuracy("default");
  }, [setField, market]);

  const fetchIPLocation = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch("/api/geo");
      if (!res.ok) return false;
      const geo: GeoResult | null = await res.json();
      if (!geo) return false;
      if (geo.countryCode && geo.countryCode.toUpperCase() !== market) return false;
      setField("location", { lat: geo.lat, lng: geo.lng, address: geo.address });
      setQuery(geo.address);
      setAccuracy("approximate");
      return true;
    } catch {
      return false;
    }
  }, [setField, market]);

  /* ---------- auto-detect on mount if no location set ---------- */

  useEffect(() => {
    if (location?.address) return;
    let cancelled = false;

    (async () => {
      setDetecting(true);

      if (!cancelled && userLocality) {
        const ok = await forwardGeocode(userLocality);
        if (!cancelled) setDetecting(false);
        if (ok || cancelled) return;
      }

      const ok = await fetchIPLocation();
      if (!cancelled && !ok) applyTimezoneDefault();
      if (!cancelled) setDetecting(false);
    })();

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ---------- autocomplete ---------- */

  const handlePlaceChanged = () => {
    setTypedSearch(false);
    const ac = acRef.current;
    if (!ac) return;
    const place = ac.getPlace();
    if (!place?.geometry?.location) return;

    const lat = place.geometry.location.lat();
    const lng = place.geometry.location.lng();
    const addr = place.formatted_address || query;

    setField("location", { lat, lng, address: addr });
    setQuery(addr);
    setAccuracy("precise");
  };

  /* ---------- GPS ---------- */

  const [zoomRequest, setZoomRequest] = useState<{ zoom: number; key: number }>();

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      toast.info("Geolocation is not supported by your browser");
      return;
    }

    setTypedSearch(false);
    setDetecting(true);

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        const address = await reverseGeocode(lat, lng);
        setField("location", { lat, lng, address });
        setQuery(address);
        setAccuracy("precise");
        setDetecting(false);
        // Street level, so the pin can be fine-tuned without zooming in by hand
        setZoomRequest((r) => ({ zoom: CURRENT_LOCATION_ZOOM, key: (r?.key ?? 0) + 1 }));
      },
      async () => {
        // Permission denied or unavailable — fall back silently
        const ok = await fetchIPLocation();
        if (!ok) applyTimezoneDefault();
        setDetecting(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  /* ---------- profile location ---------- */

  const handleUseProfileLocation = async () => {
    if (!userLocality) return;
    setTypedSearch(false);
    setDetecting(true);
    const ok = await forwardGeocode(userLocality);
    setDetecting(false);
    if (!ok) toast.info("Couldn't find your profile location on the map. Search for it instead.");
  };

  /* ---------- map pin drag ---------- */

  const forcedPosition =
    location && typeof location.lat === "number" && typeof location.lng === "number"
      ? { lat: location.lat, lng: location.lng, address: location.address }
      : undefined;

  /* ---------- accuracy badge ---------- */

  const accuracyBadge =
    accuracy === "precise" ? (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-green-700 bg-green-100 border border-green-200 px-2 py-0.5 rounded-full">
        <span className="w-1.5 h-1.5 rounded-full bg-green-500 inline-block" />
        Precise
      </span>
    ) : accuracy === "approximate" ? (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded-full">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block" />
        Approximate
      </span>
    ) : accuracy === "default" ? (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-gray-500 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded-full">
        <span className="w-1.5 h-1.5 rounded-full bg-gray-400 inline-block" />
        Default region
      </span>
    ) : null;

  /* ---------- render ---------- */

  return (
    <main className="min-h-screen flex flex-col bg-gray-50">

      {/* Map Section — the title, search and location buttons sit on the map
          itself, so there's no blank header above it. The overlay lets map
          drags through; only its own controls take clicks. */}
      <div className="relative w-full flex-1">
        <div className="pointer-events-none absolute top-4 left-4 right-4 z-20 flex flex-col items-start gap-2">
          <h1 className="pointer-events-auto self-center -mt-4 max-w-full rounded-b-xl bg-white/95 px-4 py-2 text-center font-display text-lg font-semibold md:px-6 md:py-3 md:text-xl text-slate-900 shadow-md">
            Select Relevant Location
          </h1>

          {/* Search bar and Use Current Location on one line */}
          <div className="pointer-events-auto flex w-9/10 md:w-17/20 lg:w-4/5 self-center items-center gap-2">
            {isLoaded ? (
              <Autocomplete
                className="min-w-0 flex-1"
                onLoad={(ac) => (acRef.current = ac)}
                onPlaceChanged={handlePlaceChanged}
                options={{
                  fields: ["geometry", "formatted_address"],
                  types: ["geocode"],
                  componentRestrictions: { country: searchCountries },
                }}
              >
                <input
                  type="text"
                  placeholder="Search location"
                  aria-label="Search location"
                  className="w-full bg-white border border-gray-300 px-4 py-3 rounded-xl shadow-md text-base font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-black/20 focus:border-black transition"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setTypedSearch(true);
                  }}
                  onMouseDown={noteFocusingClick}
                  onFocus={selectAllOnFocus}
                  onMouseUp={keepSelectionOnMouseUp}
                />
              </Autocomplete>
            ) : (
              <input
                type="text"
                placeholder="Search location"
                aria-label="Search location"
                className="min-w-0 flex-1 bg-white border border-gray-300 px-4 py-3 rounded-xl shadow-md text-base focus:outline-none"
                disabled
              />
            )}

            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={detecting}
              aria-label="Use current location"
              className={cn(
                "shrink-0 whitespace-nowrap bg-white px-4 py-3 rounded-xl shadow-md border border-gray-300 text-sm font-medium text-slate-800 transition",
                detecting ? "opacity-60 cursor-not-allowed" : "hover:bg-gray-50"
              )}
            >
              {detecting ? (
                "Detecting…"
              ) : (
                <>
                  📍<span className="hidden sm:inline"> Use Current Location</span>
                </>
              )}
            </button>
          </div>

          {noResults && (
            <p
              role="status"
              className="pointer-events-auto w-9/10 md:w-17/20 lg:w-4/5 self-center rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 shadow-md"
            >
              Sorry, we couldn&apos;t find that location. Try a nearby area, street or postcode.
            </p>
          )}

          {/* The seller's profile location — one tap to use it */}
          {userLocality && (
            <div className="pointer-events-auto flex max-w-full">
              <button
                type="button"
                onClick={handleUseProfileLocation}
                disabled={detecting}
                className={cn(
                  "max-w-full truncate bg-white px-4 py-2 rounded-xl shadow-md border border-gray-300 text-sm text-slate-800 transition",
                  detecting ? "opacity-60 cursor-not-allowed" : "hover:bg-gray-50"
                )}
              >
                🏠 <span className="font-medium">Profile location:</span> {userLocality}
              </button>
            </div>
          )}
        </div>

        {/* Map — taller now that the controls sit on it */}
        <div className="w-full h-120">
          {isLoaded ? (
            <LocationPickerMap
              hideSearch
              position={forcedPosition}
              zoomRequest={zoomRequest}
              onLocationSelect={(loc) => {
                setField("location", loc);
                if (loc?.address) setQuery(loc.address);
                setAccuracy("precise");
              }}
            />
          ) : (
            <div className="w-full h-full bg-gray-100 flex items-center justify-center">
              <p className="text-sm text-gray-500">Loading map…</p>
            </div>
          )}
        </div>
      </div>

      {/* Selected location card */}
      {location?.address && (
        <div className="w-full flex justify-center mt-4">
          <div className="max-w-md w-full bg-green-50 border border-green-200 rounded-md p-4 text-sm shadow-sm">
            <div className="flex items-center justify-between mb-2">
              <strong>Selected Map Location</strong>
              {accuracyBadge}
            </div>
            <div className="text-gray-700">{location.address}</div>
            {typeof location.lat === "number" && typeof location.lng === "number" && (
              <div className="text-xs text-gray-500 mt-2">
                Lat: {location.lat.toFixed(6)} | Lng: {location.lng.toFixed(6)}
              </div>
            )}
            {accuracy === "approximate" && (
              <p className="text-xs text-amber-600 mt-2">
                Based on your IP address. Search or tap the map for a precise location.
              </p>
            )}
            {accuracy === "default" && (
              <p className="text-xs text-gray-500 mt-2">
                Could not detect your location. Search or tap the map to set it.
              </p>
            )}
            <p className="text-xs italic text-slate-600 mt-3">
              The map location may differ from your actual address. You can add the correct
              address in the Adv Details section.
            </p>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="w-full flex justify-center mb-8">
        <div className="w-full max-w-xl px-6">
          <PostFooter
            showBack
            showNext
            isNextDisabled={!hasSelection}
            nextLabel={fromReview ? "Save & Review" : undefined}
            onBack={() => router.push(fromReview ? "/post/preview" : "/post/upload-photo")}
            onNext={() => router.push("/post/preview")}
          />
        </div>
      </div>
    </main>
  );
}