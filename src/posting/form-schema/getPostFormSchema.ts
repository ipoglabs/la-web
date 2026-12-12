// Server-side schema lookup shared by /api/post-form-schema and the
// addPost / updatePost actions: the active DB document first
// (models/PostFormSchema.ts), else the code defaults, so the form the user
// sees and the rules the server enforces always come from the same place.

import dbConnect from "@/lib/db";
import PostFormSchema from "@/models/PostFormSchema";
import { getDefaultSchema } from "./defaults";
import { COMMON_LISTED_BY_FIELD, listedByHint } from "./listedBy";
import type { PostFormSchemaData, PostFormSchemaResponse } from "./types";

export async function getPostFormSchema(
  category: string,
  subcategory: string,
  country: string,
): Promise<PostFormSchemaResponse> {
  const cc = country.toUpperCase();

  try {
    await dbConnect();
    const doc = await PostFormSchema.findOne({ category, subcategory, country: cc, active: true })
      .select("category subcategory country version sections -_id")
      .lean<PostFormSchemaData>();
    if (doc) return { schema: arrange(doc, category, subcategory), source: "db" };
  } catch (err) {
    console.error("[post-form-schema] DB lookup failed, using defaults:", err);
  }

  const fallback = getDefaultSchema(category, subcategory, cc);
  return { schema: fallback && arrange(fallback, category, subcategory), source: fallback ? "default" : "none" };
}

/** Layout rules every form follows, whatever order it is stored in. */
export function arrange(schema: PostFormSchemaData, category: string, subcategory: string): PostFormSchemaData {
  return withListedByLast(withDetailsTitle(schema, subcategory), category);
}

/** Every form ends with "Listed By" (plus any field shown only for some
 *  Listed By answers, e.g. Brokerage) as its own section, titled with its
 *  label. A form that doesn't ask it gets the common one (listedBy.ts). */
function withListedByLast(schema: PostFormSchemaData, category: string): PostFormSchemaData {
  const all = schema.sections.flatMap((s) => s.fields);
  const own = all.find((f) => f.key === "listedBy");
  // Every option's definition comes from listedBy.ts, so all forms read alike.
  const listedBy = own ?? COMMON_LISTED_BY_FIELD;
  const withHint = { ...listedBy, hint: listedByHint(listedBy, category) };
  if (!own) {
    return { ...schema, sections: [...schema.sections, { title: withHint.label, fields: [withHint] }] };
  }
  const moving = new Set(["listedBy", ...all.filter((f) => f.showWhen?.field === "listedBy").map((f) => f.key)]);
  const rest = schema.sections
    .map((s) => ({ ...s, fields: s.fields.filter((f) => !moving.has(f.key)) }))
    .filter((s) => s.fields.length > 0);
  return {
    ...schema,
    // Full width in their own section: a half/third width set for their old
    // neighbours (Brokerage sat beside Maintenance) would only wrap the chips.
    sections: [
      ...rest,
      {
        title: listedBy.label,
        fields: all
          .filter((f) => moving.has(f.key))
          .map((f) => ({ ...(f.key === "listedBy" ? withHint : f), width: undefined, phoneWidth: undefined })),
      },
    ],
  };
}

/** The form's main section (its first titled one) is always headed
 *  "<Subcategory> Details", e.g. "Cars Details", whatever title it is stored with. */
function withDetailsTitle(schema: PostFormSchemaData, subcategory: string): PostFormSchemaData {
  const main = schema.sections.findIndex((s) => s.title);
  if (main === -1) return schema;
  return {
    ...schema,
    sections: schema.sections.map((s, i) => (i === main ? { ...s, title: `${subcategory} Details` } : s)),
  };
}
