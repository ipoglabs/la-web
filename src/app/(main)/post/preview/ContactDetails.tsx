"use client";

/**
 * ContactDetails — the Review page's contact block (up to 3 contacts).
 *
 * Contact 1 is the seller: name and email from the profile, the phone picked
 * from the account's verified numbers. Contacts 2 and 3 ("Add another
 * contact") are a name and one of the account's numbers too. Every contact
 * has its own "Show publicly?" Yes / No; buyers only ever see name + phone,
 * never email.
 *
 * Sellers who registered with only an email or only a phone can still post.
 * A notice at the top asks them to add what's missing, and "Add email" /
 * "Add a phone number" open the same popups as Account Settings
 * (AddContactDialogs) — the email / number is verified by code and saved on
 * the account (up to 3 numbers), without leaving this page.
 *
 * Saved on the ad as seller_info (contact 1) and seller_info.extraContacts
 * (the others) — lib/adContactsServer.ts checks them again on the server.
 */

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { LaInput } from "@/components/la";
import {
  AddContactDialogs,
  nextFreePhoneField,
  verifiedAccountNumbers,
  type AccountContact,
} from "@/components/contact-editors";
import { ToggleButtonGroup, ToggleGroupButton } from "@/components/toggle-group/CompoundToggleGroup";
import { normalizePhoneDigits, sanitizeFullNameInput } from "@/lib/validation";
import type { AdContact } from "@/lib/adContacts";
import { cn } from "@/lib/utils";
import { AdPhonePicker, PhoneSlots } from "./AdPhonePicker";

/** What is wrong with the contact block (shown in red where it happens). */
export type ContactErrors = {
  name?: string;
  reach?: string;
  showPhone?: string;
  extras?: { name?: string; phone?: string }[];
};

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" data-review-error className="text-sm font-medium text-rose-700">
      {message}
    </p>
  );
}

type MainContact = { name: string; email: string; phone: string; showPhone: boolean | undefined };

/** Which popup is open, and for which contact a new number is meant ("main" or an extra's index). */
type Dialog = { kind: "email" } | { kind: "phone"; target: "main" | number } | null;

