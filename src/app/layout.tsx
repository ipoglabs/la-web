import CelebrationConfetti from "@/components/CelebrationConfetti";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { cookies, headers } from "next/headers";
import "./globals.css";
import { COUNTRY_COOKIE, BLOCKED_COOKIE, isAllowedCountry } from "@/lib/country-context";
import { getConfigByIso, COUNTRY_CONFIGS } from "@/config";
import type { CountryCode } from "@/config/types";
import { TOP_LOCATIONS_BY_COUNTRY } from "@/lib/mock/footer-locations";
import type { NavLink } from "@/components/la-blocks/AppFooter";
import { SITE_URL } from "@/lib/constants";
import { CountryProvider } from "@/components/country/CountryProvider";
import { CountryDetector } from "@/components/country/CountryDetector";
import { OverlayCountrySelect } from "@/components/overlay-country-select";
import Toaster from "@/components/ui/sonner";
import AppHeader from "@/components/la-blocks/AppHeader";
import AppFooter from "@/components/la-blocks/AppFooter";
import { getAuthUser } from "@/lib/session";
import { BrowserGuard } from "@/components/browser-guard/BrowserGuard";
import { VisibleCategoriesProvider } from "@/components/country/VisibleCategoriesProvider";
import { getAllVisibleCategories, getHiddenCountries, type VisibleCategoriesByCountry } from "@/lib/visibleCategories";

/**
 * Footer nav content is derived per-country from the categories shown there
 * (lib/visibleCategories.ts: config enabledCategories + back-office ticks)
 * and mock data (footer-locations.ts) — no hardcoded India-only lists.
 * TODO [INTEGRATION]: once a real "top categories/locations by traffic" API
 * exists, replace these derivations with a server-fetched call; the shape
 * (NavLink[]) is designed to stay the same either way.
 */
function getPopularCategories(countryCode: CountryCode, visible: VisibleCategoriesByCountry): NavLink[] {
  const shown = visible[COUNTRY_CONFIGS[countryCode].isoCode] ?? [];
  return shown.slice(0, 5).map((c) => ({
    label: c.label,
    href: `/${countryCode}/listings?cat=${c.id}`,
  }));
}

function getTopLocations(countryCode: CountryCode): NavLink[] {
  const locations = TOP_LOCATIONS_BY_COUNTRY[countryCode] ?? [];
  return locations.map((loc) => ({
    label: loc.label,
    href: `/${countryCode}/listings?loc=${loc.slug}`,
  }));
}

const inter = localFont({
  src: [
    { path: "../../public/assets/fonts/inter/InterVariable.woff2", weight: "100 900", style: "normal" },
    { path: "../../public/assets/fonts/inter/InterVariable-Italic.woff2", weight: "100 900", style: "italic" },
  ],
  variable: "--font-inter",
  display: "swap",
});

