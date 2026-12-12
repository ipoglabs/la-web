/**
 * app/api/listed-by/route.ts
 *
 * Every post form's Listed By, for the back office (lokalads-bo → Countries &
 * Categories → Listed By): its title, whether it's required, and each option
 * with the one-line definition the form shows when it's picked. Built the same
 * way the post form gets it (getPostFormSchema → arrange), from the live DB
 * forms with the code defaults as fallback, so the two never disagree.
 *
 * Public and read-only: the same text every seller sees on the post form.
 *
 * Response: {
 *   forms: [{ category, subcategory, country: "IN", title: "Listed By", required: true,
 *             options: [{ value: "Owner", label: "Owner", definition: "you own this property." }] }]
 * }
 */

import dbConnect from "@/lib/db";
import PostFormSchema from "@/models/PostFormSchema";
import { CATEGORIES } from "@/config/categories";
import { getDefaultSchema } from "@/posting/form-schema/defaults";
import { COUNTRIES } from "@/posting/form-schema/defaults/shared";
import { arrange } from "@/posting/form-schema/getPostFormSchema";
import type { PostFormSchemaData } from "@/posting/form-schema/types";

export async function GET() {
  // One query for every live form rather than one per form.
  const stored = new Map<string, PostFormSchemaData>();
  try {
    await dbConnect();
    const docs = await PostFormSchema.find({ active: true })
      .select("category subcategory country version sections -_id")
      .lean<PostFormSchemaData[]>();
    for (const d of docs) stored.set(`${d.category}|${d.subcategory}|${d.country}`, d);
  } catch (err) {
    console.error("[listed-by] DB lookup failed, using defaults:", err);
  }

  const forms = CATEGORIES.flatMap((c) =>
    c.subcategories.flatMap((s) =>
      COUNTRIES.flatMap((country) => {
        const schema = stored.get(`${c.label}|${s.label}|${country}`) ?? getDefaultSchema(c.label, s.label, country);
        if (!schema) return [];
        const field = arrange(schema, c.label, s.label)
          .sections.flatMap((sec) => sec.fields)
          .find((f) => f.key === "listedBy");
        if (!field) return [];
        const lines = (field.hint ?? "").split("\n");
        return [
          {
            category: c.label,
            subcategory: s.label,
            country,
            title: field.label,
            required: Boolean(field.required),
            options: (field.options ?? []).map((o) => ({
              value: o.value,
              label: o.label,
              definition: lines.find((l) => l.startsWith(`${o.label}:`))?.slice(o.label.length + 1).trim() ?? "",
            })),
          },
        ];
      }),
    ),
  );

  return Response.json(
    { forms },
    { headers: { "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600" } },
  );
}
