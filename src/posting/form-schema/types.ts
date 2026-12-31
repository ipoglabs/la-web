// Shared shape of a DB-driven post form (models/PostFormSchema.ts stores it,
// app/api/post-form-schema serves it, post/details/DynamicPostForm renders it).
// Kept free of mongoose so client components can import it.
//
// Field `key`s are the post form store keys and the saved post's keys. A key
// that is a Post model path (models/post.ts) is saved there, so existing
// listing/filter code keeps reading it; any other key is saved under
// `post.attributes` (see form-schema/extractFields.ts).

export type FormFieldType =
  | "text"        // single-line text
  | "richtext"    // RichTextEditor (HTML)
  | "textarea"    // multi-line plain text
  | "number"      // plain number, optional `unit` suffix (e.g. sq ft)
  | "currency"    // number shown with the country's currency
  | "date"
  | "select"      // single choice (chips)
  | "multiselect" // many choices (chips)
  | "tags"        // free-text list of strings
  | "goodToKnow"; // seller-written label/value points (components/good-to-know)

/** Stored value of a "goodToKnow" field - the section title the seller
 *  picked plus their label/value points (empty rows dropped). */
export interface GoodToKnowValue {
  title: string;
  /** `cross`: a one-line point shown with ❌ instead of ✅ (e.g. "No smoking"). */
  points: { label: string; value: string; cross?: boolean }[];
}

/** Title choices and limits shared by the editor, validation and the listing page. */
export const GOOD_TO_KNOW = {
  titles: ["Good To Know", "Key Details", "At a Glance", "Highlights", "Quick Facts"],
  maxPoints: 7,
  /** Each point is one short line, e.g. "Water supply 24 hrs". */
  textMax: 80,
} as const;

