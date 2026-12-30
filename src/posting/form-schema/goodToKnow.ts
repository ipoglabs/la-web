// Shared handling of "goodToKnow" field values (the seller's own label/value
// points from components/good-to-know) - used by the form, the FormData
// builder, the server actions and validation so they all agree on its shape.

import { GOOD_TO_KNOW, type FormFieldDef, type GoodToKnowValue } from "./types";
import { sanitizeAdTitle } from "../validation/sanitizeAdTitle";

/**
 * Accepts the store value, or its JSON string from FormData, and returns it
 * trimmed with fully-empty rows dropped - or undefined when nothing is left.
 */
export function normalizeGoodToKnow(raw: unknown): GoodToKnowValue | undefined {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  if (!value || typeof value !== "object") return undefined;

  const { title, points } = value as Partial<GoodToKnowValue>;
  const cleaned = (Array.isArray(points) ? points : [])
    .map((p) => ({
      label: String(p?.label ?? "").trim(),
      value: String(p?.value ?? "").trim(),
      ...(p?.cross === true ? { cross: true } : {}),
    }))
    .filter((p) => p.label || p.value);
  if (!cleaned.length) return undefined;

  return { title: typeof title === "string" && title.trim() ? title.trim() : GOOD_TO_KNOW.titles[0], points: cleaned };
}

/**
 * A point as one line of text. Points are now written as a single line
 * ("Water supply 24 hrs") and stored in `label` with an empty `value`; ads
 * saved before that keep their label + value pair, shown as "Label - value".
 */
export function goodToKnowPointText(p: { label?: string; value?: string }): string {
  const label = (p.label ?? "").trim();
  const value = (p.value ?? "").trim();
  if (label && value) return `${label} - ${value}`;
  return label || value;
}

/** Most points / characters per point / character rule for a Good To Know
 *  field - from the field's own DB settings, falling back to GOOD_TO_KNOW. */
export function goodToKnowLimits(field?: Pick<FormFieldDef, "maxItems" | "maxLength" | "format">) {
  return {
    maxPoints: field?.maxItems ?? GOOD_TO_KNOW.maxPoints,
    textMax: field?.maxLength ?? GOOD_TO_KNOW.textMax,
    adTitleChars: field ? field.format === "adTitle" : true,
  };
}

/** Shortest point; the field itself stays optional. */
const GOOD_TO_KNOW_POINT_MIN = 5;

/** Error message for an invalid value, or null. */
export function goodToKnowError(value: GoodToKnowValue, field?: FormFieldDef): string | null {
  const { maxPoints, textMax, adTitleChars } = goodToKnowLimits(field);
  if (!(GOOD_TO_KNOW.titles as readonly string[]).includes(value.title)) return "Good To Know has an invalid title.";
  if (value.points.length > maxPoints) return `Good To Know allows up to ${maxPoints} points.`;
  for (const p of value.points) {
    const text = goodToKnowPointText(p);
    // Older label + value pairs are left as they were saved.
    if (!p.value && text.trim().length < GOOD_TO_KNOW_POINT_MIN) {
      return `Each Good To Know point needs at least ${GOOD_TO_KNOW_POINT_MIN} characters.`;
    }
    if (text.length > textMax) {
      return `Each Good To Know point is limited to ${textMax} characters.`;
    }
    // One-line points follow the Adv Title rule (the form strips the rest as
    // it's typed); older label + value pairs are left as they were saved.
    if (adTitleChars && !p.value && sanitizeAdTitle(text) !== text) {
      return "Good To Know points can only use letters, numbers, spaces and . , - & ' ( ) / +";
    }
  }
  return null;
}

// ── Examples ──────────────────────────────────────────────────────────────────
// Three category-relevant one-line examples, shown in the field's hint and as
// the empty rows' placeholders (never pre-filled as values), so sellers see
// what a useful point looks like for *their* kind of ad.

const DEFAULT_EXAMPLES = ["Condition like new", "Pickup only", "Delivery available locally"];

const EXAMPLES_BY_CATEGORY: Record<string, string[]> = {
  "Property": ["Nearest bus stop 2 mins walk", "Water supply 24 hrs", "No brokerage fee"],
  "Vehicles": ["Full service history", "1st owner", "Spare key available"],
  "Jobs": ["Day shift, Mon-Fri", "Hybrid working", "Can start immediately"],
  "Services": ["Response within 2 hours", "10+ years experience", "Free quote"],
  "Pets": ["Vaccinated, up to date", "Microchipped", "Good with kids"],
  "Business": ["Established 2015", "6 full-time staff", "Owner retiring"],
  "Community": ["Free entry", "All ages welcome", "Meets every Saturday"],
  "Special Offers": ["Valid until 31 December", "No minimum spend", "Walk-ins welcome"],
  "Education": ["Max 8 students per batch", "Online or in person", "Free trial class"],
  "Health & Beauty": ["Home visits available", "Organic products only", "Appointment required"],
  "Food & Dining": ["Veg & vegan options", "Delivery within 5 km", "40 seats"],
  "Travel & Stays": ["Check-in from 2 pm", "Free Wi-Fi", "Breakfast included"],
  "Baby & Kids": ["For ages 0-3 years", "Used twice", "Original box included"],
  "Sports & Outdoors": ["Size medium", "Lightly used", "Carry bag included"],
  "Electronics & Tech": ["6 months warranty left", "Battery health 92 percent", "Box & charger included"],
  "Home & Furniture": ["Already assembled", "180 x 90 cm", "Ground floor, easy pickup"],
  "Fashion & Clothing": ["Size medium", "Worn once", "Original tags attached"],
  "Musical Instruments": ["Strings changed last month", "Hard case included", "Professionally set up"],
  "Books, Media & Collectibles": ["First edition", "Like new", "Signed by the author"],
  "Tickets & Vouchers": ["Block B, Row 12", "E-ticket sent by email", "Valid until 31 March 2027"],
  "Free & Giveaway": ["Pickup evenings only", "Works fine", "Must go by Sunday"],
};

/** The Good To Know field as the code defaults define it for a category -
 *  what sync-form-field.ts writes to each form's DB document. */
export function goodToKnowFieldFor(category: string, base: FormFieldDef): FormFieldDef {
  // A subcategory form can set its own examples (e.g. Property › For Students).
  const examples = base.examples?.length ? base.examples : goodToKnowExamples(category);
  return {
    ...base,
    hint: goodToKnowHint(category, examples),
    examples,
    maxItems: GOOD_TO_KNOW.maxPoints,
    maxLength: GOOD_TO_KNOW.textMax,
    format: "adTitle",
  };
}

/** Three one-line examples for a category (generic ones if unknown). */
export function goodToKnowExamples(category?: string | null): string[] {
  return (category && EXAMPLES_BY_CATEGORY[category]) || DEFAULT_EXAMPLES;
}

/** The field's hint line, e.g. "…, e.g. Nearest bus stop 2 mins walk, Water supply 24 hrs, No brokerage fee." */
export function goodToKnowHint(category?: string | null, examples = goodToKnowExamples(category)): string {
  return `Add any extra detail buyers should know, one point per line, e.g. ${examples.join(", ")}.`;
}
