"use client";

/**
 * AdPhonePicker — which phone number buyers reach for one contact on the
 * Review page's Contact Details.
 *
 * The choices are the account's own verified numbers (up to 3, primary
 * first), plus the number this contact already had when editing an older ad.
 * "Add a phone number" asks the parent to open the Account Settings popup
 * (AddContactDialogs): the number is verified by SMS code, saved on the
 * account, and then picked here. addPost / updatePost check the number again
 * on the server (lib/adPhone.ts).
 */

import { Plus } from "lucide-react";
import { ToggleButtonGroup, ToggleGroupButton } from "@/components/toggle-group/CompoundToggleGroup";
import { normalizePhoneDigits } from "@/lib/validation";

const samePhone = (a: string, b: string) => normalizePhoneDigits(a) === normalizePhoneDigits(b);

export function AdPhonePicker({
  accountNumbers,
  value,
  onChange,
  onAddNumber,
  title = "Phone for this ad",
}: {
  /** The account's own verified numbers (primary first). */
  accountNumbers: string[];
  /** The phone currently on this contact. */
  value: string;
  onChange: (phone: string) => void;
  /** Opens the add-a-number popup; omitted when the account already has 3. */
  onAddNumber?: () => void;
  title?: string;
}) {
  // A number kept from the ad being edited is offered too.
  const choices = [...accountNumbers];
  if (value && !choices.some((n) => samePhone(n, value))) choices.push(value);
  const selected = choices.find((n) => samePhone(n, value));

  return (
    <div className="mt-2 flex flex-col gap-3">
      {choices.length > 0 && (
        <ToggleButtonGroup
          title={title}
          singleSelect
          value={selected ? [selected] : []}
          onChange={(v) => v[0] && onChange(v[0])}
        >
          {choices.map((n) => (
            <ToggleGroupButton key={n} value={n}>
              {n}
            </ToggleGroupButton>
          ))}
        </ToggleButtonGroup>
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
