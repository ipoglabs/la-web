/**
 * lib/adContactsServer.ts — server side of an ad's extra contacts
 * (see lib/adContacts.ts): read them from the post form and check them.
 */

import { sanitizeText } from "@/lib/validation";
import { isAllowedAdPhone } from "@/lib/adPhone";
import { MAX_EXTRA_CONTACTS, type AdContact } from "@/lib/adContacts";

const NAME_MAX = 60;
const PHONE_MAX = 25;

/** Reads `seller_info.extraContacts` (JSON) from the post form; undefined when the form didn't send it. */
export function readExtraContacts(formData: FormData): AdContact[] | undefined {
  if (!formData.has("seller_info.extraContacts")) return undefined;
  let raw: unknown;
  try {
    raw = JSON.parse(String(formData.get("seller_info.extraContacts")));
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_EXTRA_CONTACTS).map((c) => {
    const item = (c ?? {}) as Record<string, unknown>;
    return {
      name: sanitizeText(item.name, NAME_MAX) ?? "",
      phone: sanitizeText(item.phone, PHONE_MAX) ?? "",
      showPhone: item.showPhone === true,
    };
  });
}

/**
 * Error message when an extra contact is incomplete or its number wasn't
 * verified; null when all are fine. `previous` are the ad's saved extra
 * contacts (editing) — their numbers stay allowed without a new code.
 */
export async function extraContactsError(
  userId: string,
  contacts: AdContact[],
  previous: AdContact[] = [],
): Promise<string | null> {
  for (const [i, c] of contacts.entries()) {
    const label = `Contact ${i + 2}`;
    if (!c.name) return `${label}: please add a name.`;
    if (!c.phone) return `${label}: please add a phone number.`;
    const wasOnAd = previous.find((p) => p.phone === c.phone)?.phone;
    if (!(await isAllowedAdPhone(userId, c.phone, wasOnAd))) {
      return `${label}: please verify the phone number with the code we text to it (Review page → Contact Details).`;
    }
  }
  return null;
}
