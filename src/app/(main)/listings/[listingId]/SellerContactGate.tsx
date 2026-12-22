"use client";

/**
 * SellerContactGate — thin client wrapper around SellerCard.
 *
 * Added 2026-07-13 as part of the listing-detail Seller Card gap analysis
 * (see md/architecture/api/07-real-api-gap-inventory.md domains 4 & 5).
 * Deliberately does NOT modify SellerCard.tsx's markup/styling — that file
 * stays exactly as designed. This component only adds two things around it:
 *
 *  1. Own-listing guard — `isOwnListing` is computed server-side in page.tsx
 *     (session.id === seller.id) and passed in as a plain boolean prop
 *     (serializable across the Server → Client boundary, unlike a function).
 *     When true, SellerCard is not rendered at all — a seller should never
 *     see Email/Call/ChitChat CTAs on their own ad. Per the journey doc
 *     (md/architecture/journeys/03-listing-detail.md#page-load-sequence),
 *     the correct treatment is to swap those CTAs for an edit affordance.
 *
 *  2. Email/Call wiring — SellerCard's onEmail/onCall props existed but were
 *     never passed a function (page.tsx is a Server Component and can't hand
 *     a closure to a "use client" child directly). Real auth-gated
 *     email/reveal-phone endpoints don't exist yet (still 📐 in the gap
 *     inventory), so for now these show an honest "sign in to contact" toast
 *     instead of a silently-dead button — TODO [INTEGRATION]: replace both
 *     with the real calls once /api/auth/* and phone-reveal exist.
 */

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { PencilLine, Phone } from "lucide-react";
import { LaResponsiveEditor, LaTextarea } from "@/components/la";
import { useRouter } from "next/navigation";
import SellerCard from "./SellerCard";
import type { Seller } from "@/types/listing";

interface SellerContactGateProps {
  seller: Seller;
  variant?: "right" | "left";
  isOwnListing: boolean;
  /** Needed only for the own-listing "Edit" link. */
  listingId: string;
}

function handleEmail() {
  toast.info("Sign in to email this seller");
}

function handleCall() {
  toast.info("Sign in to reveal this seller's phone number");
}

const EMAIL_MIN = 5;
const EMAIL_MAX = 1000;

/** POST /api/ads/{id}/email — saved as a chat message, seller is emailed a link to it. */
async function sendSellerEmail(listingId: string, message: string): Promise<{ conversationId: string } | null> {
  try {
    const res = await fetch(`/api/ads/${encodeURIComponent(listingId)}/email`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ message }),
    });
    if (res.status === 201) return (await res.json()) as { conversationId: string };
    const err = ((await res.json().catch(() => ({}))) as { error?: string }).error;
    if (res.status === 401) toast.info("Sign in to email this seller");
    else if (res.status === 403 && err === "not_verified") toast.info("Verify your email or phone number to message sellers");
    else if (res.status === 403 && err === "blocked") toast.error("You can't message this seller");
    else if (res.status === 403) toast.error("This seller can't be messaged right now");
    else if (res.status === 429) toast.error("Too many messages — try again in a little while");
    else if (res.status === 400 && err) toast.error(err);
    else toast.error("Couldn't send your message. Please try again.");
  } catch {
    toast.error("Couldn't send your message. Please try again.");
  }
  return null;
}

type RevealedContact = { name: string; phone: string };

/** Phone numbers the seller chose to show — fetched from the auth-gated
 *  GET /api/ads/{id}/phone, never part of the public listing payload. */
async function fetchPhones(listingId: string): Promise<RevealedContact[] | null> {
  try {
    const res = await fetch(`/api/ads/${encodeURIComponent(listingId)}/phone`, { cache: "no-store" });
    if (res.ok) return ((await res.json()) as { contacts: RevealedContact[] }).contacts;
    if (res.status === 401) toast.info("Sign in to see this seller's phone number");
    else if (res.status === 403) toast.info("Verify your email or phone number to see phone numbers");
    else if (res.status === 429) toast.error("Too many requests — try again in a little while");
    else toast.error("Couldn't load the phone number. Please try again.");
  } catch {
    toast.error("Couldn't load the phone number. Please try again.");
  }
  return null;
}

