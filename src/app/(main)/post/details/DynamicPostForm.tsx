"use client";

// One form for every subcategory - fields come from the DB schema
// (models/PostFormSchema.ts via /api/post-form-schema), values go into the
// same post form store keys the rest of the post flow reads,
// so upload → preview → submit → edit work unchanged.

import React from "react";
import { LaInput, LaSearchTextbar, LaSkeleton, LaTagInput, LaTextarea } from "@/components/la";
import { RichTextEditor } from "@/components/rich-text-editor/RichTextEditor";
import { GoodToKnowSingle, type GoodToKnowLine } from "@/components/good-to-know/goodtoknow-single";
import { DateInput } from "@/components/date-input";
import { ToggleButtonGroup, ToggleGroupButton } from "@/components/toggle-group/CompoundToggleGroup";
import { usePostFormStore } from "../store/postFormStore";
import { sanitizeAdTitle } from "@/posting/validation/sanitizeAdTitle";
import { DATE_FORMAT_ERROR, normalizeWebLink } from "@/posting/form-schema/validate";
import { goodToKnowExamples, goodToKnowHint, goodToKnowLimits, goodToKnowPointText } from "@/posting/form-schema/goodToKnow";
import { CUSTOM_OPTION, GOOD_TO_KNOW, LETTERS_DISALLOWED, PLACE_TAG, acceptsCustomOption, isFieldVisible, type FormFieldDef, type GoodToKnowValue, type PostFormSchemaData } from "@/posting/form-schema/types";
import { cn } from "@/lib/utils";

interface DynamicPostFormProps {
  schema: PostFormSchemaData;
  currencySymbol: string;
  errors: Record<string, string>;
  onFieldChange: (key: string) => void;
}

// The section grid is 10 columns on phones (so 60/40 splits work) and 6 from
// sm up. Width applies from sm/md up; on phones every field is full width
// unless its phoneWidth says otherwise.
const WIDTH_CLASS: Record<NonNullable<FormFieldDef["width"]>, string> = {
  full: "sm:col-span-6",
  half: "sm:col-span-6 md:col-span-3",
  third: "sm:col-span-2",
  "two-thirds": "sm:col-span-4",
};
const PHONE_WIDTH_CLASS: Record<NonNullable<FormFieldDef["phoneWidth"]>, string> = {
  full: "col-span-10",
  half: "col-span-5",
  wide: "col-span-6",
  narrow: "col-span-4",
};

/** Chip value for "Pick a date" on an "Immediately or a date" field (never saved). */
const PICK_DATE = "__pick-date__";

export default function DynamicPostForm({ schema, currencySymbol, errors, onFieldChange }: DynamicPostFormProps) {
  // A new post starts with each field's defaultValue (e.g. Negotiable = No).
  // Only unanswered fields - a value the seller already chose, or cleared, stays.
  React.useEffect(() => {
    const state = usePostFormStore.getState();
    if (state.editMode) return;
    const values = state as unknown as Record<string, unknown>;
    for (const field of schema.sections.flatMap((s) => s.fields)) {
      if (field.defaultValue !== undefined && values[field.key] === undefined) {
        state.setField(field.key, field.defaultValue);
      }
    }
  }, [schema]);

  return (
    <form
      data-post-form="true"
      noValidate
      onSubmit={(e) => e.preventDefault()}
      className="flex w-full flex-col gap-6"
    >
      {schema.sections.map((section, i) => {
        // A section named after its first field (Listed By) doesn't repeat
        // the name: the heading carries the field's required star instead.
        const titleField = section.title && section.fields[0]?.label === section.title ? section.fields[0] : undefined;
        return (
          <section
            key={section.title ?? i}
            aria-labelledby={section.title ? `section-${i}` : undefined}
            className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            {section.title && (
              <h2
                id={`section-${i}`}
                className={cn("font-display text-lg font-semibold text-slate-900", titleField ? "mb-3" : "mb-4")}
              >
                {section.title}
                {titleField?.required && <span className="ml-0.5 text-rose-600">*</span>}
              </h2>
            )}
            {/* Dense on phones only: a phoneWidth "half" field moves up into the
                free half beside an earlier one (Rent | Maintenance, then Deposit). */}
            <div className="grid grid-flow-row-dense grid-cols-10 gap-x-4 gap-y-5 sm:grid-flow-row sm:grid-cols-6">
              {section.fields.map((field) => (
                <FieldSlot key={field.key} field={field}>
                  <DynamicField
                    field={field}
                    currencySymbol={currencySymbol}
                    error={errors[field.key]}
                    onFieldChange={onFieldChange}
                    hideLabel={field === titleField}
                  />
                </FieldSlot>
              ))}
            </div>
          </section>
        );
      })}
    </form>
  );
}

