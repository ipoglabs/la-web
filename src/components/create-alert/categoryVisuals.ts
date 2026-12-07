// Category icon + circle colour for the category picker cards — used by the
// Create Alert journey and the post flow's "Select a Category" page, so both
// grids look the same. Keyed by category id (config/categories).

import type React from "react";
import {
  Building2, Car, Briefcase, Wrench, PawPrint,
  TrendingUp, Users, Tag,
  GraduationCap, HeartPulse, UtensilsCrossed, Plane, Baby, Dumbbell, Smartphone, Home, Shirt,
  Music, BookOpen, Ticket, Gift,
} from "lucide-react";

// ── Icon map ──────────────────────────────────────────────────────────────────
// TODO [INTEGRATION]: CATEGORY_ICON_MAP and CATEGORY_BG duplicate data that
// already exists in ALERT_CONFIG (icon, iconBg, iconColor fields on MainCategory).
// Once integrated, drive both the icon component and the background colour directly
// from ALERT_CONFIG — remove these two maps and the static CATEGORIES import.

export const CATEGORY_ICON_MAP: Record<string, React.ElementType> = {
  property:                Building2,
  vehicles:                Car,
  jobs:                    Briefcase,
  services:                Wrench,
  pets:                    PawPrint,
  business:                TrendingUp,
  community:               Users,
  special_offers:          Tag,
  education:               GraduationCap,
  health_beauty:           HeartPulse,
  food_dining:             UtensilsCrossed,
  travel_stays:            Plane,
  baby_kids:               Baby,
  sports_outdoors:         Dumbbell,
  electronics_tech:        Smartphone,
  home_furniture:          Home,
  fashion_clothing:        Shirt,
  musical_instruments:     Music,
  books_media_collectibles: BookOpen,
  tickets_vouchers:        Ticket,
  free_giveaway:           Gift,
};

// Toned-down mid-soft colors — readable with white text, not overpowering
// NOTE: Only approved palette families used (see components/la/COLOR_PALETTE.md)
export const CATEGORY_BG: Record<string, string> = {
  property:                 "bg-blue-400",
  vehicles:                 "bg-amber-400",
  jobs:                     "bg-purple-400",
  services:                 "bg-sky-500",
  pets:                     "bg-rose-400",
  business:                 "bg-emerald-500",
  community:                "bg-yellow-500",
  special_offers:           "bg-rose-500",
  education:                "bg-indigo-400",
  health_beauty:            "bg-pink-400",
  food_dining:              "bg-orange-400",
  travel_stays:             "bg-cyan-500",
  baby_kids:                "bg-pink-300",
  sports_outdoors:          "bg-green-500",
  electronics_tech:         "bg-slate-500",
  home_furniture:           "bg-teal-500",
  fashion_clothing:         "bg-fuchsia-400",
  musical_instruments:      "bg-violet-400",
  books_media_collectibles: "bg-amber-600",
  tickets_vouchers:         "bg-teal-400",
  free_giveaway:            "bg-emerald-400",
};
