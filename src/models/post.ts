// src/models/post.ts
import mongoose, {
  Schema,
  models,
  model,
  type HydratedDocument,
  type Model,
} from "mongoose";
// ownerId refs "User": registering that model here means every
// `.populate("ownerId")` works, even in a route that never imports it
// (MissingSchemaError otherwise, depending on what else the server loaded).
import "./user";

export interface IPost {
  name: string;
  description: string;
  images: string[];
  category: string;
  subcategory: string;

  /**
   * Market this post belongs to (lowercase ISO code, e.g. "in" | "gb" | "sg").
   * Set from the country cookie at creation time (see app/actions/addPost.ts).
   * Optional because posts created before this field existed have none — the
   * public listings read paths (getFeaturedListings, /api/listings/[category])
   * treat a missing country as visible in every market rather than nowhere.
   */
  country?: string;

  /** NEW: owner link (for "My Ads") */
  ownerId?: mongoose.Types.ObjectId;
  adsId?: string;

  /** NEW: lifecycle fields */
  status?: "pending" | "active" | "rejected" | "off" | "expired" | "closed" | "deleted";
  rejectionReason?: string;
  /** Set once the seller has been emailed about the current rejection; cleared by the back office on any status change. */
  rejectionEmailSentAt?: Date;
  /** Set once the seller has been emailed that the approved ad is live; cleared by the back office on any status change. */
  liveEmailSentAt?: Date;
  /** Set once the seller has been emailed "listing removed" for the current back-office suspension; cleared by the back office when it suspends again or lifts it. */
  suspensionEmailSentAt?: Date;
  /** Back office: status before an admin suspended the ad (restored on unsuspend). */
  statusBeforeSuspend?: string;
  /** Back office: taken offline because the owner's account was suspended. */
  pausedForOwnerSuspension?: boolean;
  /** Back office: staff froze the ad (status "off"). The seller sees "Frozen" and can't resume it; staff approving or rejecting it clears this. */
  frozenByStaff?: boolean;
  expiresAt?: Date | null;
  lastBumpedAt?: Date;
  deletedAt?: Date;

  location?: {
    address?: string;
    lat?: number;
    lng?: number;
  };

  seller_info: {
    name: string;
    phone: string;
    email: string;
    /** Seller chose to show the number to buyers. Off (missing) = hidden — buyers reach them via Chat. */
    showPhone?: boolean;
    /** Up to 2 more people buyers can reach (lib/adContacts.ts). */
    extraContacts?: { name: string; phone: string; showPhone?: boolean }[];
  };

  /** ===== Property / Rental / Commercial ===== */
  propertyType?: string;
  beds?: number;
  baths?: number;
  rentPrice?: number;
  salePrice?: number;
  deposit?: number;
  facilities?: string[];
  amenities?: string[];
  occupancy?: string;
  gender_pref?: string;

  builtup_area?: number;
  carpet_area?: number;
  floor?: number;
  totalFloors?: number;
  furnishing?: string;
  washrooms?: number;
  pantry?: string;
  parkingSpaces?: number;
  maintenance?: number;
  available_from?: string;
  leaseTerm?: number;
  powerBackup?: string;

  holidayType?: string;
  guests?: number;
  house_rules?: string[];
  rateNightly?: number;
  rateWeekly?: number;
  rateMonthly?: number;

  type?: string;
  rent?: number;
  preferred_tenants?: string;
  rules?: string[];

  plot_area?: number;
  negotiable?: string;
  ownership?: string;
  age?: string;

  /** Search constraints (Wanted posts) */
  minBudget?: number;
  maxBudget?: number;
  minArea?: number;
  preferred_locations?: string[];

  /** ===== Jobs ===== */
  company?: string;
  clientName?: string;
  jobType?: string;
  workMode?: string;
  salary?: number;
  hourlyRate?: number;
  stipendType?: string;
  stipendAmount?: number;
  startDate?: string;
  endDate?: string;
  duration?: string;
  contractDuration?: string;
  workingHours?: string;
  deadline?: string;
  applyLink?: string;
  projectType?: string;
  budgetType?: string;
  budgetAmount?: number;
  experience?: string;
  skills?: string[];
  benefits?: string[];
  shifts?: string[];
  candidateName?: string;

