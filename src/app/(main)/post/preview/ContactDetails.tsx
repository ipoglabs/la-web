"use client";

/**
 * ContactDetails — the Review page's contact block (up to 3 contacts).
 *
 * Contact 1 is the seller: name and email from the profile, the phone picked
 * from their verified numbers or verified by SMS code (AdPhonePicker).
 * "Add another contact" adds up to 2 more people — a name and a phone number,
 * verified by SMS code the same way. Every contact has its own
 * "Show publicly?" Yes / No; buyers only ever see name + phone, never email.
 *
 * Saved on the ad as seller_info (contact 1) and seller_info.extraContacts
 * (the others) — lib/adContacts.ts checks them again on the server.
 */

import { Plus, Trash2 } from "lucide-react";
import { LaButton, LaInput } from "@/components/la";
import { ToggleButtonGroup, ToggleGroupButton } from "@/components/toggle-group/CompoundToggleGroup";
import { sanitizeFullNameInput } from "@/lib/validation";
import { MAX_EXTRA_CONTACTS, type AdContact } from "@/lib/adContacts";
import { cn } from "@/lib/utils";
import { AdPhonePicker } from "./AdPhonePicker";

type MainContact = { name: string; email: string; phone: string; showPhone: boolean };

export function ContactDetails({
  main,
  accountNumbers,
  onMainPhoneChange,
  onMainShowChange,
  extras,
  onExtrasChange,
}: {
  main: MainContact;
  /** The account's own verified numbers (primary first). */
  accountNumbers: string[];
  onMainPhoneChange: (phone: string) => void;
  onMainShowChange: (show: boolean) => void;
  extras: AdContact[];
  onExtrasChange: (extras: AdContact[]) => void;
}) {
  const updateExtra = (i: number, patch: Partial<AdContact>) =>
    onExtrasChange(extras.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  return (
    <div className="flex flex-col gap-4">
      {/* Contact 1 — the seller */}
      <ContactCard
        heading="Contact 1 (you)"
        show={main.showPhone}
        onShowChange={onMainShowChange}
      >
        <dl className="flex flex-col gap-1 text-sm">
          <div>
            <dt className="sr-only">Name</dt>
            <dd className="font-semibold text-slate-900">{main.name || "—"}</dd>
          </div>
          <div>
            <dt className="sr-only">Email</dt>
            <dd className="text-slate-700">{main.email || "—"}</dd>
          </div>
        </dl>
        <AdPhonePicker
          accountNumbers={accountNumbers}
          value={main.phone}
          onChange={onMainPhoneChange}
          showPhone={main.showPhone}
          onShowPhoneChange={onMainShowChange}
          showVisibility={false}
        />
      </ContactCard>

      {/* Contacts 2 and 3 */}
      {extras.map((c, i) => (
        <ContactCard
          key={i}
          heading={`Contact ${i + 2}`}
          show={c.showPhone}
          onShowChange={(showPhone) => updateExtra(i, { showPhone })}
          onRemove={() => onExtrasChange(extras.filter((_, j) => j !== i))}
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`extra-contact-${i}-name`} className="text-sm font-semibold text-slate-800">
              Name
            </label>
            <LaInput
              id={`extra-contact-${i}-name`}
              value={c.name}
              maxLength={60}
              placeholder="e.g. Priya Raman"
              onChange={(e) => updateExtra(i, { name: sanitizeFullNameInput(e.target.value) })}
            />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-slate-800">Phone</span>
            <AdPhonePicker
              accountNumbers={[]}
              value={c.phone}
              onChange={(phone) => updateExtra(i, { phone })}
              showPhone={c.showPhone}
              onShowPhoneChange={(showPhone) => updateExtra(i, { showPhone })}
              showVisibility={false}
              addLabel={c.phone ? "Use a different number" : "Add and verify a phone number"}
            />
          </div>
        </ContactCard>
      ))}

      {/* Add another — up to 3 contacts in all */}
      {extras.length < MAX_EXTRA_CONTACTS && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
          <p className="text-sm font-medium text-slate-700">Add another contact?</p>
          <LaButton
            type="button"
            intent="outline"
            className="self-start"
            onClick={() => onExtrasChange([...extras, { name: "", phone: "", showPhone: true }])}
          >
            <Plus className="size-4" aria-hidden />
            Add
          </LaButton>
        </div>
      )}
    </div>
  );
}

/** One contact: details on the left, "Show publicly?" Yes / No on the right (stacked on phones). */
function ContactCard({
  heading,
  show,
  onShowChange,
  onRemove,
  children,
}: {
  heading: string;
  show: boolean;
  onShowChange: (show: boolean) => void;
  onRemove?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-300 bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-slate-900">{heading}</p>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex items-center gap-1 text-sm font-semibold text-rose-700 hover:text-rose-800"
          >
            <Trash2 className="size-4" aria-hidden />
            Remove
          </button>
        )}
      </div>
      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-3">{children}</div>
        <div
          className={cn(
            "flex flex-col gap-2 border-t border-slate-200 pt-3",
            "sm:w-44 sm:shrink-0 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4",
          )}
        >
          <ToggleButtonGroup
            title="Show publicly?"
            singleSelect
            requireSelection
            value={[show ? "yes" : "no"]}
            onChange={(v) => v[0] && onShowChange(v[0] === "yes")}
          >
            <ToggleGroupButton value="yes">Yes</ToggleGroupButton>
            <ToggleGroupButton value="no">No</ToggleGroupButton>
          </ToggleButtonGroup>
          <p className="text-sm text-slate-600">
            {show ? "Buyers see the name and number." : "Hidden — buyers use Chat."}
          </p>
        </div>
      </div>
    </div>
  );
}