// Grid cell for one field; renders nothing while its showWhen rule hides it.
function FieldSlot({ field, children }: { field: FormFieldDef; children: React.ReactNode }) {
  const dependsOn = field.showWhen?.field;
  const visible = usePostFormStore((s) =>
    dependsOn ? isFieldVisible(field, s as unknown as Record<string, unknown>) : true,
  );
  if (!visible) return null;
  return (
    <div className={cn(PHONE_WIDTH_CLASS[field.phoneWidth ?? "full"], WIDTH_CLASS[field.width ?? "full"])}>{children}</div>
  );
}

// ── Single field ─────────────────────────────────────────────────────────────

interface DynamicFieldProps {
  field: FormFieldDef;
  currencySymbol: string;
  error?: string;
  onFieldChange: (key: string) => void;
  /** The section heading already names this field: don't show its label again. */
  hideLabel?: boolean;
}

function DynamicField({ field, currencySymbol, error, onFieldChange, hideLabel }: DynamicFieldProps) {
  const value = usePostFormStore((s) => (s as unknown as Record<string, unknown>)[field.key]);
  const setField = usePostFormStore((s) => s.setField);
  // Ad titles drop disallowed characters as they're typed - say so, rather
  // than letting "(", "&" or "/" vanish without a word.
  const [titleStripped, setTitleStripped] = React.useState(false);
  // Date fields: digits typed in the box, so a half-typed date gets its own error.
  const [dateDigits, setDateDigits] = React.useState(0);
  // "Immediately or a date" fields: the seller tapped "Pick a date", so the
  // date box shows (an already-saved date shows it too).
  const [pickDate, setPickDate] = React.useState(false);

  const set = (v: unknown) => {
    (setField as (k: string, v: unknown) => void)(field.key, v);
    onFieldChange(field.key);
  };

  const errorId = `${field.key}-error`;
  const hintId = `${field.key}-hint`;
  // Good To Know falls back to its category's examples only when the DB
  // form has no hint of its own (a form not yet synced).
  const category = usePostFormStore((s) => s.category);
  const hint = field.type === "goodToKnow" ? field.hint ?? goodToKnowHint(category) : field.hint;
  // Under a section-heading field (Listed By) the hint is one "Term: meaning"
  // line per option; only the picked option's line shows (none until one is picked).
  const picked = value != null && value !== "" ? String(value) : undefined;
  const pickedLabel = field.options?.find((o) => o.value === picked)?.label;
  const definitions = hideLabel
    ? (hint ?? "").split("\n").filter((line) => {
        const term = line.slice(0, Math.max(line.indexOf(":"), 0));
        return picked !== undefined && term !== "" && (term === picked || term === pickedLabel);
      })
    : [];
  const shownHint = hideLabel ? definitions.length > 0 : Boolean(hint);
  const describedBy = error ? errorId : shownHint || titleStripped ? hintId : undefined;

  const footer = error ? (
    <p id={errorId} role="alert" className="text-sm font-medium text-rose-600">
      {error}
    </p>
  ) : titleStripped ? (
    <p id={hintId} role="status" className="text-sm font-medium text-amber-700">
      Titles can only use letters, numbers, spaces and . , - &amp; &apos; ( ) / + (other characters were removed).
    </p>
  ) : hideLabel && shownHint ? (
    // The picked option's definition: the term ("Owner:") in slate-700, its
    // meaning a muted italic note, at 13px (text-xs-plus) by the owner's
    // choice (under the 14px floor).
    <span id={hintId} className="mt-1.5 flex flex-col text-xs-plus font-medium italic text-slate-500">
      {definitions.map((line) => {
        const colon = line.indexOf(":");
        return (
          <span key={line}>
            {colon > 0 && <span className="text-slate-700">{line.slice(0, colon + 1)}</span>}
            {colon > 0 ? line.slice(colon + 1) : line}
          </span>
        );
      })}
    </span>
  ) : hint && !hideLabel ? (
    <p id={hintId} className="whitespace-pre-line text-sm text-slate-500">
      {hint}
    </p>
  ) : null;

  // Seller-written label/value points - the editor renders its own title pill.
  if (field.type === "goodToKnow") {
    return (
      <div data-field={field.key} className="flex flex-col gap-2">
        <GoodToKnowField field={field} value={value as GoodToKnowValue | undefined} onChange={set} category={category} />
        {footer}
      </div>
    );
  }

  // Choice fields: the toggle group renders its own (accessible) title.
  // A dropdown select is labelled like a text field (below).
  if ((field.type === "select" && field.display !== "dropdown") || field.type === "multiselect") {
    const single = field.type === "select";
    // `!= null`, not truthiness: number chips save 0 ("Ground", "None").
    const selected = single
      ? value != null && value !== "" ? [String(value)] : []
      : Array.isArray(value) ? (value as string[]) : [];
    return (
      <div data-field={field.key} className="flex flex-col gap-1">
        <ToggleButtonGroup
          title={hideLabel ? undefined : field.label}
          ariaLabel={field.label}
          isMandatory={field.required}
          singleSelect={single}
          value={selected}
          onChange={(v) => set(single ? (v[0] ?? "") : v)}
        >
          {(field.options ?? []).map((o) => (
            <ToggleGroupButton key={o.value} value={o.value}>
              {o.label}
            </ToggleGroupButton>
          ))}
        </ToggleButtonGroup>
        {footer}
      </div>
    );
  }

  const label = (
    <label
      htmlFor={field.type === "richtext" ? undefined : field.key}
      id={`${field.key}-label`}
      // A field sharing a phone row cuts a label that doesn't fit with "…" (full text on hover).
      title={field.phoneWidth && field.phoneWidth !== "full" ? field.label : undefined}
      className={cn("text-sm font-semibold text-slate-800", field.phoneWidth && field.phoneWidth !== "full" && "truncate")}
    >
      {field.label}
      {field.required && <span className="ml-0.5 text-rose-600">*</span>}
    </label>
  );

  let control: React.ReactNode;

  switch (field.type) {
    case "richtext":
      control = (
        <div
          aria-labelledby={`${field.key}-label`}
          aria-describedby={describedBy}
          className={cn(error && "rounded-md ring-2 ring-rose-500")}
        >
          <RichTextEditor
            value={typeof value === "string" ? value : ""}
            placeholder={field.placeholder}
            maxLength={field.maxLength}
            onChange={(html) => set(html)}
          />
        </div>
      );
      break;

    // Long option lists (display: "dropdown"); short ones are chips above.
    // Focus lists every option, typing narrows them. With allowCustom a value
    // that isn't one is kept and queued for the admin to add
    // (posting/form-schema/optionRequests.ts); otherwise it must be picked.
    case "select": {
      const allowCustom = acceptsCustomOption(field);
      control = (
        <LaSearchTextbar
          id={field.key}
          name={field.key}
          options={field.options ?? []}
          value={value == null ? "" : String(value)}
          onChange={(v) => set(v)}
          minChars={0}
          maxResults={field.options?.length}
          allowCustom={allowCustom}
          customHint={allowCustom ? "Not in our list - we'll ask our team to add it" : undefined}
          maxLength={allowCustom ? CUSTOM_OPTION.maxLength : undefined}
          status={error ? "error" : "default"}
          aria-describedby={describedBy}
          placeholder={field.placeholder ?? `Search ${field.label.toLowerCase()}`}
        />
      );
      break;
    }

    case "textarea":
      control = (
        <LaTextarea
          id={field.key}
          name={field.key}
          rows={4}
          maxLength={field.maxLength}
          value={typeof value === "string" ? value : ""}
          onChange={(e) => set(e.target.value)}
          placeholder={field.placeholder}
          status={error ? "error" : "default"}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
        />
      );
      break;

    // Same tag input as Create Alert's Keywords: chips, helper line and an
    // "n/max" counter - the hint renders inside it, so the footer below only
    // shows errors for this type.
    case "tags": {
      const place = field.format === "place";
      control = (
        <LaTagInput
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={(tags) => set(tags)}
          placeholder={field.placeholder}
          hint={field.hint ?? ""}
          maxTags={field.maxItems}
          itemNoun={place ? "locations" : "entries"}
          {...(place
            ? {
                pattern: PLACE_TAG.pattern,
                patternMessage: "Only letters, numbers, spaces and . ' & - allowed",
                maxLength: PLACE_TAG.maxLength,
              }
            : {})}
        />
      );
      break;
    }

    case "number":
    case "currency":
      control = (
        <LaInput
          id={field.key}
          name={field.key}
          type="number"
          inputMode="decimal"
          min={field.min}
          max={field.max}
          value={value === undefined || value === null ? "" : String(value)}
          onChange={(e) => set(e.target.value)}
          placeholder={field.placeholder}
          status={error ? "error" : "default"}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          prefix={field.type === "currency" ? <span className="text-sm font-medium text-slate-700">{currencySymbol}</span> : undefined}
          suffix={field.unit ? <span className="text-sm text-slate-600">{field.unit}</span> : undefined}
        />
      );
      break;

    // Same DD/MM/YYYY input as registration's Date of Birth; stores ISO
    // (YYYY-MM-DD) like before and shows its own error message.
    // With `immediateOption`, two chips: that text (saved instead of a date)
    // or "Pick a date", which opens the date box.
    case "date": {
      const immediate = field.immediateOption !== undefined && value === field.immediateOption;
      // A half-typed date (e.g. 20/08/26) saves nothing, so the check sees an
      // empty field - tell the seller to finish the date, not that it's required.
      const dateError = error && dateDigits > 0 && !value ? DATE_FORMAT_ERROR : error;
      const dateInput = (
        <DateInput
          // Remount when "Immediately" toggles so half-typed digits are cleared
          key={immediate ? "immediate" : "date"}
          id={field.key}
          label={field.label}
          value={typeof value === "string" && !immediate ? value : ""}
          onChange={(iso) => set(iso ?? "")}
          onDigitsChange={setDateDigits}
          inputFormat="DMY"
          blurDisplay="long"
          error={dateError}
        />
      );
      control = field.immediateOption ? (() => {
        // Two chips, like every other choice on the form: "Immediately", or
        // "Pick a date" which opens the date box underneath.
        const hasDate = typeof value === "string" && value !== "" && !immediate;
        const showDate = !immediate && (pickDate || hasDate);
        return (
          <div className="flex flex-col gap-2">
            <ToggleButtonGroup
              singleSelect
              value={immediate ? [field.immediateOption] : showDate ? [PICK_DATE] : []}
              onChange={(v) => {
                setDateDigits(0); // the box remounts empty
                if (v[0] === PICK_DATE) {
                  setPickDate(true);
                  if (immediate) set("");
                } else {
                  setPickDate(false);
                  set(v[0] ?? "");
                }
              }}
            >
              <ToggleGroupButton value={field.immediateOption}>{field.immediateOption}</ToggleGroupButton>
              <ToggleGroupButton value={PICK_DATE}>Pick a date</ToggleGroupButton>
            </ToggleButtonGroup>
            {showDate ? <div className="sm:w-48">{dateInput}</div> : error && footer}
          </div>
        );
      })() : (
        dateInput
      );
      break;
    }

    case "text":
    default:
      control = (
        <LaInput
          id={field.key}
          name={field.key}
          type={field.format === "url" ? "url" : "text"}
          inputMode={field.format === "url" ? "url" : undefined}
          maxLength={field.type === "text" ? field.maxLength : undefined}
          value={typeof value === "string" ? value : value == null ? "" : String(value)}
          onChange={(e) => {
            if (field.format === "letters") return set(e.target.value.replace(LETTERS_DISALLOWED, ""));
            if (field.format !== "adTitle") return set(e.target.value);
            const clean = sanitizeAdTitle(e.target.value);
            setTitleStripped(clean !== e.target.value);
            set(clean);
          }}
          // "myshop.com" → "https://myshop.com", so the seller sees what is saved
          onBlur={field.format === "url" && typeof value === "string" && value ? () => {
            const link = normalizeWebLink(value);
            if (link !== value) set(link);
          } : undefined}
          placeholder={field.placeholder}
          status={error ? "error" : "default"}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
        />
      );
  }

  return (
    <div data-field={field.key} className="flex flex-col gap-1.5">
      {label}
      {control}
      {(field.type === "tags" && !error) || (field.type === "date" && error) ? null : footer}
    </div>
  );
}

