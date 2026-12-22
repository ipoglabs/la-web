import type { Listing, KeyValueRow } from "@/types/listing";
import type { IPost } from "@/models/post";
import { type LeanPost, resolvePostId, resolvePrice, resolveDetailsLabel, mapStatus, currencySymbolFor, localeFor } from "@/lib/mapPostToFeaturedItem";
import { sanitizeDescriptionToHtml } from "@/lib/sanitizeDescription";
import type { FormFieldDef, PostFormSchemaData } from "@/posting/form-schema/types";
import { goodToKnowPointText, normalizeGoodToKnow } from "@/posting/form-schema/goodToKnow";

/** Did the seller switch on at least one phone number for buyers (main or extra contact)? */
function hasShownPhone(post: LeanPost): boolean {
  const info = post.seller_info;
  if (!info) return false;
  if (info.phone && info.showPhone) return true;
  return (info.extraContacts ?? []).some((c) => c.phone && c.showPhone);
}

/** Subset of the real User doc this mapper needs — pass a `.populate("ownerId", ...)` result. */
export type LeanOwner = {
  _id: unknown;
  userId?: string;
  fullName?: string;
  image?: string;
  publicRole?: string;
  isEmailVerified?: boolean;
  isPrimaryNumberVerified?: boolean;
  createdAt?: Date;
};

const COUNTRY_CENTERS: Record<string, { lat: number; lng: number }> = {
  in: { lat: 20.5937, lng: 78.9629 },
  gb: { lat: 54.0, lng: -2.0 },
  sg: { lat: 1.3521, lng: 103.8198 },
};

// Best-effort, generic across categories — not the rich per-category field
// set the mock data has (see mock-listing-schema.ts's per-category
// skeletons). Picks whichever of these are actually present on the post,
// always including Category/Subcategory (guaranteed present) so the table
// is never empty even for a post with no category-specific fields captured.
const KEY_DETAIL_FIELDS: { key: string; field: keyof IPost; format?: (v: unknown) => string }[] = [
  { key: "Property Type", field: "propertyType" },
  { key: "Bedrooms", field: "beds" },
  { key: "Bathrooms", field: "baths" },
  { key: "Furnishing", field: "furnishing" },
  { key: "Make", field: "make" },
  { key: "Model", field: "model" },
  { key: "Year", field: "year" },
  { key: "Mileage", field: "kms", format: (v) => `${v} km` },
  { key: "Fuel Type", field: "fuelType" },
  { key: "Transmission", field: "transmission" },
  { key: "Job Type", field: "jobType" },
  { key: "Work Mode", field: "workMode" },
  { key: "Experience", field: "experience" },
  { key: "Company", field: "company" },
  { key: "Service Type", field: "serviceType" },
  { key: "Availability", field: "availability" },
  { key: "Pet Type", field: "petType" },
  { key: "Breed", field: "breed" },
  { key: "Condition", field: "condition" },
];

function buildKeyDetails(post: LeanPost): KeyValueRow[] {
  const rows: KeyValueRow[] = [
    { key: "Category", value: post.category },
    { key: "Subcategory", value: post.subcategory },
  ];
  for (const { key, field, format } of KEY_DETAIL_FIELDS) {
    if (rows.length >= 6) break;
    const value = post[field];
    if (value == null || value === "") continue;
    rows.push({ key, value: format ? format(value) : String(value) });
  }
  return rows;
}

// Headline price fields — already shown as the listing's price label.
const PRICE_KEYS = new Set(["price", "salePrice", "rentPrice", "rent", "rateNightly", "rateMonthly", "salary", "hourlyRate", "budget"]);

/** `post`'s market: how its numbers are grouped and its currency symbol. */
interface Market {
  locale: string;
  symbol: string;
}

function formatSchemaValue(field: FormFieldDef, value: unknown, market: Market): string | null {
  if (value == null || value === "" || (Array.isArray(value) && value.length === 0)) return null;
  const labels = new Map((field.options ?? []).map((o) => [o.value, o.label]));
  const label = (v: unknown) => labels.get(String(v)) ?? String(v);

  if (Array.isArray(value)) return value.map(label).join(", ");
  switch (field.type) {
    case "number":
    case "currency": {
      const n = Number(value);
      if (!Number.isFinite(n)) return String(value);
      // A year (Year, Min Year, …) reads "2021", not "2,021".
      if (/^year$|Year$/.test(field.key)) return field.unit ? `${n} ${field.unit}` : String(n);
      const grouped = n.toLocaleString(market.locale);
      const shown = field.type === "currency" ? `${market.symbol}${grouped}` : grouped;
      return field.unit ? `${shown} ${field.unit}` : shown;
    }
    case "date": {
      const d = new Date(String(value));
      return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    }
    default:
      return label(value);
  }
}

