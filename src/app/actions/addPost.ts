"use server";

import connectDB from "@/lib/db";
import Post from "@/models/post";
import { generateAdsId } from "@/lib/generateAdsId";
import mongoose from "mongoose";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth";
import { COUNTRY_COOKIE, isAllowedCountry } from "@/lib/country-context";
import { isCategoryOpen } from "@/lib/visibleCategories";
import { sendListingStatusEmail } from "@/lib/listings/sendListingStatusEmail";
import { isEmailMutedUser } from "@/lib/emailMutedUsers";
import { getVerificationStatus } from "@/lib/verification";
import { AD_PHONE_ERROR, isAllowedAdPhone } from "@/lib/adPhone";
import { extraContactsError, readExtraContacts } from "@/lib/adContactsServer";
import { logActivity } from "@/lib/activityLog";
import {
  getSubmissionSchema,
  readSchemaValues,
  validateSubmission,
} from "@/posting/form-schema/validateSubmission";
import { singaporeShortLetError } from "@/posting/form-schema/singaporeShortLets";
import { recordOptionRequests } from "@/posting/form-schema/optionRequests";

type LocationData = {
  address?: string;
  lat?: number;
  lng?: number;
};

function safeParse<T = unknown>(val: string, fallback: T): T {
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

const pullString = (v: FormDataEntryValue | null | undefined): string | undefined => {
  const s = typeof v === "string" ? v : "";
  const t = s.trim();
  return t || undefined;
};

const pullNumber = (v: FormDataEntryValue | null | undefined): number | undefined => {
  const s = pullString(v);
  if (!s) return undefined;
  const n = Number(s);
  return Number.isNaN(n) ? undefined : n;
};

const pullArray = (v: FormDataEntryValue | null | undefined): string[] => {
  const s = pullString(v);
  if (!s) return [];

  const parsed = safeParse<unknown>(s, []);
  if (Array.isArray(parsed)) {
    return parsed.map((x) => String(x).trim()).filter(Boolean);
  }

  return s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
};

function normalizeEmail(e?: string): string | undefined {
  return e ? String(e).trim().toLowerCase() : undefined;
}

function getCountryCodeFromLocation(location: LocationData): string {
  const address = location?.address?.toLowerCase() || "";

  if (address.includes("india")) return "IND";
  if (address.includes("singapore")) return "SG";
  if (
    address.includes("uae") ||
    address.includes("united arab emirates") ||
    address.includes("dubai") ||
    address.includes("abu dhabi")
  ) {
    return "UAE";
  }

  return "GLB";
}

function getCountryCode(formData: FormData, location: LocationData): string {
  const explicitCountry =
    pullString(formData.get("country")) ||
    pullString(formData.get("countryCode"));

  if (explicitCountry) {
    return explicitCountry.toUpperCase();
  }

  return getCountryCodeFromLocation(location);
}

function getImages(formData: FormData): string[] {
  const base = process.env.R2_PUBLIC_URL || "";
  return formData
    .getAll("imageUrl")
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter((url) => url.startsWith("http") && (!base || url.startsWith(base)));
}

export async function addPost(
  formData: FormData
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  try {
    await connectDB();

    const session = await getSession();

    if (!session || !session.userId) {
      return { ok: false, error: "Unauthorized user" };
    }

    if (!mongoose.Types.ObjectId.isValid(session.userId)) {
      return { ok: false, error: "Invalid userId" };
    }

    // Posting requires a fully-registered account, not just a signed-in
    // one — a partially-registered sign-up (e.g. Apple, before the
    // separately-collected email in register/apple-email is verified, or
    // anyone who has never added/verified a phone number) can browse and
    // hold a session, but can't publish a listing until both contact
    // channels are verified — buyers/sellers need a reachable email AND
    // phone for a live ad.
    const verification = await getVerificationStatus(session.userId);
    if (!verification) {
      return { ok: false, error: "Unauthorized user" };
    }
    // One verified channel is enough (email OR phone) — the Review page
    // asks for the other one but doesn't block on it.
    if (!verification.hasVerifiedContact) {
      return {
        ok: false,
        error: "Please verify your email or phone number before posting an ad.",
      };
    }

    const ownerId = new mongoose.Types.ObjectId(session.userId);
    const ownerEmail = normalizeEmail(session.email);

    // Use the client-pre-generated postId as _id so it matches the R2 folder.
    // Validate strictly — reject anything that isn't a 24-char hex ObjectId.
    const rawPostId = pullString(formData.get("postId"));
    const preGenId =
      rawPostId && /^[a-f0-9]{24}$/.test(rawPostId)
        ? new mongoose.Types.ObjectId(rawPostId)
        : undefined;

    const name =
      pullString(formData.get("name")) ||
      pullString(formData.get("jobTitle")) ||
      pullString(formData.get("projectTitle"));

    const description = pullString(formData.get("description"));
    const category = pullString(formData.get("category"));
    const subcategory = pullString(formData.get("subcategory"));

    const locationRaw = (formData.get("locationData") as string) || "";
    const location: LocationData = locationRaw
      ? safeParse<LocationData>(locationRaw, {})
      : {};

    const seller_info = {
      name:
        pullString(formData.get("seller_info.name")) ||
        pullString(formData.get("sellerInfo.name")) ||
        "",
      email:
        normalizeEmail(
          pullString(formData.get("seller_info.email")) ||
            pullString(formData.get("sellerInfo.email"))
        ) ||
        ownerEmail ||
        "",
      phone:
        pullString(formData.get("seller_info.phone")) ||
        pullString(formData.get("sellerInfo.phone")) ||
        "",
      // Hidden unless the seller switched it on (Review page → Contact).
      showPhone: formData.get("seller_info.showPhone") === "true",
      extraContacts: readExtraContacts(formData) ?? [],
    };

    const images = getImages(formData);

    const facilities = pullArray(formData.get("facilities"));
    const amenities = pullArray(formData.get("amenities"));

    const postData = {
      ownerId,
      category,
      subcategory,
      name,
      description,
      location,
      seller_info,
      images,
      facilities,
      amenities,

      // Property / Commercial
      propertyType: pullString(formData.get("propertyType")),
      beds: pullNumber(formData.get("beds")),
      baths: pullNumber(formData.get("baths")),
      rentPrice: pullNumber(formData.get("rentPrice")),
      salePrice: pullNumber(formData.get("salePrice")),
      deposit: pullNumber(formData.get("deposit")),
      occupancy: pullString(formData.get("occupancy")),
      gender_pref: pullString(formData.get("gender_pref")),
      builtup_area: pullNumber(formData.get("builtup_area")),
      carpet_area: pullNumber(formData.get("carpet_area")),
      floor: pullNumber(formData.get("floor")),
      totalFloors: pullNumber(formData.get("totalFloors")),
      furnishing: pullString(formData.get("furnishing")),
      washrooms: pullNumber(formData.get("washrooms")),
      pantry: pullString(formData.get("pantry")),
      parkingSpaces: pullNumber(formData.get("parkingSpaces")),
      maintenance: pullNumber(formData.get("maintenance")),
      available_from: pullString(formData.get("available_from")),
      leaseTerm: pullNumber(formData.get("leaseTerm")),
      powerBackup: pullString(formData.get("powerBackup")),

      // Holiday
      holidayType: pullString(formData.get("holidayType")),
      guests: pullNumber(formData.get("guests")),
      house_rules: pullArray(formData.get("house_rules")),
      rateNightly: pullNumber(formData.get("rateNightly")),
      rateWeekly: pullNumber(formData.get("rateWeekly")),
      rateMonthly: pullNumber(formData.get("rateMonthly")),

      // Room rental
      type: pullString(formData.get("type")),
      rent: pullNumber(formData.get("rent")),
      preferred_tenants: pullString(formData.get("preferred_tenants")),
      rules: pullArray(formData.get("rules")),

      // Sale extras
      plot_area: pullNumber(formData.get("plot_area")),
      negotiable: pullString(formData.get("negotiable")),
      ownership: pullString(formData.get("ownership")),
      age: pullString(formData.get("age")),

      // Jobs
      company: pullString(formData.get("company")),
      clientName: pullString(formData.get("clientName")),
      jobType: pullString(formData.get("jobType")),
      workMode: pullString(formData.get("workMode")),
      salary: pullNumber(formData.get("salary")),
      hourlyRate: pullNumber(formData.get("hourlyRate")),
      stipendType: pullString(formData.get("stipendType")),
      stipendAmount: pullNumber(formData.get("stipendAmount")),
      startDate: pullString(formData.get("startDate")),
      endDate: pullString(formData.get("endDate")),
      duration: pullString(formData.get("duration")),
      contractDuration: pullString(formData.get("contractDuration")),
      workingHours: pullString(formData.get("workingHours")),
      deadline: pullString(formData.get("deadline")),
      applyLink: pullString(formData.get("applyLink")),
      projectType: pullString(formData.get("projectType")),
      budgetType: pullString(formData.get("budgetType")),
      budgetAmount: pullNumber(formData.get("budgetAmount")),
      experience: pullString(formData.get("experience")),
      skills: pullArray(formData.get("skills")),
      benefits: pullArray(formData.get("benefits")),
      shifts: pullArray(formData.get("shifts")),
      candidateName: pullString(formData.get("candidateName")),
      preferred_locations: pullArray(formData.get("preferred_locations")),
      minBudget: pullNumber(formData.get("minBudget")),
      maxBudget: pullNumber(formData.get("maxBudget")),
      minArea: pullNumber(formData.get("minArea")),

      // Vehicles
      make: pullString(formData.get("make")),
      model: pullString(formData.get("model")),
      year: pullNumber(formData.get("year")),
      kms: pullNumber(formData.get("kms")),
      fuelType: pullString(formData.get("fuelType")),
      transmission: pullString(formData.get("transmission")),
      bodyType: pullString(formData.get("bodyType")),
      color: pullString(formData.get("color")),
      condition: pullString(formData.get("condition")),
      ownerType: pullString(formData.get("ownerType")),
      registrationNumber: pullString(formData.get("registrationNumber")),
      insuranceValidTill: pullString(formData.get("insuranceValidTill")),
      serviceHistory: pullString(formData.get("serviceHistory")),
      features: pullArray(formData.get("features")),
      engineCapacity: pullNumber(formData.get("engineCapacity")),
      seatingCapacity: pullNumber(formData.get("seatingCapacity")),

      // Parts (Vehicles)
      partsCategory: pullString(formData.get("partsCategory")),
      brand: pullString(formData.get("brand")),
      compatibility: pullArray(formData.get("compatibility")),

      // Pets: Adoption
      petName: pullString(formData.get("petName")),
      petType: pullString(formData.get("petType")),
      breed: pullString(formData.get("breed")),
      ageText: pullString(formData.get("age")) || pullString(formData.get("ageText")),
      gender: pullString(formData.get("gender")),
      vaccination: pullString(formData.get("vaccination")),
      size: pullString(formData.get("size")),

      // Pets: Wanted
      wantedPetType: pullString(formData.get("wantedPetType")),
      breedPreference: pullString(formData.get("breedPreference")),
      agePreference: pullString(formData.get("agePreference")),
      genderPreference: pullString(formData.get("genderPreference")),
      sizePreference: pullString(formData.get("sizePreference")),
      budget: pullNumber(formData.get("budget")),

      // Pets: Accessories
      accessoryName: pullString(formData.get("accessoryName")),

      // Pets: Lost & Found
      reportType: pullString(formData.get("reportType")),
      lastSeenLocation: pullString(formData.get("lastSeenLocation")),
      lfDate: pullString(formData.get("date")),

      // Pets: Services
      serviceType: pullString(formData.get("serviceType")),
      serviceProviderName: pullString(formData.get("serviceProviderName")),
      availability: pullString(formData.get("availability")),

      // Services
      educationType: pullString(formData.get("educationType")),
      subject: pullString(formData.get("subject")),
      mode: pullString(formData.get("mode")),
      qualification: pullString(formData.get("qualification")),
      cuisineType: pullString(formData.get("cuisineType")),
      dietaryOptions: pullArray(formData.get("dietaryOptions")),
      deliveryAvailable: pullString(formData.get("deliveryAvailable")),
      providerName: pullString(formData.get("providerName")),
      consultationMode: pullString(formData.get("consultationMode")),
      rateType: pullString(formData.get("rateType")),
      destination: pullString(formData.get("destination")),
      packageDetails: pullString(formData.get("packageDetails")),
      agencyName: pullString(formData.get("agencyName")),
      durationText:
        pullString(formData.get("duration")) ||
        pullString(formData.get("durationText")),
      level: pullString(formData.get("level")),
      urgency: pullString(formData.get("urgency")),
    };

    const errors: string[] = [];

    if (!postData.name) errors.push("Title is required");
    if (!postData.description) errors.push("Description is required");
    if (!postData.category) errors.push("Category is required");
    if (!postData.subcategory) errors.push("Subcategory is required");
    if (!postData.seller_info?.name) errors.push("Contact name is required");
    // An unverified email isn't a way to reach the seller.
    if (!verification.isEmailVerified) postData.seller_info.email = "";
    if (!postData.seller_info?.email && !postData.seller_info?.phone) {
      errors.push("Add an email or phone number to your contact details");
    }

    if (errors.length) {
      return { ok: false, error: errors.join(" • ") };
    }

    // The ad's phone, when it has one, must be the seller's own verified
    // number (lib/adPhone.ts). No phone = buyers reach the seller by Chat.
    if (!postData.seller_info.phone) {
      postData.seller_info.showPhone = false;
    } else if (!(await isAllowedAdPhone(session.userId, postData.seller_info.phone))) {
      return { ok: false, error: AD_PHONE_ERROR };
    }
    const contactsError = await extraContactsError(session.userId, postData.seller_info.extraContacts);
    if (contactsError) return { ok: false, error: contactsError };

    // Market this post belongs to, from the same country cookie the rest of
    // the app reads (see lib/country-context.ts) — public listings read
    // paths scope by this field. A post created without a valid cookie (rare
    // — the country gate normally sets one before /post is reachable) is
    // left without a country rather than guessed, and stays visible in every
    // market's read query (see models/post.ts's `country` field comment).
    //
    // The post page sends the market whose form the seller filled in
    // ("market"); that wins over the cookie, which can change mid-post
    // (another tab, a market switch) and once saved a UK post as India's.
    const cookieStore = await cookies();
    const market = (pullString(formData.get("market")) ?? "").toUpperCase();
    const rawCountry = isAllowedCountry(market) ? market : (cookieStore.get(COUNTRY_COOKIE)?.value ?? "");
    const country = isAllowedCountry(rawCountry) ? rawCountry.toLowerCase() : undefined;

    // The back office can hide a category / subcategory per country
    // (lib/visibleCategories.ts); the post flow doesn't offer it, this stops a
    // stale draft or a hand-made request getting round that.
    if (country && !(await isCategoryOpen(country, postData.category!, postData.subcategory!))) {
      return { ok: false, error: `${postData.category} › ${postData.subcategory} isn't open for new ads in your country.` };
    }

    // DB-driven form: read exactly the fields the rendered schema defines
    // (overriding the hand-written mapping above for those keys) and
    // enforce its rules, so the client can't skip them.
    const { schema, error: schemaLookupError } = await getSubmissionSchema({
      category: postData.category,
      subcategory: postData.subcategory,
      country,
    });
    if (schemaLookupError) {
      return { ok: false, error: schemaLookupError };
    }

    let attributes: Record<string, unknown> | undefined;
    if (schema) {
      const values = readSchemaValues(formData, schema);
      Object.assign(postData, values.fields);
      // Fields the schema left empty or hid (e.g. Rent on a sale listing)
      // mustn't keep a value from the generic mapping above.
      for (const key of values.unset) delete (postData as Record<string, unknown>)[key];
      attributes = Object.keys(values.attributes).length ? values.attributes : undefined;

      const schemaErrors = validateSubmission(schema, { ...postData, ...attributes });
      if (schemaErrors.length) {
        return { ok: false, error: schemaErrors.join(" • ") };
      }
    }

    const shortLetError = singaporeShortLetError(category, subcategory, { ...postData, ...attributes }, location.address);
    if (shortLetError) return { ok: false, error: shortLetError };

    const adsId = await generateAdsId();

    const newPost = new Post({
      ...(preGenId ? { _id: preGenId } : {}),
      ...postData,
      attributes,
      adsId,
      country,
    });

    await newPost.save();

    // Dropdown values typed that aren't options go to the admin's queue.
    // Test accounts (EMAIL_MUTED_USER_IDS) never trigger email.
    const emailMuted = isEmailMutedUser(ownerId);
    if (schema) await recordOptionRequests(schema, { ...postData, ...attributes }, String(newPost._id), { notify: !emailMuted });

    await logActivity(ownerId, "POST_CREATED", { postId: String(newPost._id), title: postData.name });

    if (postData.seller_info?.email && !emailMuted) {
      try {
        // New ads start as "pending" until the back office approves them, so
        // this is the "under review" notice. The "your listing is live" email
        // is sent on approval (api/internal/listing-moderated).
        await sendListingStatusEmail({
          email: postData.seller_info.email,
          listingTitle: postData.name ?? "",
          listingId: adsId,
          status: "under_review",
        });
      } catch (err) {
        console.error("Listing under-review email failed:", err);
      }
    }

    return { ok: true, id: String(newPost._id) };
  } catch (e: unknown) {
    console.error("addPost error:", e);

    if (e instanceof Error) {
      return { ok: false, error: e.message || "Server error" };
    }

    return { ok: false, error: "Server error" };
  }
}