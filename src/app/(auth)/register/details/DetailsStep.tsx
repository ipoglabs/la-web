"use client";

/**
 * DetailsStep — Step 3 · Review & complete Full Name, DOB, Gender
 *
 * Per `md/feature-spec-doc/register-journey.md` (locked 2026-07-15):
 * Full Name, DOB, Gender are mandatory for every account regardless of
 * signup method. Google/Apple pre-fill Full Name (via registerStore's
 * `markAccountCreated(prefillFullName)`) — the user can still edit it here.
 * Magic Link / Phone OTP have no name from the provider, so this field
 * starts empty for those methods. DOB enforces the same 18+ age gate used
 * on Profile (`isAgeValid`) — no exceptions for any signup method.
 *
 * Security-model note: by the time this step is reached, identity has
 * already been proven and the account is already (silently) created — see
 * `registerStore.ts` header. This step only completes the profile, it
 * does not gate account/session existence.
 *
 * TODO (API):
 *  - PATCH /api/users/me { fullName, gender, dateOfBirthIso } once a real
 *    user id exists (see registerStore TODO)
 */

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { LaButton, LaCard, LaInput, LaRadio } from "@/components/la";
import { useConfettiCelebration } from "@/lib/hooks/useConfettiCelebration";
import { DateInput } from "@/components/date-input";
import { isAgeValid, isValidFullName, sanitizeFullNameInput } from "@/lib/validation";
import { useOnboardingStore } from "@/lib/stores/onboardingStore";