/** Every filled-in field of the post's own DB-driven form, labelled as the seller saw it. */
function buildSchemaKeyDetails(post: LeanPost, schema: PostFormSchemaData): KeyValueRow[] {
  const rows: KeyValueRow[] = [
    { key: "Category", value: post.category },
    { key: "Subcategory", value: post.subcategory },
  ];
  const attributes = (post.attributes ?? {}) as Record<string, unknown>;
  const market = { locale: localeFor(post), symbol: currencySymbolFor(post) };
  for (const field of schema.sections.flatMap((s) => s.fields)) {
    if (field.key === "name" || field.key === "description" || field.type === "goodToKnow" || PRICE_KEYS.has(field.key)) continue;
    const value = (post as unknown as Record<string, unknown>)[field.key] ?? attributes[field.key];
    const shown = formatSchemaValue(field, value, market);
    if (shown) rows.push({ key: field.label, value: shown });
    // Older posts saved an exact floor number instead of a Floor Level band.
    else if (field.key === "floorLevel" && typeof post.floor === "number") {
      rows.push({ key: "Floor", value: post.floor === 0 ? "Ground" : String(post.floor) });
    }
  }
  return rows;
}

function buildGoodToKnow(post: LeanPost, sellerName: string, hasForm: boolean): KeyValueRow[] {
  const rows: KeyValueRow[] = [
    { key: "Listed By", value: sellerName },
    { key: "Ad ID", value: post.adsId || String((post as { _id: unknown })._id) },
  ];
  // A form-driven post already lists these, labelled ("Yes", "Brand New"),
  // in its details table — repeating the raw codes ("yes", "new") here is noise.
  if (hasForm) return rows;
  if (post.negotiable) rows.push({ key: "Negotiable", value: post.negotiable });
  if (post.condition) rows.push({ key: "Condition", value: post.condition });
  if (post.deliveryAvailable) rows.push({ key: "Delivery", value: post.deliveryAvailable });
  return rows.slice(0, 6);
}

function buildSellerFacts(post: LeanPost): Listing["sellerFacts"] {
  const gtk = normalizeGoodToKnow((post.attributes as Record<string, unknown> | undefined)?.goodToKnow);
  // Older points are label + value pairs; newer ones are one line (in
  // `label`, empty `value`) and show as a ✅ line in ListingUserFacts.
  const rows = (gtk?.points ?? [])
    .filter((p) => goodToKnowPointText(p))
    .map((p) => (p.label && p.value ? { key: p.label, value: p.value } : { key: goodToKnowPointText(p), value: "", ...(p.cross ? { cross: true } : {}) }));
  return gtk && rows.length ? { title: gtk.title, rows } : undefined;
}

export function mapPostToListing(
  post: LeanPost,
  ownerUser?: LeanOwner | null,
  /**
   * Seller's real count of other publicly-visible posts — see
   * lib/postActiveListingsCount.ts's batched lookup. Defaults to 1 (this
   * post alone) only as a safety net for a caller that forgets to pass it;
   * every real call site should compute and pass the true count.
   */
  activeListingsCount: number = 1,
  /** The post's DB-driven form, when its category is on it — the detail
   *  table then lists every field that form collected (incl. `attributes`). */
  schema?: PostFormSchemaData | null,
): Listing {
  const id = resolvePostId(post);
  const { priceLabel, priceSuffix } = resolvePrice(post);

  const coordinates =
    post.location?.lat != null && post.location?.lng != null
      ? { lat: post.location.lat, lng: post.location.lng }
      : (COUNTRY_CENTERS[post.country ?? ""] ?? { lat: 0, lng: 0 });

  const sellerName = ownerUser?.fullName || post.seller_info?.name || "Seller";

  return {
    id,
    href: `/listings/${id}`,
    advId: id,
    images: (post.images ?? []).map((src) => ({ src, alt: post.name })),
    priceLabel,
    priceSuffix,
    title: post.name,
    detailsLabel: resolveDetailsLabel(post),
    locationLabel: post.location?.address ?? "",
    postedAt: new Date(post.createdAt ?? Date.now()).toISOString(),
    status: mapStatus(post.status, post.isSuspended, post.frozenByStaff),
    description: sanitizeDescriptionToHtml(post.description ?? ""),
    keyDetails: schema ? buildSchemaKeyDetails(post, schema) : buildKeyDetails(post),
    goodToKnow: buildGoodToKnow(post, sellerName, !!schema),
    sellerFacts: buildSellerFacts(post),
    coordinates,
    seller: {
      // Real Mongo User id when the owner is populated — this is what lets
      // ChitChat (listings/[listingId]/ChitChat.tsx) recognize a real,
      // messageable seller instead of falling back to its "not set up yet"
      // state (it validates seller.id looks like a real ObjectId).
      id: ownerUser ? String(ownerUser._id) : undefined,
      // Public profile slug (/u/[handle]) — SellerCard.tsx only links the
      // avatar/name when this is set. `userId` IS the handle (models/user.ts
      // has no separate `handle` field).
      handle: ownerUser?.userId,
      name: sellerName,
      role: ownerUser?.publicRole ? ownerUser.publicRole[0].toUpperCase() + ownerUser.publicRole.slice(1) : "Individual",
      location: post.location?.address ?? "",
      tagline: "LokalAds member",
      memberSince: String(new Date(ownerUser?.createdAt ?? post.createdAt ?? Date.now()).getFullYear()),
      activeListings: activeListingsCount,
      lastActive: "Recently",
      likes: "0",
      followers: "0",
      verified: Boolean(ownerUser?.isEmailVerified || ownerUser?.isPrimaryNumberVerified),
      cover: post.images?.[0] ?? "/img/img1.jpg",
      avatar: ownerUser?.image || post.images?.[0] || "/img/img1.jpg",
      hasPhone: hasShownPhone(post),
    },
  };
}