export default function SellerContactGate({ seller, variant = "right", isOwnListing, listingId }: SellerContactGateProps) {
  const [contacts, setContacts] = useState<RevealedContact[] | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const [emailOpen, setEmailOpen] = useState(false);
  const [emailText, setEmailText] = useState("");
  const [sending, setSending] = useState(false);

  function handleEmailClick() {
    if (!seller.id) return handleEmail(); // mock catalog seller — nobody to email
    setEmailOpen(true);
  }

  async function handleSendEmail() {
    const text = emailText.trim();
    if (sending || text.length < EMAIL_MIN) return;
    setSending(true);
    const sent = await sendSellerEmail(listingId, text);
    setSending(false);
    if (!sent) return;
    setEmailOpen(false);
    setEmailText("");
    toast.success("Message sent — we've told the seller.", {
      action: { label: "Open chat", onClick: () => router.push(`/chat?conv=${sent.conversationId}`) },
    });
  }

  // Mock catalog sellers have no real owner, so there is nothing to reveal.
  async function handleReveal() {
    if (!seller.id) return handleCall();
    if (loading) return;
    setLoading(true);
    const found = await fetchPhones(listingId);
    setLoading(false);
    if (!found) return;
    if (found.length === 0) toast.info("This seller prefers Chat — send them a message");
    else setContacts(found);
  }

  if (isOwnListing) {
    return (
      <section className="bg-white px-4 py-5 border border-slate-900/25 rounded-md shadow-sm flex items-center justify-between gap-3">
        <p className="text-sm text-slate-600">This is your listing — buyers see your contact details here.</p>
        <Link
          href={`/myads?edit=${listingId}`}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-900 shrink-0"
        >
          <PencilLine className="size-4" />
          Edit
        </Link>
      </section>
    );
  }

  return (
    <>
      <SellerCard seller={seller} variant={variant} onEmail={handleEmailClick} onCall={handleReveal} />
      <LaResponsiveEditor
        open={emailOpen}
        onOpenChange={(o) => !sending && setEmailOpen(o)}
        title="Email seller"
        onSave={handleSendEmail}
        saveLabel={sending ? "Sending…" : "Send"}
        saveDisabled={sending || emailText.trim().length < EMAIL_MIN}
      >
        <div className="space-y-2 px-6 py-4">
          <label htmlFor="email-seller-message" className="block text-sm font-semibold text-slate-800">
            Your message
          </label>
          <LaTextarea
            id="email-seller-message"
            value={emailText}
            onChange={(e) => setEmailText(e.target.value)}
            maxLength={EMAIL_MAX}
            rows={5}
            placeholder="Hi, is this still available?"
          />
          <p className="text-sm text-slate-600">
            The seller gets an email with a link to reply in LokalAds chat. Your email address and phone number stay private.
          </p>
        </div>
      </LaResponsiveEditor>
      <LaResponsiveEditor
        open={contacts !== null}
        onOpenChange={(o) => !o && setContacts(null)}
        title="Call seller"
        onSave={() => setContacts(null)}
        hideSaveButton
        cancelLabel="Close"
      >
        <ul className="divide-y divide-slate-200 px-6 py-2">
          {(contacts ?? []).map((c) => (
            <li key={c.phone} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{c.name}</p>
                <p className="text-base text-slate-700">{c.phone}</p>
              </div>
              <a
                href={`tel:${c.phone.replace(/[^\d+]/g, "")}`}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700"
              >
                <Phone className="size-4" />
                Call
              </a>
            </li>
          ))}
        </ul>
      </LaResponsiveEditor>
    </>
  );
}
