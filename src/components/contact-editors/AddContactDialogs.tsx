"use client";

/**
 * AddContactDialogs — add an email or a phone number to the signed-in
 * account from anywhere in the app, without leaving the page.
 *
 * Opens the same popups Account Settings uses (ChangeEmailEditor /
 * AddPhoneEditor: enter → 6-digit code → saved), then saves through the same
 * updateContact() server action, so the new email / number is on the account
 * straight away — not only on whatever the user was doing.
 *
 * Phone numbers fill the account's 3 slots in order: primary (when missing
 * or never verified), then secondary 1, then secondary 2. With all 3 taken
 * there is nothing to add here; manage them in Account Settings.
 *
 * Used by the post wizard's Review page (Contact Details) for sellers who
 * registered with only an email or only a phone.
 */

import { toast } from "sonner";
import { updateContact } from "@/app/actions/profile/updateContact";
import { useAuthStore } from "@/store/authStore";
import { AddPhoneEditor } from "./AddPhoneEditor";
import { ChangeEmailEditor } from "./ChangeEmailEditor";

export type PhoneField = "primaryNumber" | "secondaryNumber1" | "secondaryNumber2";

export type AccountContact = {
  email?: string;
  isEmailVerified?: boolean;
  primaryNumber?: string;
  isPrimaryNumberVerified?: boolean;
  secondaryNumber1?: string;
  secondaryNumber2?: string;
};

/** The account slot a newly added number goes into; null when all 3 are taken. */
export function nextFreePhoneField(account: AccountContact): PhoneField | null {
  if (!account.primaryNumber || !account.isPrimaryNumberVerified) return "primaryNumber";
  if (!account.secondaryNumber1) return "secondaryNumber1";
  if (!account.secondaryNumber2) return "secondaryNumber2";
  return null;
}

/** The account's verified numbers, primary first. */
export function verifiedAccountNumbers(account: AccountContact): string[] {
  return [
    account.isPrimaryNumberVerified ? account.primaryNumber : "",
    account.secondaryNumber1,
    account.secondaryNumber2,
  ].filter((n): n is string => !!n);
}

export type AddContactKind = "email" | "phone";

export function AddContactDialogs({
  open,
  onClose,
  account,
  onSaved,
}: {
  /** Which popup is open; null = none. */
  open: AddContactKind | null;
  onClose: () => void;
  account: AccountContact;
  /** Called after the email / number is saved on the account. */
  onSaved?: (kind: AddContactKind, value: string) => void;
}) {
  const verifiedPrimary = account.isPrimaryNumberVerified ? account.primaryNumber ?? "" : "";

  async function saveEmail(email: string) {
    try {
      await updateContact({ field: "email", value: email });
      useAuthStore.getState().updateUser({ email: email.toLowerCase(), isEmailVerified: true });
      toast.success("Email added to your account");
      onSaved?.("email", email.toLowerCase());
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save your email");
    }
  }

  async function savePhone(fullNumber: string) {
    const field = nextFreePhoneField(account);
    if (!field) {
      toast.error("Your account already has 3 phone numbers. Remove one in Account Settings first.");
      return;
    }
    try {
      await updateContact({ field, value: fullNumber });
      useAuthStore
        .getState()
        .updateUser(
          field === "primaryNumber"
            ? { primaryNumber: fullNumber, isPrimaryNumberVerified: true }
            : { [field]: fullNumber },
        );
      toast.success("Phone number added to your account");
      onSaved?.("phone", fullNumber);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save the phone number");
    }
  }

  return (
    <>
      {open === "email" && (
        <ChangeEmailEditor
          open
          onOpenChange={(o) => !o && onClose()}
          currentEmail={account.email ?? ""}
          currentVerified={!!account.isEmailVerified}
          primaryPhone={verifiedPrimary}
          onVerified={saveEmail}
        />
      )}
      {open === "phone" && (
        <AddPhoneEditor
          open
          onOpenChange={(o) => !o && onClose()}
          existingNumbers={verifiedAccountNumbers(account)}
          onVerified={savePhone}
        />
      )}
    </>
  );
}
