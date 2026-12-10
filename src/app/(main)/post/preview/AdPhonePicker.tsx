"use client";

/**
 * AdPhonePicker — the phone number buyers reach for this ad, on the Review
 * page's Contact section.
 *
 * The seller picks one of their account's verified numbers, or uses another
 * number for just this ad: the same PhoneNumberInput + 6-digit code flow as
 * adding a number on /profile (sendOtp / verifyOtp, channel "phone"). Only a
 * verified number is handed to `onChange`; addPost / updatePost check it
 * again on the server (lib/adPhone.ts).
 *
 * Under it, the same "Visible to buyers / Hidden — reachable via Chat only"
 * switch as each number on /profile, saved on the ad as seller_info.showPhone
 * (off by default).
 */

import { useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff } from "lucide-react";
import { LaButton, LaSwitch } from "@/components/la";
import { PhoneNumberInput } from "@/components/phone-number-input/PhoneNumberInput";
import { COUNTRIES, type Country } from "@/components/phone-number-input/countries";
import { useCountry } from "@/components/country/CountryProvider";
import { OtpInput } from "@/components/ui/otp-input";
import { ToggleButtonGroup, ToggleGroupButton } from "@/components/toggle-group/CompoundToggleGroup";
import { useResendTimer } from "@/lib/hooks/useResendTimer";
import { isValidPhone, normalizePhoneDigits } from "@/lib/validation";
import { sendOtp } from "@/app/actions/profile/sendOtp";
import { verifyOtp } from "@/app/actions/profile/verifyOtp";
import { cn } from "@/lib/utils";

const MARKETS = ["IN", "GB", "SG"];
const MIN_DIGITS = 5;

type Stage = "closed" | "enter" | "verify";

const samePhone = (a: string, b: string) => normalizePhoneDigits(a) === normalizePhoneDigits(b);

