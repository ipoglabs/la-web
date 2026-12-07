/**
 * GoodToKnowSingle — one-line selling points editor (duplicate of
 * GoodToKnowEditor in ./GoodToKnow.tsx, which is left as it was).
 *
 * Each point is a single line of text, shown as a ✅ checklist — the way
 * sellers already write them in chat ads:
 *
 *   ✅ Cooking allowed
 *   ✅ No owner stay
 *   ✅ Water supply 24 hrs
 *
 * Rows start empty with example placeholders (never pre-filled values).
 * A row turns into a ✅ line when it loses focus with text in it; the pencil
 * re-opens it. Empty rows are simply dropped on save.
 *
 * Tapping a line's icon switches it between ✅ and ❌ (e.g. ❌ No smoking).
 * Lines starting with "No" or containing "not" switch to ❌ on their own
 * until the seller picks an icon by hand.
 *
 * Usage:
 *   <GoodToKnowSingle
 *     examples={["Nearest bus stop 2 mins walk", "Water supply 24 hrs", "No brokerage fee"]}
 *     initialLines={[]}
 *     onChange={(lines) => …}
 *     onTitleChange={(title) => …}
 *   />
 */
"use client";

import * as React from "react";
import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { LaButton, LaInput } from "@/components/la";

const DEFAULT_TITLE_OPTIONS = ["Good To Know", "Key Details", "At a Glance", "Highlights", "Quick Facts"];
const DEFAULT_EXAMPLES = ["Parking available"];

/** One point: its text, and whether it shows ❌ instead of ✅. */
export type GoodToKnowLine = { text: string; cross?: boolean };

/** True for lines that start with "No" or contain "not" — shown with ❌
 *  (e.g. "No smoking", "Pets not allowed"). The seller can still tap the
 *  icon to switch it. */
export function looksNotAllowed(text: string): boolean {
  const t = text.trim();
  return /^no\b/i.test(t) || /\bnot\b/i.test(t);
}

export interface GoodToKnowSingleProps {
  /** Maximum number of lines. Default 7. */
  maxLines?: number;
  /** Max characters per line. Default 80. */
  lineMax?: number;
  /** Preset title choices shown in the section-title selector. */
  titleOptions?: string[];
  /** Initial title. Defaults to the first titleOption. */
  defaultTitle?: string;
  /** Saved lines to start from (edit mode). Empty → one empty row per example. */
  initialLines?: GoodToKnowLine[];
  /** Placeholder examples, rotated row by row. */
  examples?: string[];
  /** Called on every change with the current lines (empty ones included). */
  onChange?: (lines: GoodToKnowLine[]) => void;
  /** Called when the section title changes. */
  onTitleChange?: (title: string) => void;
  /** Cleans each line as it's typed (e.g. drops emoji and disallowed symbols). */
  sanitize?: (text: string) => string;
  /** Shown under the lines when `sanitize` removed something. */
  sanitizeNote?: string;
}

/** `picked`: the seller chose the icon by hand, so stop auto-switching it. */
type Row = { id: string; text: string; cross: boolean; picked: boolean };

// Random, not a module counter: a counter restarts whenever the module is
// re-evaluated (dev hot reload) while rows already on screen keep their ids,
// so a new row could share an id with an existing one and both would change.
const newId = () =>
  `gtkl-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2)}`;

