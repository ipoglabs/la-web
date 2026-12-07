/**
 * currentLocationStore — the location the visitor last picked in a
 * LocationPicker (landing hero, listings context bar).
 *
 * Shared across pages so the AppHeader can show it next to the Beta badge
 * (e.g. "Beta | Thanjavur"), and persisted to localStorage so it survives a
 * reload. AppHeader calls `persist.rehydrate()` on mount (skipHydration
 * avoids an SSR/client mismatch, same as the other stores here).
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { LocationValue } from "@/components/location-picker";

interface CurrentLocationState {
  location: LocationValue | null;
  setLocation: (location: LocationValue | null) => void;
}

export const useCurrentLocationStore = create<CurrentLocationState>()(
  persist(
    (set) => ({
      location: null,
      setLocation: (location) => set({ location }),
    }),
    {
      name: "la-current-location", // localStorage key
      skipHydration: true,
    }
  )
);

/** Short place name for compact display: the structured city when known,
 *  otherwise the first comma-separated part of the label
 *  ("Thanjavur, Tamil Nadu" → "Thanjavur"). */
export function shortLocationName(location: LocationValue | null): string | null {
  if (!location) return null;
  const name = location.city?.trim() || location.label.split(",")[0]?.trim();
  return name || null;
}
