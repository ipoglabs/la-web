import { CUSTOM_OPTION, LETTERS_DISALLOWED, PLACE_TAG, acceptsCustomOption, isFieldVisible, type FormFieldDef, type PostFormSchemaData } from "./types";
import { goodToKnowError, normalizeGoodToKnow } from "./goodToKnow";

// Mirrors sanitizeAdTitle (posting/validation/sanitizeAdTitle.ts): the form
// strips anything else while typing, so the server rejects it outright.
const AD_TITLE_DISALLOWED = /[^a-zA-Z0-9 .,&'()/+-]/;

/** Visible text of a value - HTML tags removed, each entity counted as one char. */
function plainText(value: string): string {
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/&[a-z0-9#]+;/gi, "x")
    .replace(/[​‌‍﻿­]/g, "")
    .trim();
}

/** Visible text for a minimum length: the editor's &nbsp; counts as a space, and
 *  a run of spaces as one, so blanks can't pad a short value. */
function paddingFree(value: string): string {
  return plainText(value.replace(/&nbsp;|&#160;/gi, " ")).replace(/\s+/g, " ");
}

function isEmpty(value: unknown) {
  if (value === null || value === undefined) return true;
  // Rich text: "<p><br></p>" etc. counts as empty.
  if (typeof value === "string") return plainText(value.replace(/&nbsp;/g, " ")) === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** A link typed without its scheme ("myshop.com", "www.myshop.com/menu")
 *  gets https:// in front; anything else is returned trimmed, unchanged. */
export function normalizeWebLink(value: string): string {
  const v = value.trim();
  if (!v || /^[a-z][a-z0-9+.-]*:/i.test(v) || /\s/.test(v)) return v;
  return /^[^/]+\.[a-z]{2,}(?:[/?#:]|$)/i.test(v) ? `https://${v}` : v;
}

function isWebLink(value: string): boolean {
  try {
    const url = new URL(normalizeWebLink(value));
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".");
  } catch {
    return false;
  }
}

const fmt = (n: number) => n.toLocaleString("en");

export interface ValidateOptions {
  /** Today as YYYY-MM-DD. Defaults to this machine's local date. */
  today?: string;
  /** Leeway in days for dateLimit. The server runs on UTC, so it allows 1
   *  for sellers whose local date is already ahead or still behind. */
  slackDays?: number;
  /** Values already saved on the post being edited. A date the seller didn't
   *  change isn't held to dateLimit (e.g. an event that has since passed). */
  saved?: Record<string, unknown>;
}

/** Number fields that hold a calendar year, so no fractions. */
const YEAR_KEYS = new Set(["year", "minYear"]);

/** Shortest Adv Title and Adv Details that say anything. Set here rather than in
 *  the form, so every category has them without a database sync. */
const MIN_LENGTH: Record<string, number> = { name: 5, description: 20 };

const pad2 = (n: number) => String(n).padStart(2, "0");

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** YYYY-MM-DD of a stored or submitted date; null for anything else (e.g. "Immediately"). */
function isoDay(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  if (typeof value !== "string") return null;
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function dateLimitError(field: FormFieldDef, value: unknown, opts: ValidateOptions): string | null {
  if (!field.dateLimit) return null;
  const day = isoDay(value);
  if (!day) return null;
  if (opts.saved && isoDay(opts.saved[field.key]) === day) return null;
  const today = opts.today ?? localToday();
  const slack = opts.slackDays ?? 0;
  // Shown right under the date box, so "Date" is enough.
  if (field.dateLimit === "notPast" && day < addDays(today, -slack)) return "Date can't be in the past.";
  if (field.dateLimit === "notFuture" && day > addDays(today, slack)) return "Date can't be in the future.";
  return null;
}

/** A typed date that isn't a whole, real day (the form's date box is DD/MM/YYYY). */
export const DATE_FORMAT_ERROR = "Enter a valid date (DD/MM/YYYY).";

function validateField(
  field: FormFieldDef,
  data: Record<string, unknown>,
  labelOf: (key: string) => string,
  opts: ValidateOptions,
): string | null {
  if (field.type === "goodToKnow") {
    const gtk = normalizeGoodToKnow(data[field.key]);
    if (!gtk) return field.required ? `Please add at least one ${field.label} point.` : null;
    return goodToKnowError(gtk, field);
  }

  const value = data[field.key];

  if (isEmpty(value)) {
    if (!field.required) return null;
    // A date with an "Immediately"-style chip: say both ways to answer it.
    if (field.type === "date" && field.immediateOption) return `Choose a date or select ${field.immediateOption}.`;
    return field.type === "select" || field.type === "multiselect"
      ? `Please select ${field.label.toLowerCase()}.`
      : `${field.label} is required.`;
  }

  if ((field.type === "text" || field.type === "textarea" || field.type === "richtext") && typeof value === "string") {
    const minLength = MIN_LENGTH[field.key];
    if (minLength !== undefined && paddingFree(value).length < minLength) {
      return `${field.label} must be at least ${minLength} characters.`;
    }
    if (field.maxLength !== undefined && plainText(value).length > field.maxLength) {
      return `${field.label} must be ${fmt(field.maxLength)} characters or fewer.`;
    }
    if (field.format === "adTitle" && AD_TITLE_DISALLOWED.test(value)) {
      return `${field.label} can only contain letters, numbers, spaces and . , - & ' ( ) / +`;
    }
    // search() ignores the g flag's lastIndex, unlike test().
    if (field.format === "letters" && value.search(LETTERS_DISALLOWED) !== -1) {
      return `${field.label} can only contain letters, numbers and spaces.`;
    }
    if (field.format === "url" && !isWebLink(value)) {
      return `${field.label} must be a web link, e.g. https://example.com`;
    }
  }

  // Choice fields only accept values the schema offers - the chips can't
  // produce anything else, so a mismatch means a tampered/stale submission
  // (dropdowns excepted, below).
  if ((field.type === "select" || field.type === "multiselect") && field.options?.length) {
    const allowed = new Set(field.options.map((o) => o.value));
    const values = Array.isArray(value) ? value.map(String) : [String(value)];
    if (field.type === "select" && values.length > 1) return `${field.label} accepts only one choice.`;
    // A dropdown also takes a typed value that isn't an option.
    if (acceptsCustomOption(field) && !allowed.has(values[0])) {
      const v = values[0];
      if (v.length > CUSTOM_OPTION.maxLength) return `${field.label} must be ${fmt(CUSTOM_OPTION.maxLength)} characters or fewer.`;
      if (!CUSTOM_OPTION.pattern.test(v)) return `${field.label} can only contain letters, numbers, spaces and . , ' & ( ) / + -`;
      return null;
    }
    // Also hit by older posts saved before a field became chips (e.g. a typed
    // 20-month lease term), so tell the seller what to do, not just "invalid".
    if (values.some((v) => !allowed.has(v))) return `Please choose ${field.label.toLowerCase()} from the options.`;
  }

  if ((field.type === "tags" || field.type === "multiselect") && Array.isArray(value)) {
    if (field.maxItems !== undefined && value.length > field.maxItems) {
      return `${field.label} allows up to ${fmt(field.maxItems)}.`;
    }
    if (field.type === "tags" && field.format === "place") {
      const bad = value.find((v) => {
        const s = String(v);
        return !PLACE_TAG.pattern.test(s) || s.length > PLACE_TAG.maxLength;
      });
      if (bad !== undefined) return `${field.label}: "${String(bad)}" isn't a valid place name.`;
    }
  }

  if (field.type === "date" && value !== field.immediateOption) {
    // Date.parse rolls an impossible day over (31 February → 3 March), so a
    // real date is one that survives the round trip.
    const typed = isoDay(value);
    if (Number.isNaN(Date.parse(String(value))) || (typed && addDays(typed, 0) !== typed)) return DATE_FORMAT_ERROR;
    const limitError = dateLimitError(field, value, opts);
    if (limitError) return limitError;
  }

  if (field.type === "number" || field.type === "currency") {
    const n = Number(value);
    if (!Number.isFinite(n)) return `${field.label} must be a number.`;
    if (YEAR_KEYS.has(field.key) && !Number.isInteger(n)) return `${field.label} must be a whole year, e.g. 2020.`;
    if (field.min !== undefined && n < field.min) {
      return field.min === 0 ? `${field.label} must be 0 or more.` : `${field.label} must be at least ${fmt(field.min)}.`;
    }
    // Next year's models are already on sale; anything later is a typo. Worked out
    // here because a max saved in the form would go stale every January.
    const latestYear = new Date().getFullYear() + 1;
    if (YEAR_KEYS.has(field.key) && n > latestYear) {
      return `${field.label} can't be later than ${latestYear}.`;
    }
    if (field.max !== undefined && n > field.max) {
      return `${field.label} must be ${fmt(field.max)} or less.`;
    }
  }

  // Cross-field bounds - numbers, and number chips (e.g. Floor ≤ Total Floors).
  if (field.type === "date" && (field.gteField || field.lteField)) {
    const day = isoDay(value);
    if (!day) return null;
    const after = field.gteField ? isoDay(data[field.gteField]) : null;
    if (after && day < after) return `${field.label} can't be before ${labelOf(field.gteField!)}.`;
    const before = field.lteField ? isoDay(data[field.lteField]) : null;
    if (before && day > before) return `${field.label} can't be after ${labelOf(field.lteField!)}.`;
    return null;
  }
  if (field.gteField || field.lteField || field.ltField) {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    if (field.gteField) {
      const other = data[field.gteField];
      if (!isEmpty(other) && n < Number(other)) {
        return `${field.label} must be at least ${labelOf(field.gteField)}.`;
      }
    }
    if (field.lteField) {
      const other = data[field.lteField];
      if (!isEmpty(other) && n > Number(other)) {
        return `${field.label} can't be more than ${labelOf(field.lteField)}.`;
      }
    }
    if (field.ltField) {
      const other = data[field.ltField];
      if (!isEmpty(other) && n >= Number(other)) {
        return `${field.label} must be less than ${labelOf(field.ltField)}.`;
      }
    }
  }

  return null;
}

/** Returns { fieldKey: message } for every invalid field, in schema order. */
export function validateAgainstSchema(
  schema: PostFormSchemaData,
  data: Record<string, unknown>,
  opts: ValidateOptions = {},
): Record<string, string> {
  const labels = new Map(schema.sections.flatMap((s) => s.fields.map((f) => [f.key, f.label] as const)));
  const labelOf = (key: string) => labels.get(key) ?? key;

  const errors: Record<string, string> = {};
  for (const section of schema.sections) {
    for (const field of section.fields) {
      if (!isFieldVisible(field, data)) continue;
      const msg = validateField(field, data, labelOf, opts);
      if (msg) errors[field.key] = msg;
    }
  }
  return errors;
}