export function GoodToKnowSingle({
  maxLines = 7,
  lineMax = 80,
  titleOptions = DEFAULT_TITLE_OPTIONS,
  defaultTitle,
  initialLines = [],
  examples = DEFAULT_EXAMPLES,
  onChange,
  onTitleChange,
  sanitize,
  sanitizeNote = "Some characters aren't allowed and were removed.",
}: GoodToKnowSingleProps) {
  const [stripped, setStripped] = React.useState(false);
  const [state, setState] = React.useState<{ rows: Row[]; editing: Set<string> }>(() => {
    const seed = initialLines
      .map((l) => ({ ...l, text: (sanitize ? sanitize(l.text) : l.text).slice(0, lineMax) }))
      .filter((l) => l.text.trim())
      .slice(0, maxLines);
    const rows: Row[] = seed.length
      ? seed.map((l) => ({ id: newId(), text: l.text, cross: !!l.cross, picked: true }))
      : examples
          .slice(0, Math.min(maxLines, Math.max(1, examples.length)))
          .map(() => ({ id: newId(), text: "", cross: false, picked: false }));
    return { rows, editing: new Set(rows.filter((r) => !r.text.trim()).map((r) => r.id)) };
  });
  const { rows, editing } = state;

  const [title, setTitle] = React.useState(defaultTitle ?? titleOptions[0] ?? "Good To Know");
  const [titleOpen, setTitleOpen] = React.useState(false);
  const titleRef = React.useRef<HTMLDivElement>(null);
  const newRowRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (!titleOpen) return;
    const handler = (e: MouseEvent) => {
      if (titleRef.current && !titleRef.current.contains(e.target as Node)) setTitleOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [titleOpen]);

  function commit(nextRows: Row[], nextEditing: Set<string> = editing) {
    setState({ rows: nextRows, editing: nextEditing });
    onChange?.(nextRows.map((r) => ({ text: r.text, ...(r.cross ? { cross: true } : {}) })));
  }

  function handleText(id: string, raw: string) {
    const text = sanitize ? sanitize(raw) : raw;
    setStripped(text !== raw);
    commit(rows.map((r) => (r.id === id ? { ...r, text, cross: r.picked ? r.cross : looksNotAllowed(text) } : r)));
  }

  function toggleCross(id: string) {
    commit(rows.map((r) => (r.id === id ? { ...r, cross: !r.cross, picked: true } : r)));
  }

  function handleBlur(id: string, text: string) {
    if (!text.trim()) return;
    const next = new Set(editing);
    next.delete(id);
    setState((s) => ({ ...s, editing: next }));
  }

  function startEdit(id: string) {
    setState((s) => ({ ...s, editing: new Set([...s.editing, id]) }));
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>(`[data-line-id="${id}"]`)?.focus());
  }

  function handleAdd() {
    if (!canAdd) return;
    const id = newId();
    commit([...rows, { id, text: "", cross: false, picked: false }], new Set([...editing, id]));
    requestAnimationFrame(() => newRowRef.current?.focus());
  }

  function handleDelete(id: string) {
    if (rows.length <= 1) return;
    const next = new Set(editing);
    next.delete(id);
    commit(rows.filter((r) => r.id !== id), next);
  }

  const last = rows[rows.length - 1];
  const canAdd = rows.length < maxLines && !(last && !last.text.trim());
  const filledCount = rows.filter((r) => r.text.trim()).length;

  return (
    <div className="space-y-4">
      {/* ── Title pill + menu ── */}
      <div ref={titleRef} className="relative inline-block">
        <button
          type="button"
          onClick={() => setTitleOpen((v) => !v)}
          className="flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-sm font-semibold text-slate-800 shadow-xs hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          {title}
          <ChevronDown
            aria-hidden="true"
            className={cn("size-3.5 text-slate-500 transition-transform duration-150", titleOpen && "rotate-180")}
          />
        </button>
        {titleOpen && (
          <div className="absolute left-0 top-full mt-1.5 z-50 min-w-40 rounded-xl border border-slate-200 bg-white py-1 shadow-lg ring-1 ring-black/5">
            {titleOptions.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => {
                  setTitle(opt);
                  setTitleOpen(false);
                  onTitleChange?.(opt);
                }}
                className={cn(
                  "flex w-full items-center px-4 py-2 text-sm transition-colors",
                  opt === title ? "bg-blue-50 font-semibold text-blue-700" : "text-slate-700 hover:bg-slate-50",
                )}
              >
                {opt}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ── Lines ── */}
      <div className="space-y-2">
        {rows.map((row, idx) => {
          const isEditing = editing.has(row.id);
          const isLast = idx === rows.length - 1;
          return (
            <div key={row.id} className="flex items-center gap-2">
              <button
                type="button"
                aria-label={row.cross ? `Point ${idx + 1}: not allowed — switch to tick` : `Point ${idx + 1}: yes — switch to cross`}
                aria-pressed={row.cross}
                onClick={() => toggleCross(row.id)}
                className="flex size-9 shrink-0 items-center justify-center rounded-md border border-slate-300 bg-white text-base hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
              >
                <span aria-hidden="true">{row.cross ? "❌" : "✅"}</span>
              </button>

              {isEditing ? (
                <LaInput
                  className="flex-1"
                  placeholder={`e.g. ${examples[idx % examples.length] ?? DEFAULT_EXAMPLES[0]}`}
                  value={row.text}
                  maxLength={lineMax}
                  aria-label={`Point ${idx + 1}`}
                  data-line-id={row.id}
                  ref={isLast ? newRowRef : undefined}
                  onChange={(e) => handleText(row.id, e.target.value)}
                  onBlur={(e) => handleBlur(row.id, e.target.value)}
                />
              ) : (
                <div className="flex flex-1 items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2.5 min-w-0">
                  <span className="min-w-0 truncate text-sm font-medium text-slate-800">{row.text}</span>
                </div>
              )}

              <button
                type="button"
                aria-label={`Edit point ${idx + 1}`}
                // Shown but disabled while the line is an open text box
                // (empty or being typed), so every row keeps the same layout.
                disabled={isEditing}
                onClick={() => startEdit(row.id)}
                className={cn(
                  "flex w-9 h-9 shrink-0 items-center justify-center rounded-md transition-colors",
                  isEditing ? "cursor-not-allowed text-slate-300" : "text-slate-500 hover:bg-blue-50 hover:text-blue-600",
                )}
              >
                <Pencil aria-hidden="true" className="w-4 h-4" />
              </button>

              <button
                type="button"
                aria-label={`Remove point ${idx + 1}`}
                disabled={rows.length <= 1}
                onClick={() => handleDelete(row.id)}
                className={cn(
                  "flex w-9 h-9 shrink-0 items-center justify-center rounded-md transition-colors",
                  rows.length <= 1
                    ? "cursor-not-allowed text-slate-300"
                    : "text-slate-500 hover:bg-rose-50 hover:text-rose-600",
                )}
              >
                <Trash2 aria-hidden="true" className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>

      {stripped && (
        <p role="status" className="text-sm font-medium text-amber-700">
          {sanitizeNote}
        </p>
      )}

      {/* ── Footer ── */}
      <div className="flex items-center justify-between pt-1">
        <p className="text-sm text-slate-500">
          {filledCount} of {maxLines} points added
        </p>
        <LaButton type="button" intent="secondary" size="compact" disabled={!canAdd} onClick={handleAdd}>
          <span className="flex items-center gap-1">
            <Plus aria-hidden="true" className="w-3.5 h-3.5" />
            Add point
          </span>
        </LaButton>
      </div>
    </div>
  );
}

/** Read-only ✅ checklist of the lines, as buyers see them. */
export function GoodToKnowSingleView({ lines, title = "Good To Know" }: { lines: GoodToKnowLine[]; title?: string }) {
  const visible = lines.map((l) => ({ ...l, text: l.text.trim() })).filter((l) => l.text);
  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <div className="border-b border-slate-100 bg-slate-50 px-5 py-3">
        <h2 className="text-base font-semibold text-slate-800">{title}</h2>
      </div>
      {visible.length === 0 ? (
        <p className="px-5 py-4 text-sm text-slate-500">No details added yet.</p>
      ) : (
        <ul className="space-y-2 px-5 py-4">
          {visible.map((line, i) => (
            <li key={i} className="flex items-start gap-2 text-sm font-medium text-slate-800">
              <span aria-hidden="true">{line.cross ? "❌" : "✅"}</span>
              <span className="min-w-0 break-words">{line.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