  /** ===== Vehicles ===== */
  make?: string;
  model?: string;
  year?: number;
  kms?: number;
  fuelType?: string;
  transmission?: string;
  bodyType?: string;
  color?: string;
  condition?: string;
  ownerType?: string;
  registrationNumber?: string;
  insuranceValidTill?: string;
  serviceHistory?: string;
  features?: string[];
  engineCapacity?: number;
  seatingCapacity?: number;

  /** ===== Pets ===== */
  // Adoption
  petName?: string;
  petType?: string;
  breed?: string;
  ageText?: string;
  gender?: string;
  vaccination?: string;
  size?: string;
  // Wanted
  wantedPetType?: string;
  breedPreference?: string;
  agePreference?: string;
  genderPreference?: string;
  sizePreference?: string;
  budget?: number;
  // Accessories
  accessoryName?: string;
  partsCategory?: string;
  // Lost & Found
  reportType?: string;
  lastSeenLocation?: string;
  lfDate?: string;
  // Services
  serviceType?: string;
  serviceProviderName?: string;
  availability?: string;

  /** ===== Services (new blocks) ===== */
  // Education
  educationType?: string;
  subject?: string;
  mode?: string;
  qualification?: string;
  price?: number;

  // Food
  cuisineType?: string;
  dietaryOptions?: string[];
  deliveryAvailable?: string;

  // Health
  providerName?: string;
  consultationMode?: string;

  // Technology
  rateType?: string;

  // Travel
  destination?: string;
  packageDetails?: string;
  agencyName?: string;
  durationText?: string;

  // Tutoring
  level?: string;

  // Service → Wanted
  urgency?: string;

  /** DB-driven form fields that have no dedicated path above, keyed by the
   *  form schema's field key (see posting/form-schema/validateSubmission.ts). */
  attributes?: Record<string, unknown>;

  /** ===== Moderation ===== */
  isSuspended?: boolean;
  suspendedAt?: Date;
  suspendedBy?: mongoose.Types.ObjectId;

  /** Real page-view counter — incremented on each listing-detail page load
   *  (see app/(main)/listings/[listingId]/page.tsx). Backs MyAdCard's view
   *  stat on /my-ads. */
  viewCount?: number;

  /** timestamps (added by Mongoose) */
  createdAt?: Date;
  updatedAt?: Date;
}

export type IPostDoc = HydratedDocument<IPost>;