/** Allowed characters and length for a "place" tag - shared by the form and the server. */
export const PLACE_TAG = { pattern: /^[a-zA-Z0-9 .'&-]*$/, maxLength: 40 } as const;

/** Anything a "letters" text field doesn't take: all but letters, numbers (any
 *  script) and spaces. The format keeps its first name, which saved forms use. */
export const LETTERS_DISALLOWED = /[^\p{L}\p{M}\p{N} ]/gu;

/** A value typed into a dropdown that isn't one of its options (e.g. a car
 *  make we don't list). Saved on the post as typed and queued for the admin
 *  to add to the form (models/OptionRequest.ts). Shared by the form and the server. */
export const CUSTOM_OPTION = { pattern: /^[\p{L}\p{N} .,'&()/+-]+$/u, maxLength: 40 } as const;

/** Whether a select field takes typed values that aren't options - a dropdown with `allowCustom`. */
export const acceptsCustomOption = (field: FormFieldDef) =>
  field.type === "select" && field.display === "dropdown" && field.allowCustom === true;

export interface FormFieldOption {
  value: string;
  label: string;
}

export interface FormFieldDef {
  key: string;
  type: FormFieldType;
  label: string;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  unit?: string;
  options?: FormFieldOption[];
  /** Numeric lower bound (number / currency). */
  min?: number;
  /** Numeric upper bound (number / currency) - catches typos like 999 beds. */
  max?: number;
  /** Numeric or date: value must be >= this other field's value (e.g.
   *  maxBudget ≥ minBudget, End Date on or after Start Date). */
  gteField?: string;
  /** Numeric: value must be <= this other field's value (e.g. floor ≤ totalFloors). */
  lteField?: string;
  /** Numeric: value must be strictly < this other field's value (e.g. a deal
   *  price below the Was price - an equal price isn't a deal). */
  ltField?: string;
  /** Text / textarea / richtext: max characters of visible text (HTML tags not counted).
   *  Good To Know: max characters per point. */
  maxLength?: number;
  /** Text rules: "adTitle" = letters, digits, spaces and . , - & ' ( ) / + only
   *  (Good To Know: the same rule for each point)
   *  (stripped while typing, rejected by the server).
   *  Tags rules: "place" = each tag is a place name - letters, digits,
   *  spaces and . ' & - (e.g. "Stoke-on-Trent", "St. John's Wood").
   *  Text rules: "url" = a web link starting with http:// or https://.
   *  "letters" = letters, numbers and spaces only (stripped while typing, rejected by the server). */
  format?: "adTitle" | "place" | "url" | "letters";
  /** Tags / multiselect: most entries allowed (shows an "n/max" counter on tags).
   *  Good To Know: most points. */
  maxItems?: number;
  /** Good To Know: example points shown as the empty rows' placeholders. */
  examples?: string[];
  /** Select: "dropdown" shows a type-to-search box (LaSearchTextbar) instead
   *  of chips - for long lists (car makes, states) that would be a wall of
   *  chips. Default chips. */
  display?: "chips" | "dropdown";
  /** Dropdown: also take a typed value that isn't an option (see
   *  CUSTOM_OPTION) - for open-ended lists like makes and brands, not for
   *  fixed ones that search filters match on (job category, deal type). */
  allowCustom?: boolean;
  /** Grid width from sm/md up (half from md, third and two-thirds from sm); full width on phones. */
  width?: "full" | "half" | "third" | "two-thirds";
  /** Width on phones only, overriding full: half 50%, wide 60%, narrow 40%.
   *  A part-width field fills the first gap in the rows above, so
   *  "Rent (wide) · Deposit · Maintenance (narrow)" shows on phones as
   *  Rent | Maintenance, then Deposit. Its label is cut with "…" if too long. */
  phoneWidth?: "full" | "half" | "wide" | "narrow";
  /** Date: also offer a chip that saves this text instead of a date (e.g. "Immediately"). */
  immediateOption?: string;
  /** Date: "notPast" = today or later (deadlines, event dates, expiries);
   *  "notFuture" = today or earlier (a lost-pet date, a registration date).
   *  An unchanged date on an edited post isn't held to it. */
  dateLimit?: "notPast" | "notFuture";
  /** Value a new post starts with (e.g. Negotiable = "No"). Not applied when editing. */
  defaultValue?: string;
  /** Show the field only while another field's value matches - e.g. Tenure
   *  Remaining only for a leasehold. A hidden field isn't validated or saved. */
  showWhen?: FieldCondition;
}

export interface FieldCondition {
  /** Key of the field this one depends on. */
  field: string;
  /** Show only when that field's value is one of these. */
  in?: string[];
  /** Show only when that field's value is none of these (an empty value counts as none). */
  notIn?: string[];
}

/** Whether `field` is shown for the current form values (see FormFieldDef.showWhen). */
export function isFieldVisible(field: FormFieldDef, data: Record<string, unknown>): boolean {
  const rule = field.showWhen;
  if (!rule) return true;
  const raw = data[rule.field];
  // A multiselect matches when any of its picks does (e.g. Other Subject while Other is one of several subjects).
  const values = Array.isArray(raw) ? raw.map(String) : [raw == null ? "" : String(raw)];
  if (rule.in && !values.some((v) => rule.in!.includes(v))) return false;
  if (rule.notIn && values.some((v) => rule.notIn!.includes(v))) return false;
  return true;
}

export interface FormSection {
  title?: string;
  fields: FormFieldDef[];
}

export interface PostFormSchemaData {
  /** Exact category label from config/categories, e.g. "Property". */
  category: string;
  /** Exact subcategory label, e.g. "To Rent". */
  subcategory: string;
  /** ISO country code ("IN" | "GB" | "SG"). */
  country: string;
  version: number;
  sections: FormSection[];
}

export interface PostFormSchemaResponse {
  schema: PostFormSchemaData | null;
  /** "db" when served from MongoDB, "default" when falling back to the code defaults. */
  source: "db" | "default" | "none";
}
