// The Listed By every post form ends with. Forms that ask it their own way
// (Property: Owner · Agent · Middleman, Vehicles: Owner · Dealer, Jobs, …)
// keep their field; every other form gets this one. getPostFormSchema puts
// either at the bottom as its own "Listed By" section.

import type { FormFieldDef } from "./types";

export const COMMON_LISTED_BY_FIELD: FormFieldDef = {
  key: "listedBy",
  type: "select",
  label: "Listed By",
  required: true,
  options: [
    { value: "Owner", label: "Owner" },
    { value: "Business", label: "Business" },
    { value: "Middleman", label: "Middleman" },
  ],
};

// ── Definitions ──────────────────────────────────────────────────────────────
// What each Listed By answer means, shown under the chips for the picked one.
// Keyed by option label; Owner/Agent/Middleman depend on the category.

const OWNER_BY_CATEGORY: Record<string, string> = {
  Property: "you own this property.",
  Vehicles: "you own this vehicle.",
  Pets: "it's your own pet.",
  Business: "you own this business.",
};

const DEFINITIONS: Record<string, string> = {
  // Property
  Agent: "you're a property agent or broker listing it for the owner.",
  Builder: "the company that built or is building this property.",
  Developer: "the company that built or is building this property.",
  "Owner / Live-in landlord": "you own the home, and may live there too.",
  "Current tenant": "you rent the home and are looking for a flatmate or someone to take over.",
  "PG / Hostel Operator": "you run a PG or hostel.",
  "Hostel Operator": "you run a hostel or student housing.",
  "Accommodation Provider": "you run student accommodation as a business.",
  University: "a university or college offering its own housing.",
  "Property Manager": "you manage the property for the owner.",
  // Vehicles
  Dealer: "a dealer, showroom or shop selling it as a business.",
  Broker: "you're arranging the sale for the owner, for a fee.",
  Private: "you're a private seller, not a business.",
  Trade: "you sell as a business — a garage, breaker or parts shop.",
  // Jobs
  Employer: "you're hiring for your own company.",
  Consultancy: "you're recruiting on behalf of another company.",
  "Recruitment Agency": "you're recruiting on behalf of another company.",
  // Services, Pets, Business
  Individual: "you're one person, not a company.",
  Company: "a registered company or firm.",
  Firm: "a registered company or firm.",
  Freelancer: "you work for yourself.",
  Agency: "an agency with a team.",
  "Studio / Clinic": "a studio, gym or clinic.",
  "Shop / Company": "a shop or company.",
  "Studio / Agency": "a studio or agency with a team.",
  Breeder: "you bred these pets.",
  "Pet Shop": "a pet shop selling it.",
  "Rescue / Shelter": "a rescue or shelter rehoming the pet.",
  "Individual mentor": "you mentor founders yourself.",
  Organisation: "an accelerator, incubator or company.",
  "Government programme": "a government scheme or body.",
  Trainer: "you run the training yourself.",
  "Training Company": "a company that runs training.",
  Institution: "a college, university or institute.",
  // Common
  Business: "a shop, dealer or company listing it.",
};

/** "Term: meaning" lines, one per option, for a Listed By field in `category`.
 *  The common field (Wanted ads and forms without their own) keeps the general
 *  Owner wording: "you own this vehicle" is wrong on a Wanted ad. */
export function listedByHint(field: FormFieldDef, category: string): string | undefined {
  const common = field === COMMON_LISTED_BY_FIELD;
  const labels = (field.options ?? []).map((o) => o.label);
  const hasAgent = labels.includes("Agent");
  const lines = labels.flatMap((label) => {
    const meaning =
      label === "Owner"
        ? (!common && OWNER_BY_CATEGORY[category]) || "it's your own item, service or post."
        : label === "Middleman"
          ? `you're listing for the owner but aren't ${hasAgent ? "an agent" : "a business"} — e.g. family, a friend or a caretaker.`
          : DEFINITIONS[label];
    return meaning ? [`${label}: ${meaning}`] : [];
  });
  return lines.length > 0 ? lines.join("\n") : undefined;
}