export function AdPhonePicker({
  accountNumbers,
  value,
  onChange,
  showPhone,
  onShowPhoneChange,
  showVisibility = true,
  addLabel = "Use another number for this ad",
}: {
  /** The account's own verified numbers (primary first). */
  accountNumbers: string[];
  /** The phone currently on this ad. */
  value: string;
  onChange: (phone: string) => void;
  /** Show the number to buyers on this ad (off = hidden). */
  showPhone: boolean;
  onShowPhoneChange: (show: boolean) => void;
  /** Render the "Visible to buyers / Hidden" switch here (off when the parent shows its own choice). */
  showVisibility?: boolean;
  /** Text of the link that opens "enter a number + code". */
  addLabel?: string;
}) {
  const market = useCountry();
  const [stage, setStage] = useState<Stage>("closed");
  const [country, setCountry] = useState<Country>(
    () => COUNTRIES.find((c) => c.code === (market ?? "").toUpperCase()) ?? COUNTRIES[0],
  );
  const [digits, setDigits] = useState("");
  const [error, setError] = useState("");
  const [otpError, setOtpError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);
  const { seconds, enabled, reset } = useResendTimer(30);

  // The ad's number is offered as a choice too when it isn't an account number
  // (verified just now, or kept from the ad being edited).
  const choices = [...accountNumbers];
  if (value && !choices.some((n) => samePhone(n, value))) choices.push(value);
  const selected = choices.find((n) => samePhone(n, value));

  const fullNumber = `+${country.dial} ${digits.trim()}`;

  async function send() {
    if (!isValidPhone(digits.trim(), MIN_DIGITS)) {
      setError(digits.trim() ? `Enter at least ${MIN_DIGITS} digits.` : "Enter a phone number.");
      return;
    }
    const known = choices.find((n) => samePhone(n, fullNumber));
    if (known) {
      // Already verified — just use it.
      onChange(known);
      setStage("closed");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await sendOtp({ channel: "phone", value: fullNumber });
      setDevCode(res.devCode ?? null);
      if (res.devCode) toast.info(`Demo code (no SMS provider yet): ${res.devCode}`);
      reset();
      setStage("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send the code. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(otp: string) {
    setBusy(true);
    try {
      await verifyOtp({ channel: "phone", value: fullNumber, otp });
      onChange(fullNumber);
      toast.success("Number verified for this ad.");
      setStage("closed");
      setDigits("");
    } catch {
      setOtpError(true);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!enabled) return;
    reset();
    try {
      const res = await sendOtp({ channel: "phone", value: fullNumber });
      setDevCode(res.devCode ?? null);
      toast.info(res.devCode ? `Demo code (no SMS provider yet): ${res.devCode}` : "Code resent");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't resend the code");
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-3">
      {choices.length > 0 && (
        <ToggleButtonGroup
          title="Phone for this ad"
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

      {showVisibility && (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2 text-sm text-slate-700">
          {showPhone ? (
            <Eye className="size-4 shrink-0 text-slate-600" strokeWidth={1.75} />
          ) : (
            <EyeOff className="size-4 shrink-0 text-slate-600" strokeWidth={1.75} />
          )}
          <span>{showPhone ? "Visible to buyers" : "Hidden — reachable via Chat only"}</span>
        </div>
        <LaSwitch
          size="default"
          checked={showPhone}
          onCheckedChange={onShowPhoneChange}
          aria-label="Show my number to buyers on this ad"
          className="shrink-0"
        />
      </div>
      )}

      {stage === "closed" ? (
        <button
          type="button"
          onClick={() => {
            setError("");
            setOtpError(false);
            setStage("enter");
          }}
          className="self-start text-sm font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-800"
        >
          {addLabel}
        </button>
      ) : (
        <div className="flex flex-col gap-3 rounded-xl border border-slate-300 bg-white p-4">
          {stage === "enter" ? (
            <>
              <p className="text-sm text-slate-700">We&apos;ll text a 6-digit code to this number to check it.</p>
              <PhoneNumberInput
                value={digits}
                onChange={(d) => {
                  setDigits(d);
                  if (error) setError("");
                }}
                country={country}
                onCountryChange={setCountry}
                onlyCountries={MARKETS}
                placeholder="1234512345"
                label="Phone number"
              />
              {error && (
                <p role="alert" className="text-sm font-medium text-rose-600">
                  {error}
                </p>
              )}
              <div className="flex items-center gap-3">
                <LaButton type="button" onClick={send} disabled={busy}>
                  {busy ? "Sending…" : "Send code"}
                </LaButton>
                <button
                  type="button"
                  onClick={() => setStage("closed")}
                  className="text-sm font-semibold text-slate-600 hover:text-slate-800"
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-sm text-slate-700">
                Enter the 6-digit code we texted to <span className="font-semibold text-slate-900">{fullNumber}</span>
              </p>
              <OtpInput
                error={otpError}
                disabled={busy}
                onComplete={verify}
                onErrorCleared={() => setOtpError(false)}
              />
              {busy ? (
                <p className="text-sm text-slate-600">Checking your code…</p>
              ) : otpError ? (
                <p role="alert" className="text-sm font-medium text-rose-600">
                  That code didn&apos;t match — try again.
                </p>
              ) : devCode ? (
                <p className="text-sm text-slate-600">
                  Demo code (no SMS provider yet): <span className="font-bold tracking-widest text-slate-800">{devCode}</span>
                </p>
              ) : null}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setStage("enter")}
                  className="text-sm font-semibold text-slate-600 hover:text-slate-800"
                >
                  Change number
                </button>
                <button
                  type="button"
                  disabled={!enabled}
                  onClick={resend}
                  className={cn(
                    "text-sm font-semibold",
                    enabled ? "text-blue-700 hover:text-blue-800" : "cursor-not-allowed text-slate-500",
                  )}
                >
                  {enabled ? "Resend code" : `Resend in ${seconds}s`}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
