/**
 * models/PostCategorySetting.ts
 *
 * Per country: whether la-web is open there at all, and which categories and
 * subcategories it shows. Set by Super Admins / Admins in the back office
 * (lokalads-bo → Countries & Categories), read through lib/visibleCategories.ts.
 *
 * One document per country (ISO code, upper case: "IN", "GB", "SG").
 *   hidden            true = la-web is closed in this country: visitors get the
 *                     "not available" picker, new ads are refused. Its ads and
 *                     accounts stay and come back when it's switched on again.
 *   categories        the category ids shown, any from config/categories.
 *                     A category added to the code later stays hidden in
 *                     that country until someone ticks it.
 *   offSubcategories  subcategories switched off inside a shown category, so a
 *                     new subcategory is open until someone unticks it.
 *   maxDrafts         how many unfinished-ad drafts one account may keep in this
 *                     country (Review page → "Save as draft"); 0 turns drafts off.
 *                     Unset = the default in lib/drafts.ts (SG 1, IN 2, GB 3).
 * No document = the country's `enabledCategories` (config/countries), all
 * subcategories open: the starting point until the back office saves.
 *
 * Existing ads are kept either way; hidden categories just aren't offered.
 */

import mongoose, { Schema, Model } from "mongoose";

export interface IPostCategorySetting {
  country: string;
  hidden: boolean;
  /** Category ids shown (config/categories), e.g. "property". */
  categories: string[];
  /** "<categoryId>/<subcategoryId>", e.g. "property/to_buy". */
  offSubcategories: string[];
  /** Post drafts one account may keep in this country (0 = drafts off). Unset = lib/drafts.ts default. */
  maxDrafts?: number;
  updatedBy?: string;
  updatedAt?: Date;
}

const PostCategorySettingSchema = new Schema<IPostCategorySetting>(
  {
    country: { type: String, required: true, unique: true },
    hidden: { type: Boolean, default: false },
    categories: { type: [String], default: [] },
    offSubcategories: { type: [String], default: [] },
    maxDrafts: { type: Number, min: 0 },
    updatedBy: String,
  },
  { timestamps: true, collection: "postcategorysettings" },
);

const PostCategorySetting: Model<IPostCategorySetting> =
  (mongoose.models.PostCategorySetting as Model<IPostCategorySetting>) ||
  mongoose.model<IPostCategorySetting>("PostCategorySetting", PostCategorySettingSchema);

export default PostCategorySetting;