const interDisplay = localFont({
  src: [
    { path: "../../public/assets/fonts/inter/InterDisplay-Thin.woff2", weight: "100", style: "normal" },
    { path: "../../public/assets/fonts/inter/InterDisplay-ThinItalic.woff2", weight: "100", style: "italic" },
    { path: "../../public/assets/fonts/inter/InterDisplay-ExtraLight.woff2", weight: "200", style: "normal" },
    { path: "../../public/assets/fonts/inter/InterDisplay-ExtraLightItalic.woff2", weight: "200", style: "italic" },
    { path: "../../public/assets/fonts/inter/InterDisplay-Light.woff2", weight: "300", style: "normal" },
    { path: "../../public/assets/fonts/inter/InterDisplay-LightItalic.woff2", weight: "300", style: "italic" },
    { path: "../../public/assets/fonts/inter/InterDisplay-Regular.woff2", weight: "400", style: "normal" },
    { path: "../../public/assets/fonts/inter/InterDisplay-Italic.woff2", weight: "400", style: "italic" },
    { path: "../../public/assets/fonts/inter/InterDisplay-Medium.woff2", weight: "500", style: "normal" },
    { path: "../../public/assets/fonts/inter/InterDisplay-MediumItalic.woff2", weight: "500", style: "italic" },
    { path: "../../public/assets/fonts/inter/InterDisplay-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "../../public/assets/fonts/inter/InterDisplay-SemiBoldItalic.woff2", weight: "600", style: "italic" },
    { path: "../../public/assets/fonts/inter/InterDisplay-Bold.woff2", weight: "700", style: "normal" },
    { path: "../../public/assets/fonts/inter/InterDisplay-BoldItalic.woff2", weight: "700", style: "italic" },
    { path: "../../public/assets/fonts/inter/InterDisplay-ExtraBold.woff2", weight: "800", style: "normal" },
    { path: "../../public/assets/fonts/inter/InterDisplay-ExtraBoldItalic.woff2", weight: "800", style: "italic" },
    { path: "../../public/assets/fonts/inter/InterDisplay-Black.woff2", weight: "900", style: "normal" },
    { path: "../../public/assets/fonts/inter/InterDisplay-BlackItalic.woff2", weight: "900", style: "italic" },
  ],
  variable: "--font-inter-display",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "LokalAds — Buy & Sell Locally",
    template: "%s | LokalAds",
  },
  description: "The classifieds marketplace for India, United Kingdom, and Singapore.",
  formatDetection: {
    telephone: false,
    date: false,
    email: false,
    address: false,
  },
  // Site-wide search-engine gate — flip SITE_INDEXABLE=true (Vercel env +
  // .env.local) once production is actually ready to go live. Defaults to
  // hidden (fail-safe) when unset. See also src/app/robots.ts.
  robots: process.env.SITE_INDEXABLE === "true"
    ? { index: true, follow: true }
    : { index: false, follow: false, nocache: true },
};

// viewport-fit: "cover" lets the page draw under the iPhone notch/home
// indicator instead of leaving a hard letterbox — required for
// env(safe-area-inset-*) to resolve to a real value anywhere in the app
// instead of always 0. Without this, bottom-anchored sheets/drawers can sit
// flush against the home-indicator gesture area on notched iPhones.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const reqHeaders = await headers();
  const isBareLayout   = reqHeaders.get("x-bare-layout")   === "1";

  // Bare routes (/unsupported) skip the full app shell entirely.
  // No country detection, no header/footer — just the page content.
  if (isBareLayout) {
    return (
      <html
        lang="en"
        className={`${inter.variable} ${interDisplay.variable} h-full antialiased`}
      >
        <body>{children}</body>
      </html>
    );
  }

  const jar = await cookies();
  // Country-prefixed URLs (/in/, /gb/, /sg/) set this header in middleware —
  // it always wins over the cookie so the very first server render already
  // reflects the URL's country (no flash of the wrong country on hard nav).
  const urlCountryIso = reqHeaders.get("x-url-country") ?? "";
  const raw         = urlCountryIso || (jar.get(COUNTRY_COOKIE)?.value ?? "");
  const blockedCode = jar.get(BLOCKED_COOKIE)?.value ?? "";
  // Countries the back office switched off are closed like ones we don't
  // serve: the visitor gets the picker, offering only countries still open.
  const hiddenCountries = await getHiddenCountries();
  const closedCode  = isAllowedCountry(raw) && hiddenCountries.includes(raw) ? raw : "";
  const allowed     = isAllowedCountry(raw) && !closedCode;
  const countryEntry = allowed ? getConfigByIso(raw) : null;
  const countryCode  = countryEntry?.code ?? "in";
  const countryLabel = countryEntry?.config.displayName ?? "";
  const user = await getAuthUser();

  // Categories shown in each country (config + back-office ticks), for the
  // footer here and every client component via VisibleCategoriesProvider.
  const visibleCategories = await getAllVisibleCategories();

  // Footer nav content — resolved per the active country, not hardcoded.
  const popularCategories = getPopularCategories(countryCode, visibleCategories);
  const topLocations = getTopLocations(countryCode);

  return (
    <html
      lang="en"
      className={`${inter.variable} ${interDisplay.variable} h-full antialiased`}
    >
      <body className="bg-stone-900/5 min-w-93.75 lg:min-w-240">
        <CelebrationConfetti />
        <BrowserGuard>
          {allowed ? (
            <CountryProvider country={raw}>
            <VisibleCategoriesProvider categories={visibleCategories} hiddenCountries={hiddenCountries}>

              <div className="min-h-screen flex flex-col">
                {/* No variant prop — both self-derive it from the live
                    pathname (see AppHeader.tsx / AppFooter.tsx), so the
                    simple/default switch is correct on soft navigation too,
                    not just on the first server-rendered request. */}
                <AppHeader user={user} />
                <main className="flex-1">{children}</main>
                <AppFooter
                  countryCode={countryCode}
                  countryLabel={countryLabel}
                  popularCategories={popularCategories}
                  topLocations={topLocations}
                />
              </div>

              <Toaster />
            </VisibleCategoriesProvider>
            </CountryProvider>
          ) : closedCode || blockedCode ? (
            // Country was positively detected but is not one we serve (or the
            // back office switched it off). Show contextual picker overlay with
            // a banner explaining which countries are available.
            <>
              <OverlayCountrySelect detectedCountry={closedCode || blockedCode} hiddenCountries={hiddenCountries} />
              <Toaster />
            </>
          ) : (
            // No country signal yet — client will run IP detection (CountryDetector).
            <>
              <CountryDetector hiddenCountries={hiddenCountries} />
              <Toaster />
            </>
          )}
        </BrowserGuard>
      </body>
    </html>
  );
}