export function ContactDetails({
  main,
  account,
  onMainPhoneChange,
  onMainShowChange,
  onEmailAdded,
  extras,
  onExtrasChange,
  errors = {},
}: {
  main: MainContact;
  /** The signed-in account's email / numbers and whether they're verified. */
  account: AccountContact;
  onMainPhoneChange: (phone: string) => void;
  onMainShowChange: (show: boolean) => void;
  onEmailAdded: (email: string) => void;
  extras: AdContact[];
  onExtrasChange: (extras: AdContact[]) => void;
  errors?: ContactErrors;
}) {
  const [dialog, setDialog] = useState<Dialog>(null);

  const accountNumbers = verifiedAccountNumbers(account);
  const canAddNumber = nextFreePhoneField(account) !== null;
  const needsEmail = !account.email || !account.isEmailVerified;
  const needsPhone = accountNumbers.length === 0;

  /** "Contact 1 (Primary number)" … — the account's numbers in order, as in the Review design. */
  const describeNumber = (phone: string) => {
    const i = accountNumbers.findIndex((n) => normalizePhoneDigits(n) === normalizePhoneDigits(phone));
    if (i < 0) return "";
    const isPrimary = account.isPrimaryNumberVerified && i === 0;
    return `Contact ${i + 1} (${isPrimary ? "Primary" : "Secondary"})`;
  };

  const updateExtra = (i: number, patch: Partial<AdContact>) =>
    onExtrasChange(extras.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const addNumberFor = (target: "main" | number) =>
    canAddNumber ? () => setDialog({ kind: "phone", target }) : undefined;

  return (
    <div className="flex flex-col gap-4">
      {/* Contact 1 — the seller: name, then either "add a phone number" or the
          show-the-number question with the numbers table */}
      <div className="flex flex-col gap-4">
        <p className="text-sm text-slate-700">
          <span className="font-semibold text-slate-800">Name: </span>
          {main.name || "—"}
        </p>
        <FieldError message={errors.name} />

        {needsEmail && (
          <div className="flex flex-col items-start gap-1.5">
            <p className="text-sm text-slate-700">
              Add an email so we can tell you about messages and your ad.
            </p>
            <button
              type="button"
              onClick={() => setDialog({ kind: "email" })}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800"
            >
              <Plus className="size-4" aria-hidden />
              Add email
            </button>
          </div>
        )}

        <FieldError message={errors.reach} />

        {needsPhone ? (
          <div className="flex flex-col items-start gap-1.5">
            <p className="text-sm text-slate-700">
              No phone number yet — add one so buyers can call you. Without it they can only reach you by Chat.
            </p>
            <button
              type="button"
              onClick={() => setDialog({ kind: "phone", target: "main" })}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800"
            >
              <Plus className="size-4" aria-hidden />
              Add phone number
            </button>
          </div>
        ) : (
          <>
            <ToggleButtonGroup
              title="Do you want to show the below phone number to the public for this ad?"
              singleSelect
              requireSelection
              value={main.showPhone === undefined ? [] : [main.showPhone ? "yes" : "no"]}
              onChange={(v) => v[0] && onMainShowChange(v[0] === "yes")}
            >
              <ToggleGroupButton value="yes">Yes</ToggleGroupButton>
              <ToggleGroupButton value="no">No</ToggleGroupButton>
            </ToggleButtonGroup>
            <FieldError message={errors.showPhone} />
            {/* The numbers always show; only an explicit No hides them. */}
            {main.showPhone === false ? (
              <p className="text-sm text-slate-700">Hidden — buyers use Chat.</p>
            ) : (
              <PhoneSlots
                account={account}
                value={main.phone}
                onChange={onMainPhoneChange}
                onAddNumber={addNumberFor("main")}
              />
            )}
          </>
        )}
      </div>

      {/* Contacts 2 and 3 */}
      {extras.map((c, i) => (
        <ContactCard
          key={i}
          heading={`Additional contact ${i + 1}`}
          show={c.showPhone}
          onShowChange={(showPhone) => updateExtra(i, { showPhone })}
          onRemove={() => onExtrasChange(extras.filter((_, j) => j !== i))}
          hasPhone={!!c.phone}
          errors={errors.extras?.[i]}
          details={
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
          }
        >
          <AdPhonePicker
            title="Phone"
            accountNumbers={accountNumbers}
            value={c.phone}
            onChange={(phone) => updateExtra(i, { phone })}
            onAddNumber={addNumberFor(i)}
            describe={describeNumber}
          />
        </ContactCard>
      ))}

      <AddContactDialogs
        open={dialog?.kind ?? null}
        onClose={() => setDialog(null)}
        account={account}
        onSaved={(kind, value) => {
          if (kind === "email") {
            onEmailAdded(value);
            return;
          }
          // The new number goes on the contact that asked for it.
          const target = dialog?.kind === "phone" ? dialog.target : "main";
          if (target === "main") onMainPhoneChange(value);
          else updateExtra(target, { phone: value });
        }}
      />
    </div>
  );
}

/**
 * One contact, laid out like the other Review sections (no box): a bold
 * heading, the name, "Do you want to show the phone number?" Yes / No, then
 * the numbers one per line. Extra contacts are set off by a divider.
 */
function ContactCard({
  heading,
  show,
  onShowChange,
  onRemove,
  hasPhone,
  details,
  children,
  className,
  errors,
}: {
  heading: string;
  show: boolean;
  onShowChange: (show: boolean) => void;
  onRemove?: () => void;
  hasPhone: boolean;
  details: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  errors?: { name?: string; phone?: string };
}) {
  return (
    <div className={cn("flex flex-col gap-4", onRemove && "border-t border-slate-200 pt-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-bold text-slate-800">{heading}</p>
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

      {details}
      <FieldError message={errors?.name} />

      {hasPhone ? (
        <div className="flex flex-col gap-2">
          <ToggleButtonGroup
            title="Do you want to show the phone number?"
            singleSelect
            requireSelection
            value={[show ? "yes" : "no"]}
            onChange={(v) => v[0] && onShowChange(v[0] === "yes")}
          >
            <ToggleGroupButton value="yes">Yes</ToggleGroupButton>
            <ToggleGroupButton value="no">No</ToggleGroupButton>
          </ToggleButtonGroup>
          <p className="text-sm text-slate-700">
            {show ? "Buyers see the name and number." : "Hidden — buyers use Chat."}
          </p>
        </div>
      ) : (
        <p className="text-sm text-slate-700">No phone number — buyers use Chat.</p>
      )}

      <FieldError message={errors?.phone} />

      {children}
    </div>
  );
}