// ── Good To Know ─────────────────────────────────────────────────────────────
// One line per point (GoodToKnowSingle, shown as a ✅ checklist), seeded once
// from the store - edit mode brings saved points back, older label + value
// points as "Label - value" - and every change is written back as
// { title, points } with each line in `label` and an empty `value`.

const toPoint = (l: GoodToKnowLine) => ({ label: l.text, value: "", ...(l.cross ? { cross: true } : {}) });

function GoodToKnowField({
  field,
  value,
  onChange,
  category,
}: {
  field: FormFieldDef;
  value: GoodToKnowValue | undefined;
  onChange: (next: GoodToKnowValue) => void;
  category?: string;
}) {
  const [initial] = React.useState(() => ({
    title: value?.title ?? GOOD_TO_KNOW.titles[0],
    lines: (value?.points ?? [])
      .map((p) => ({ text: goodToKnowPointText(p), cross: p.cross }))
      .filter((l) => l.text),
  }));
  const latest = React.useRef({ title: initial.title, points: initial.lines.map(toPoint) });

  const limits = goodToKnowLimits(field);

  const emit = (patch: Partial<GoodToKnowValue>) => {
    latest.current = { ...latest.current, ...patch };
    onChange(latest.current);
  };

  return (
    <GoodToKnowSingle
      // Limits, examples and the character rule come from the DB form field.
      maxLines={limits.maxPoints}
      lineMax={limits.textMax}
      titleOptions={[...GOOD_TO_KNOW.titles]}
      defaultTitle={initial.title}
      initialLines={initial.lines}
      examples={field.examples?.length ? field.examples : goodToKnowExamples(category)}
      onTitleChange={(title) => emit({ title })}
      onChange={(lines) => emit({ points: lines.map(toPoint) })}
      // "adTitle" = same characters as Adv Title - no emoji or other symbols.
      sanitize={limits.adTitleChars ? sanitizeAdTitle : undefined}
      sanitizeNote="Points can only use letters, numbers, spaces and . , - & ' ( ) / + (other characters were removed)."
    />
  );
}

