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
import { Mail, Phone, Plus, Trash2 } from "lucide-react";
import { LaButton, LaInput } from "@/components/la";
import {
  AddContactDialogs,
  nextFreePhoneField,
  verifiedAccountNumbers,
  type AccountContact,
} from "@/components/contact-editors";
import { ToggleButtonGroup, ToggleGroupButton } from "@/components/toggle-group/CompoundToggleGroup";
import { sanitizeFullNameInput } from "@/lib/validation";
import { MAX_EXTRA_CONTACTS, type AdContact } from "@/lib/adContacts";
import { cn } from "@/lib/utils";
import { AdPhonePicker } from "./AdPhonePicker";

type MainContact = { name: string; email: string; phone: string; showPhone: boolean };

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
}: {
  main: MainContact;
  /** The signed-in account's email / numbers and whether they're verified. */
  account: AccountContact;
  onMainPhoneChange: (phone: string) => void;
  onMainShowChange: (show: boolean) => void;
  onEmailAdded: (email: string) => void;
  extras: AdContact[];
  onExtrasChange: (extras: AdContact[]) => void;
}) {
  const [dialog, setDialog] = useState<Dialog>(null);

  const accountNumbers = verifiedAccountNumbers(account);
  const canAddNumber = nextFreePhoneField(account) !== null;
  const needsEmail = !account.email || !account.isEmailVerified;
  const needsPhone = accountNumbers.length === 0;

  const updateExtra = (i: number, patch: Partial<AdContact>) =>
    onExtrasChange(extras.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const addNumberFor = (target: "main" | number) =>
    canAddNumber ? () => setDialog({ kind: "phone", target }) : undefined;

  return (
    <div className="flex flex-col gap-4">
      {/* Missing email / phone — posting still works, but ask them to add it */}
      {(needsEmail || needsPhone) && (
        <div role="status" className="flex flex-col gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-semibold text-amber-900">
            {needsEmail && needsPhone
              ? "Add your email and phone number"
              : needsEmail
                ? "Add your email address"
                : "Add a phone number"}
          </p>
          <p className="text-sm text-amber-900">
            You can post this ad now
            {needsPhone ? " — without a phone number buyers can only reach you by Chat" : ""}.
            {needsEmail ? " Add an email so we can tell you about messages and your ad." : ""} It&apos;s
            saved to your account too.
          </p>
          <div className="flex flex-wrap gap-2">
            {needsEmail && (
              <LaButton type="button" intent="outline" onClick={() => setDialog({ kind: "email" })}>
                <Mail className="size-4" aria-hidden />
                Add email
              </LaButton>
            )}
            {needsPhone && (
              <LaButton type="button" intent="outline" onClick={() => setDialog({ kind: "phone", target: "main" })}>
                <Phone className="size-4" aria-hidden />
                Add phone number
              </LaButton>
            )}
          </div>
        </div>
      )}

      {/* Contact 1 — the seller */}
      <ContactCard
        heading="Contact 1 (you)"
        show={main.showPhone}
        onShowChange={onMainShowChange}
        hasPhone={!!main.phone}
      >
        <dl className="flex flex-col gap-1 text-sm">
          <div>
            <dt className="sr-only">Name</dt>
            <dd className="font-semibold text-slate-900">{main.name || "—"}</dd>
          </div>
          <div>
            <dt className="sr-only">Email</dt>
            <dd className="text-slate-700">
              {main.email && !needsEmail ? main.email : "No email yet"}
            </dd>
          </div>
        </dl>
        <AdPhonePicker
          accountNumbers={accountNumbers}
          value={main.phone}
          onChange={onMainPhoneChange}
          onAddNumber={addNumberFor("main")}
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
          hasPhone={!!c.phone}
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
          <AdPhonePicker
            title="Phone"
            accountNumbers={accountNumbers}
            value={c.phone}
            onChange={(phone) => updateExtra(i, { phone })}
            onAddNumber={addNumberFor(i)}
          />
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

/** One contact: details on the left, "Show publicly?" Yes / No on the right (stacked on phones). */
function ContactCard({
  heading,
  show,
  onShowChange,
  onRemove,
  hasPhone,
  children,
}: {
  heading: string;
  show: boolean;
  onShowChange: (show: boolean) => void;
  onRemove?: () => void;
  hasPhone: boolean;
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
          {hasPhone ? (
            <>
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
            </>
          ) : (
            <p className="text-sm text-slate-600">No phone number — buyers use Chat.</p>
          )}
        </div>
      </div>
    </div>
  );
}
