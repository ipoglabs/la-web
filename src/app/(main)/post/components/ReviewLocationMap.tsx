"use client";

import { GoogleMap, Marker, useLoadScript } from "@react-google-maps/api";

// Same loader options as the Select Location page, so the Maps script is
// shared (a second, different `libraries` list makes the loader throw).
const libraries: ("places")[] = ["places"];

/**
 * Review page map — view only. No controls, no zoom, no dragging, nothing
 * clickable: it just shows the pin at street level (zoom 17). Changing the
 * location goes through the section's "Change" link.
 */
export default function ReviewLocationMap({ lat, lng }: { lat: number; lng: number }) {
  const { isLoaded } = useLoadScript({
    googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY as string,
    libraries,
  });

  if (!isLoaded) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-100">
        <p className="text-sm text-slate-500">Loading map…</p>
      </div>
    );
  }

  return (
    <GoogleMap
      center={{ lat, lng }}
      zoom={17}
      mapContainerClassName="h-full w-full"
      options={{
        // No buttons at all (no +/−, satellite, Street View, full screen)
        disableDefaultUI: true,
        // No dragging, zooming or clicking — the map only shows the spot
        gestureHandling: "none",
        clickableIcons: false,
        keyboardShortcuts: false,
      }}
    >
      <Marker position={{ lat, lng }} clickable={false} />
    </GoogleMap>
  );
}