// ── Loading skeleton ─────────────────────────────────────────────────────────
// Shown while /api/post-form-schema loads. Mirrors the real form's cards and
// grid (title, details editor, Good To Know, then a category section) so the
// page doesn't jump when the fields arrive.

function SkeletonField({ tall, className }: { tall?: boolean; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <LaSkeleton shape="text" className="w-28" />
      <LaSkeleton className={tall ? "h-36 w-full" : "h-10 w-full"} />
    </div>
  );
}

function SkeletonChips() {
  return (
    <div className="col-span-6 flex flex-col gap-2">
      <LaSkeleton shape="text" className="w-32" />
      <div className="flex flex-wrap gap-2">
        {["w-20", "w-24", "w-16", "w-28", "w-20"].map((w, i) => (
          <LaSkeleton key={i} className={cn("h-9 rounded-full", w)} />
        ))}
      </div>
    </div>
  );
}

export function DynamicPostFormSkeleton() {
  const card = "rounded-xl border border-slate-200 bg-white p-5 shadow-sm";
  return (
    <div role="status" aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading form…</span>

      {/* Adv Title · Adv Details · Good To Know */}
      <div aria-hidden="true" className={cn(card, "flex flex-col gap-5")}>
        <SkeletonField />
        <SkeletonField tall />
        <div className="flex flex-col gap-3">
          <LaSkeleton className="h-8 w-36 rounded-full" />
          <div className="flex gap-2">
            <LaSkeleton className="h-10 flex-1" />
            <LaSkeleton className="h-10 flex-1" />
          </div>
        </div>
      </div>

      {/* Category section */}
      <div aria-hidden="true" className={card}>
        <LaSkeleton shape="text" className="mb-5 h-5 w-24" />
        <div className="grid grid-cols-6 gap-x-4 gap-y-5">
          <SkeletonChips />
          <SkeletonField className="col-span-6 md:col-span-3" />
          <SkeletonField className="col-span-6 md:col-span-3" />
          <SkeletonChips />
          <SkeletonField className="col-span-6 md:col-span-3" />
          <SkeletonField className="col-span-6 md:col-span-3" />
        </div>
      </div>
    </div>
  );
}
