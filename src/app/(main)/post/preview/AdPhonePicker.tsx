"use client";

/**
 * AdPhonePicker — which phone number buyers reach for one contact on the
 * Review page's Contact Details.
 *
 * The choices are the account's own verified numbers (up to 3, primary
 * first), plus the number this contact already had when editing an older ad.
 * They are listed one per line (a radio each) with what kind of number it is.
 * "Add a phone number" asks the parent to open the Account Settings popup
 * (AddContactDialogs): the number is verified by SMS code, saved on the
 * account, and then picked here. addPost / updatePost check the number again
 * on the server (lib/adPhone.ts).
 */

import { useId } from "react";
import { Plus } from "lucide-react";
import { LaRadio } from "@/components/la";
import { normalizePhoneDigits } from "@/lib/validation";
import type { AccountContact } from "@/components/contact-editors";

const samePhone = (a: string, b: string) => normalizePhoneDigits(a) === normalizePhoneDigits(b);

export function AdPhonePicker({
  accountNumbers,
  value,
  onChange,
  onAddNumber,
  describe,
  title = "Phone for this ad",
}: {
  /** The account's own verified numbers (primary first). */
  accountNumbers: string[];
  /** The phone currently on this contact. */
  value: string;
  onChange: (phone: string) => void;
  /** Opens the add-a-number popup; omitted when the account already has 3. */
  onAddNumber?: () => void;
  /** Short label for a number, e.g. "Primary number". */
  describe?: (phone: string) => string;
  title?: string;
}) {
  const groupName = useId();
  // A number kept from the ad being edited is offered too.
  const choices = [...accountNumbers];
  if (value && !choices.some((n) => samePhone(n, value))) choices.push(value);
  const selected = choices.find((n) => samePhone(n, value));

  return (
    <div className="flex flex-col gap-3">
      {choices.length > 0 && (
        <div role="radiogroup" aria-label={title} className="flex flex-col">
          <p className="mb-1 text-sm font-semibold text-slate-800">{title}</p>
          {choices.map((n) => (
            <div
              key={n}
              className="flex items-center justify-between gap-3 border-b border-slate-200 py-3"
            >
              <span className="min-w-0 text-sm text-slate-700">
                {describe?.(n) && <span className="block font-medium text-slate-900">{describe(n)}</span>}
                <span className="block break-all">{n}</span>
              </span>
              <LaRadio
                name={groupName}
                value={n}
                checked={selected === n}
                onChange={() => onChange(n)}
                aria-label={`Use ${n}`}
              />
            </div>
          ))}
        </div>
      )}

      {onAddNumber ? (
        <button
          type="button"
          onClick={onAddNumber}
          className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800"
        >
          <Plus className="size-4" aria-hidden />
          {choices.length ? "Add another phone number" : "Add a phone number"}
        </button>
      ) : (
        choices.length > 0 && (
          <p className="text-sm text-slate-600">
            Your account has 3 phone numbers — the most it can hold. Change them in Account Settings.
          </p>
        )
      )}
    </div>
  );
}

/**
 * PhoneSlots — the account's phone numbers as a table, one per line, each with
 * a radio to pick it for this ad: "Contact 1 (Primary)", then "Contact 2
 * (Secondary)" and "Contact 3 (Secondary)" ONLY when those numbers exist.
 * "+ Add another phone number" sits under the table while the account has
 * room (up to 3 numbers); the add popup fills the next free slot.
 */
export function PhoneSlots({
  account,
  value,
  onChange,
  onAddNumber,
}: {
  account: AccountContact;
  /** The phone currently chosen for this ad. */
  value: string;
  onChange: (phone: string) => void;
  /** Opens the add-a-number popup; omitted when all 3 slots are full. */
  onAddNumber?: () => void;
}) {
  const groupName = useId();
  const primary = account.isPrimaryNumberVerified ? account.primaryNumber ?? "" : "";
  const numbers = [
    { phone: primary, kind: "Primary" },
    { phone: account.secondaryNumber1 ?? "", kind: "Secondary" },
    { phone: account.secondaryNumber2 ?? "", kind: "Secondary" },
  ].filter((n) => n.phone);
  const rows = numbers.map((n, i) => ({ ...n, label: `Contact ${i + 1} (${n.kind})` }));
  // A number kept from the ad being edited that isn't on the account any more.
  const keptOld = value && !rows.some((r) => samePhone(r.phone, value)) ? value : "";

  return (
    <div className="flex flex-col gap-3">
      {(rows.length > 0 || keptOld) && (
        <div role="radiogroup" aria-label="Phone for this ad" className="flex flex-col border-t border-slate-200">
          {rows.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-3 border-b border-slate-200 py-3">
              <div className="min-w-0 text-sm">
                <p className="font-medium text-slate-900">{r.label}</p>
                <p className="break-all text-slate-700">{r.phone}</p>
              </div>
              <LaRadio
                name={groupName}
                value={r.phone}
                checked={samePhone(r.phone, value)}
                onChange={() => onChange(r.phone)}
                aria-label={`Use ${r.label}`}
              />
            </div>
          ))}
          {keptOld && (
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 py-3">
              <div className="min-w-0 text-sm">
                <p className="font-medium text-slate-900">Number on this ad</p>
                <p className="break-all text-slate-700">{keptOld}</p>
              </div>
              <LaRadio name={groupName} value={keptOld} checked onChange={() => onChange(keptOld)} aria-label={`Use ${keptOld}`} />
            </div>
          )}
        </div>
      )}

      {onAddNumber && (
        <button
          type="button"
          onClick={onAddNumber}
          className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800"
        >
          <Plus className="size-4" aria-hidden />
          Add another phone number
        </button>
      )}
    </div>
  );
}