const PostSchema = new Schema<IPost>(
  {
    name: { type: String, required: true },
    description: { type: String, required: true },
    images: { type: [String], default: [] },
    category: { type: String, required: true, index: true },
    subcategory: { type: String, required: true, index: true },
    country: { type: String, lowercase: true, trim: true, index: true },

    /** NEW: owner & lifecycle */
    ownerId: { type: Schema.Types.ObjectId, ref: "User", index: true },
    adsId: { type: String, unique: true, index: true }, 
    status: {
      type: String,
      enum: ["pending", "active", "rejected", "off", "expired", "closed", "deleted"],
      default: "pending",
      index: true,
    },
    rejectionReason: { type: String },
    rejectionEmailSentAt: { type: Date },
    liveEmailSentAt: { type: Date },
    suspensionEmailSentAt: { type: Date },
    statusBeforeSuspend: { type: String },
    pausedForOwnerSuspension: { type: Boolean },
    frozenByStaff: { type: Boolean },
    expiresAt: { type: Date, index: true },
    lastBumpedAt: { type: Date, index: true },
    deletedAt: { type: Date, index: true },
    viewCount: { type: Number, default: 0 },

    // location is optional to match forms that omit it
    location: {
      address: { type: String },
      lat: Number,
      lng: Number,
    },

    seller_info: {
      name: { type: String, required: true },
      // Either may be empty (a seller who registered with only one of them),
      // but addPost / updatePost require at least one.
      phone: { type: String, default: "" },
      email: { type: String, default: "", lowercase: true, trim: true, index: true },
      // Off by default, like the profile's per-number "Visible to buyers" switch.
      showPhone: { type: Boolean, default: false },
      // More contacts for this ad (name + verified phone), max 2 — lib/adContacts.ts.
      extraContacts: {
        type: [
          {
            _id: false,
            name: { type: String, trim: true },
            phone: { type: String, trim: true },
            showPhone: { type: Boolean, default: false },
          },
        ],
        default: undefined,
      },
    },

    /** ===== Property ===== */
    propertyType: String,
    beds: Number,
    baths: Number,
    rentPrice: Number,
    salePrice: Number,
    deposit: Number,
    facilities: { type: [String], default: [] },
    amenities: { type: [String], default: [] },
    occupancy: String,
    gender_pref: String,

    // Commercial
    builtup_area: Number,
    carpet_area: Number,
    floor: Number,
    totalFloors: Number,
    furnishing: String,
    washrooms: Number,
    pantry: String,
    parkingSpaces: Number,
    maintenance: Number,
    available_from: String,
    leaseTerm: Number,
    powerBackup: String,

    // Holiday
    holidayType: String,
    guests: Number,
    house_rules: { type: [String], default: [] },
    rateNightly: Number,
    rateWeekly: Number,
    rateMonthly: Number,

    // Room Rental
    type: String,
    rent: Number,
    preferred_tenants: String,
    rules: { type: [String], default: [] },

    plot_area: Number,
    negotiable: String,
    ownership: String,
    age: String,

    // Search constraints
    minBudget: Number,
    maxBudget: Number,
    minArea: Number,
    preferred_locations: { type: [String], default: [] },

    /** ===== Jobs ===== */
    company: String,
    clientName: String,
    jobType: String,
    workMode: String,
    salary: Number,
    hourlyRate: Number,
    stipendType: String,
    stipendAmount: Number,
    startDate: String,
    endDate: String,
    duration: String,
    contractDuration: String,
    workingHours: String,
    deadline: String,
    applyLink: String,
    projectType: String,
    budgetType: String,
    budgetAmount: Number,
    experience: String,
    skills: { type: [String], default: [] },
    benefits: { type: [String], default: [] },
    shifts: { type: [String], default: [] },

    candidateName: String,

    /** ===== Vehicles ===== */
    make: String,
    model: String,
    year: Number,
    kms: Number,
    fuelType: String,
    transmission: String,
    bodyType: String,
    color: String,
    condition: String,
    ownerType: String,
    registrationNumber: String,
    insuranceValidTill: String,
    serviceHistory: String,
    features: { type: [String], default: [] },
    engineCapacity: Number,
    seatingCapacity: Number,

    /** ===== Pets ===== */
    petName: String,
    petType: String,
    breed: String,
    ageText: String,
    gender: String,
    vaccination: String,
    size: String,
    wantedPetType: String,
    breedPreference: String,
    agePreference: String,
    genderPreference: String,
    sizePreference: String,
    budget: Number,
    accessoryName: String,
    partsCategory: String,
    reportType: String,
    lastSeenLocation: String,
    lfDate: String,
    serviceType: String,
    serviceProviderName: String,
    availability: String,

    /** ===== Services (new blocks) ===== */
    // Education
    educationType: String,
    subject: String,
    mode: String,
    qualification: String,
    price: Number,

    // Food
    cuisineType: String,
    dietaryOptions: { type: [String], default: [] },
    deliveryAvailable: String,

    // Health
    providerName: String,
    consultationMode: String,

    // Technology
    rateType: String,

    // Travel
    destination: String,
    packageDetails: String,
    agencyName: String,
    durationText: String,

    // Tutoring
    level: String,

    // Service wanted
    urgency: String,

    // DB-driven form fields without a dedicated path above
    attributes: { type: Schema.Types.Mixed },

/* 🔴 Moderation — real ad reports live on the separate AdReport collection
   (src/components/report-ad/model.ts). Suspending, approving and
   reviewing reports is done in the back office (lokalads-bo). */

    isSuspended: {
      type: Boolean,
      default: false,
      index: true,
    },

    suspendedAt: Date,

    suspendedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },

  },

  
  { timestamps: true }
);

/** Helpful compound indexes for dashboards & cleanups */
PostSchema.index({ ownerId: 1, updatedAt: -1 });

// Primary public read path (getFeaturedListings.ts, api/listings/[category])
// — every public query filters status:"active" + country, often + category,
// sorted newest-first. Replaces the old { status, updatedAt } index, which
// didn't match any real query (nothing filters status while sorting by
// updatedAt — getMyPosts.ts sorts by updatedAt but filters by ownerId, not
// status, already covered by the index above).
PostSchema.index({ status: 1, country: 1, category: 1, createdAt: -1 });

// getFeaturedListings.ts's "Top Picks" section sorts by lastBumpedAt instead.
PostSchema.index({ status: 1, lastBumpedAt: -1, createdAt: -1 });

const Post: Model<IPost> =
  (models.Post as Model<IPost>) || model<IPost>("Post", PostSchema);

export type PostModel = typeof Post;
export type { IPost as PostDTO };
export default Post;
