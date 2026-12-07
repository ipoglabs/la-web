"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";

import PostFooter from "../components/PostFooter";

import { usePostFormStore } from "../store/postFormStore";
import { useWizardGuard } from "../wizard/guard";
import { useFromReview } from "../wizard/useFromReview";
import { useAuthStore } from "@/store/authStore";
import { useCountryConfig } from "@/lib/hooks/useCountryConfig";
import { usePostFormSchema } from "@/lib/hooks/usePostFormSchema";
import { validateAgainstSchema } from "@/posting/form-schema/validate";
import DynamicPostForm, { DynamicPostFormSkeleton } from "./DynamicPostForm";

// One DB-driven form for every category (post/details/DynamicPostForm.tsx);
// its fields come from the category/subcategory/country schema in the DB.

export default function DetailsPage() {
  useWizardGuard("details");

  const router = useRouter();
  const fromReview = useFromReview();

  const category = usePostFormStore((s) => s.category);
  const subcategory = usePostFormStore((s) => s.subcategory);

  const user = useAuthStore((s) => s.user);

  const { countryCode, countryConfig } = useCountryConfig();
  const {
    schema,
    loading: schemaLoading,
    error: schemaError,
  } = usePostFormSchema(
    category,
    subcategory,
    countryCode.toUpperCase()
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const clearFieldError = useCallback((key: string) => {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  // Auto-fill seller contact from the signed-in user (never another account's).
  useEffect(() => {
    if (user) usePostFormStore.getState().syncSellerInfo(user);
  }, [user]);

  const handleNext = useCallback(() => {
    if (!category || !subcategory) {
      toast.error("Category or subcategory missing.");
      return;
    }

    const store = usePostFormStore.getState();

    if (!schema) {
      toast.error("Form is still loading. Please try again.");
      return;
    }
    const schemaErrors = validateAgainstSchema(
      schema,
      store as unknown as Record<string, unknown>,
      { saved: store.editMode ? store.savedValues : undefined }
    );
    setFieldErrors(schemaErrors);
    const firstKey = Object.keys(schemaErrors)[0];
    if (firstKey) {
      toast.error("Please fix the highlighted fields.");
      document
        .querySelector<HTMLElement>(`[data-field="${firstKey}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      document.getElementById(firstKey)?.focus({ preventScroll: true });
      return;
    }
    router.push(fromReview ? "/post/preview" : "/post/upload-photo");
  }, [category, subcategory, router, schema, fromReview]);

  return (
    <>

      <main className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-8">
        <h1 className="w-full max-w-xl mb-4 text-center text-3xl font-normal text-gray-900">Advertisement Details</h1>

        {/* Chosen category — full-width section directly above the form's
            first card (Adv Title), with a link back to change it. */}
        {category && subcategory && (
          <section
            aria-label="Category"
            className="w-full max-w-xl flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-3 shadow-sm"
          >
            <p className="min-w-0 truncate text-base font-semibold text-slate-900">
              {category} › {subcategory}
            </p>
            <Link
              href="/post/select-category"
              className="shrink-0 text-sm font-semibold text-blue-600 hover:text-blue-700 hover:underline"
            >
              Change
            </Link>
          </section>
        )}

        <div className="w-full max-w-xl mt-4">
          {schemaLoading ? (
            <DynamicPostFormSkeleton />
          ) : schema ? (
            <DynamicPostForm
              schema={schema}
              currencySymbol={countryConfig.currencySymbol}
              errors={fieldErrors}
              onFieldChange={clearFieldError}
            />
          ) : (
            <p className="text-sm text-rose-600">
              {schemaError ?? "No form found for this subcategory."}
            </p>
          )}

          <PostFooter
            showBack
            showNext
            nextLabel={fromReview ? "Save & Review" : undefined}
            onNext={handleNext}
            onBack={() =>
              router.push(fromReview ? "/post/preview" : "/post/select-category")
            }
          />
        </div>
      </main>
    </>
  );
}
