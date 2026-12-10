/**
 * lib/adContacts.ts
 *
 * Extra contacts on an ad — the people buyers may reach besides the seller
 * (Review page → Contact Details → "Add another contact"). The seller's own
 * contact stays in `seller_info` (name / email / phone / showPhone); these
 * sit next to it as `seller_info.extraContacts`, at most MAX_EXTRA_CONTACTS.
 *
 * Each extra contact is a name and a phone number (verified by SMS code, like
 * "Use another number for this ad"), and its own "show publicly" choice.
 * Buyers only ever see name + phone of contacts set to show; never an email.
 *
 * Browser-safe (type + limit). Reading and checking them on the server is in
 * lib/adContactsServer.ts.
 */

export type AdContact = {
  name: string;
  phone: string;
  /** Show this contact's name + phone to buyers (off = hidden). */
  showPhone: boolean;
};

/** Main contact + 2 more = 3 contacts per ad. */
export const MAX_EXTRA_CONTACTS = 2;