export function DetailsStep() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const method = useOnboardingStore((s) => s.method);
  const verified = useOnboardingStore((s) => s.verified);
  const identifier = useOnboardingStore((s) => s.identifier);
  const accountCreated = useOnboardingStore((s) => s.accountCreated);
  const storeFullName = useOnboardingStore((s) => s.fullName);
  const storeGender = useOnboardingStore((s) => s.gender);
  const storeDob = useOnboardingStore((s) => s.dateOfBirthIso);
  const proof = useOnboardingStore((s) => s.proof);
  const setDetails = useOnboardingStore((s) => s.setDetails);
  const reset = useOnboardingStore((s) => s.reset);

  const [fullName, setFullName] = useState(storeFullName);
  const [nameTouched, setNameTouched] = useState(false);
  const [gender, setGender] = useState<"Male" | "Female" | "Prefer not to say" | null>(storeGender);
  const [dateOfBirthIso, setDateOfBirthIso] = useState(storeDob);
  const [submitting, setSubmitting] = useState(false);
  const { celebrate } = useConfettiCelebration();
  // Set once a successful submit starts navigating away — reset() nulls
  // `method` while this component is still mounted, which would otherwise
  // trip the guard effect below and redirect to /register mid-navigation.
  const leavingRef = useRef(false);

  // Guard: must have chosen a method, and if it needs verification, must be verified.
  // NOTE: this route is entered two ways — (1) the normal Register journey,
  // or (2) Login's no-match convergence hand-off (Google/Apple/Magic-Link/
  // Phone-OTP identity proven but no existing account found — see
  // `md/feature-spec-doc/login-journey.md` Architecture). The guard logic
  // below is identical either way — it only checks `onboardingStore` state,
  // never which journey called it. This is intentional, not a bug.
  useEffect(() => {
    if (leavingRef.current) return;
    if (!method || !accountCreated) {
      router.replace("/register");
      return;
    }
    const needsVerify = method === "phone_otp" || method === "magic_link";
    if (needsVerify && !verified) {
      router.replace("/register/verify");
      return;
    }
    // Apple never gives us a trustworthy email (see apple-callback/route.ts)
    // — every Apple sign-up must detour through apple-email to collect +
    // verify a real one (identifier) before Details, same idea as
    // needsVerify above for phone_otp/magic_link.
    if (method === "apple" && !identifier) {
      router.replace("/register/apple-email");
    }
  }, [method, verified, identifier, accountCreated, router]);

  if (!method || !accountCreated) return null;
  if ((method === "phone_otp" || method === "magic_link") && !verified) return null;
  if (method === "apple" && !identifier) return null;

  const trimmedName = fullName.trim();
  const nameError =
    trimmedName.length === 0 ? "Full name is required" :
    trimmedName.length < 2 ? "Enter at least 2 characters" :
    trimmedName.length > 60 ? "Keep it under 60 characters" :
    !isValidFullName(trimmedName) ? "Enter a valid name" :
    null;

  const isDobComplete = !!dateOfBirthIso;
  const isAdult = isDobComplete && isAgeValid(dateOfBirthIso, 18);
  const dobError = isDobComplete && !isAdult ? "You must be at least 18 years old" : undefined;

  const canContinue = !nameError && isDobComplete && isAdult && gender !== null;

  // Last step of sign-up: creates the account via POST /api/auth/complete-profile.
  // Roles are no longer asked here (default Individual; editable in Profile).
  // Redirects to `?redirect=` when present, else `/`.
  async function handleContinue() {
    setNameTouched(true);
    if (!canContinue || gender === null || submitting) return;
    setDetails(trimmedName, gender, dateOfBirthIso);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/complete-profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          method,
          identifier,
          proof,
          fullName: trimmedName,
          gender,
          dateOfBirthIso,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `complete-profile failed (${res.status})`);
      }
      const { data } = (await res.json()) as { data: { id: string; isAdmin?: boolean } };
      leavingRef.current = true;
      const firstName = trimmedName.split(/\s+/)[0] || "there";
      toast.success(`Welcome, ${firstName}! Your account is ready.`);
      await celebrate();
      reset();
      // The admin account always lands on /admin, ignoring any ?redirect=.
      router.push(data.isAdmin ? "/admin" : searchParams.get("redirect") || "/");
      // Re-run the root layout so AppHeader picks up the new session.
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      toast.error(message || "Couldn't finish setting up your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="w-full flex items-center justify-center bg-[#e9eef4] px-4 py-8">
      <LaCard className="w-full max-w-xs rounded-2xl p-6 flex flex-col gap-4">
        {/* Heading */}
        <div className="flex flex-col gap-1 text-center">
          <h1 className="text-2xl font-bold text-slate-800">Tell us a bit about you</h1>
          <p className="text-sm text-slate-600">
            {storeFullName
              ? "We've pre-filled what your provider gave us — feel free to edit."
              : "This helps us keep your account secure and personal."}
          </p>
        </div>

        {/* Full Name */}
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-700">Full Name</p>
          <LaInput
            value={fullName}
            onChange={(e) => setFullName(sanitizeFullNameInput(e.target.value).slice(0, 60))}
            onBlur={() => setNameTouched(true)}
            placeholder="Enter your full name"
            maxLength={60}
            status={nameTouched && nameError ? "error" : "default"}
          />
          {nameTouched && nameError && (
            <p role="alert" className="text-sm font-medium text-red-600">
              {nameError}
            </p>
          )}
        </div>

        {/* Date of Birth */}
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-700">Date of Birth</p>
          <DateInput
            value={dateOfBirthIso}
            onChange={(iso) => setDateOfBirthIso(iso ?? "")}
            inputFormat="DMY"
            blurDisplay="long"
            error={dobError}
          />
        </div>

        {/* Gender */}
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-700">Gender</p>
          <fieldset aria-label="Gender" className="flex flex-wrap gap-5">
            {((["Male", "Female", "Prefer not to say"] as const)).map((g) => (
              <LaRadio
                key={g}
                name="gender"
                value={g}
                label={g}
                checked={gender === g}
                onChange={() => setGender(g)}
              />
            ))}
          </fieldset>
        </div>

        <LaButton intent="primary" size="default" className="w-full" disabled={submitting} onClick={handleContinue}>
          {submitting ? "Creating Account…" : "Create Account"}
        </LaButton>
    </LaCard>
    </div>
  );
}
