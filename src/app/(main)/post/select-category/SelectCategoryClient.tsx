"use client";

import React, { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import PageHeader from "../components/PageHeader";
import PostFooter from "../components/PostFooter";
import { usePostFormStore } from "../store/postFormStore";
import { reviewEditRoute } from "../wizard/steps";

import type { CategoryItem } from "@/config/categories";
import { CATEGORY_ICON_MAP, CATEGORY_BG } from "@/components/create-alert/categoryVisuals";

import { LaButton } from "@/components/la/la-button";
import {
  LaAlertDialog,
  LaAlertDialogAction,
  LaAlertDialogCancel,
  LaAlertDialogContent,
  LaAlertDialogDescription,
  LaAlertDialogFooter,
  LaAlertDialogHeader,
  LaAlertDialogMedia,
  LaAlertDialogTitle,
} from "@/components/la/la-alert-dialog";
import { ToggleButtonGroup, ToggleGroupButton } from "@/components/toggle-group/CompoundToggleGroup";
import { ChevronDown, ChevronLeft, ChevronRight, LayoutGrid, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

// Shown before "Show N more": 3 × 3 on mobile, 4 columns × 4 rows on tablet/desktop.
const INITIAL_CATS_MOBILE = 9;
const INITIAL_CATS_DESKTOP = 16;

/** `categories`: only those open for new ads in the seller's country (see page.tsx). */
export default function SelectCategoryClient({ categories }: { categories: CategoryItem[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // "new=1" is only set by the "+ POST" nav link (src/app/(main)/post/page.tsx) -
  // never by the wizard's own "Back" navigation - so a stale category/subcategory
  // left over from a previous draft doesn't make a brand-new post jump straight
  // to the sub-category screen instead of the category grid.
  const isFreshEntry = searchParams.get("new") === "1";
  const fromReview = searchParams.get("from") === "review";

  const setField = usePostFormStore((s) => s.setField);
  const reset = usePostFormStore((s) => s.reset);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(() => {
    if (isFreshEntry) return null;
    const { category } = usePostFormStore.getState();
    if (!category) return null;
    return categories.find((c) => c.label === category)?.id ?? null;
  });
  const [selectedSubCategory, setSelectedSubCategory] = useState<string | null>(() => {
    if (isFreshEntry) return null;
    const { category, subcategory } = usePostFormStore.getState();
    // A draft's subcategory may since have been switched off for new ads.
    const open = categories.find((c) => c.label === category)?.subcategories.some((s) => s.label === subcategory);
    return open ? subcategory : null;
  });

  // Clear the leftover draft in the store to match - keeps sellerInfo.
  useEffect(() => {
    if (isFreshEntry) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentCategory = categories.find((c) => c.id === selectedCategoryId) ?? null;

  // First 9 (mobile) / 16 (md+) categories, the rest behind "Show N more" -
  // as in Create Alert. Cards past the limit are hidden with CSS so the
  // count follows the breakpoint without measuring the screen.
  const [showAllCats, setShowAllCats] = useState(false);
  const hiddenMobile = Math.max(0, categories.length - INITIAL_CATS_MOBILE);
  const hiddenDesktop = Math.max(0, categories.length - INITIAL_CATS_DESKTOP);
  const canContinue = Boolean(currentCategory && selectedSubCategory);

  /* ---------------- CATEGORY CHANGE (KEY FIX) ---------------- */

  // A category the seller picked while details were already filled in,
  // waiting for them to confirm that those details will be cleared.
  const [pendingCategory, setPendingCategory] = useState<CategoryItem | null>(null);

  const handleCategorySelect = async (cat: CategoryItem) => {
    // 🧠 Skip if same category
    if (selectedCategoryId === cat.id) return;

    // 🔥 Only ask confirm if data already exists
    const store = usePostFormStore.getState();

    // Back to the grid and picking the draft's own category again isn't a
    // change - keep everything (and its subcategory) instead of asking to clear.
    if (!isFreshEntry && store.category === cat.label) {
      setSelectedCategoryId(cat.id);
      const subStillOpen = cat.subcategories.some((s) => s.label === store.subcategory);
      setSelectedSubCategory(subStillOpen ? store.subcategory : null);
      return;
    }
    const hasData =
      store.name ||
      store.description ||
      store.imageRefs.length > 0 ||
      store.location?.address;

    // Ask first (in our own dialog, not the browser's) - see applyCategory
    if (hasData) {
      setPendingCategory(cat);
      return;
    }

    await applyCategory(cat);
  };

  const applyCategory = async (cat: CategoryItem) => {
    // 🔥 RESET STORE (keeps sellerInfo)
    await reset();

    setSelectedCategoryId(cat.id);
    setSelectedSubCategory(null);
  };

  const handleResetCategory = () => {
    setSelectedCategoryId(null);
    setSelectedSubCategory(null);
  };

  /* ---------------- NEXT ---------------- */

  const handleNext = () => {
    if (!canContinue) return;

    const prev = usePostFormStore.getState();
    const unchanged =
      prev.category === currentCategory!.label &&
      prev.subcategory === selectedSubCategory;

    setField("category", currentCategory!.label);
    setField("subcategory", selectedSubCategory!);

    // From review: same subcategory → straight back; a new subcategory has
    // different fields, so fill those in and then return to review. (A new
    // category wipes the draft via reset(), so prev.name is empty → full flow.)
    if (fromReview && prev.name) {
      router.push(unchanged ? "/post/preview" : reviewEditRoute("details"));
      return;
    }

    router.push("/post/details");
  };

  return (
    <main className="min-h-[calc(100vh-70px)] flex flex-col bg-gray-50">
      <div className="flex flex-col items-center px-4 pt-8 pb-16">
        <PageHeader
          title="Select a Category"
          description="Pick the category that matches your advertisement."
        />

        <div className="w-full max-w-xl mt-4">
          {/* ── Phase A: no selection yet - icon card grid ── */}
          {/* Same grid as the Create Alert journey: icons + colours from
              create-alert/categoryVisuals, first 9 then "Show N more". */}
          {!currentCategory && (
            <div className="mx-auto w-full max-w-md md:max-w-xl flex flex-col items-center gap-3">
              <div className="grid grid-cols-3 md:grid-cols-4 gap-2 w-full">
                {categories.map((cat, i) => {
                  const CatIcon = CATEGORY_ICON_MAP[cat.id] ?? LayoutGrid;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleCategorySelect(cat)}
                      className={cn(
                        "relative bg-white rounded-2xl border border-slate-300 px-2 pt-3 pb-2.5 flex flex-col items-center gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1 active:scale-[0.97] transition-transform",
                        // Last, so they win over `flex` above.
                        !showAllCats && i >= INITIAL_CATS_DESKTOP && "hidden",
                        !showAllCats && i >= INITIAL_CATS_MOBILE && i < INITIAL_CATS_DESKTOP && "max-md:hidden",
                      )}
                    >
                      <ChevronRight className="absolute top-2 right-2 w-3 h-3 text-slate-400" />

                      <div className={cn("w-10 h-10 rounded-full flex items-center justify-center shrink-0", CATEGORY_BG[cat.id] ?? "bg-slate-400")}>
                        <CatIcon className="w-5 h-5 text-white" />
                      </div>

                      <p className="w-full text-center text-sm font-bold text-slate-900 leading-tight truncate px-1">{cat.label}</p>
                    </button>
                  );
                })}
              </div>

              {hiddenMobile > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllCats((v) => !v)}
                  className={cn(
                    "inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-slate-300 bg-white text-sm font-semibold text-slate-600 hover:bg-slate-50 hover:border-slate-400 transition-colors",
                    // Nothing extra to show on md+ → only the mobile pill.
                    hiddenDesktop === 0 && "md:hidden",
                  )}
                >
                  <ChevronDown className={cn("size-4 transition-transform duration-200", showAllCats && "rotate-180")} />
                  {showAllCats ? (
                    "Show less"
                  ) : (
                    <>
                      <span className="md:hidden">Show {hiddenMobile} more categories</span>
                      <span className="max-md:hidden">
                        Show {hiddenDesktop} more {hiddenDesktop === 1 ? "category" : "categories"}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {/* ── Phase B: category chosen - chip + sub-category ── */}
          {currentCategory && (
            <div className="flex flex-col gap-6">
              {/* Selected category chip - tap to go back */}
              <div className="flex justify-center">
                <LaButton
                  intent="ghost"
                  size="big"
                  onClick={handleResetCategory}
                  className="gap-1.5 bg-sky-600 text-white border border-sky-700 hover:bg-sky-700"
                >
                  <ChevronLeft className="h-4 w-4" />
                  {currentCategory.label}
                </LaButton>
              </div>

              <div className="flex flex-col gap-3">
                <p className="text-base font-semibold text-slate-700 text-center">
                  Which type of {currentCategory.label}?
                </p>
                <ToggleButtonGroup
                  singleSelect
                  requireSelection
                  value={selectedSubCategory ? [selectedSubCategory] : []}
                  onChange={(vals) => setSelectedSubCategory(vals[0] ?? null)}
                  className="gap-0"
                >
                  <div className="w-full flex flex-wrap justify-center gap-2.5">
                    {currentCategory.subcategories.map((s) => (
                      <ToggleGroupButton key={s.id} value={s.label} size="default">
                        {s.displayLabel ?? s.label}
                      </ToggleGroupButton>
                    ))}
                  </div>
                </ToggleButtonGroup>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="w-full max-w-xl mx-auto px-4">
        <PostFooter
          step="select-category"
          showBack={false}
          showCancel={true}
          showNext={true}
          showSubmit={false}
          isNextDisabled={!canContinue}
          onNext={handleNext}
          onCancel={() =>
            fromReview ? router.push("/post/preview") : window.history.back()
          }
        />
      </div>

      {/* Changing category clears the details already entered - confirm first */}
      <LaAlertDialog
        open={pendingCategory !== null}
        onOpenChange={(open) => {
          if (!open) setPendingCategory(null);
        }}
      >
        <LaAlertDialogContent>
          <LaAlertDialogHeader className="items-center text-center">
            <LaAlertDialogMedia className="bg-amber-100 text-amber-600">
              <TriangleAlert className="size-5" aria-hidden />
            </LaAlertDialogMedia>
            <LaAlertDialogTitle>Change category?</LaAlertDialogTitle>
            <LaAlertDialogDescription>
              Changing to {pendingCategory?.label ?? "another category"} will clear all the
              details you have entered for this ad.
            </LaAlertDialogDescription>
          </LaAlertDialogHeader>
          <LaAlertDialogFooter className="grid grid-cols-2 gap-2 sm:grid">
            <LaAlertDialogCancel
              onClick={() => {
                // Came here from Review → keeping the category means going back there
                if (fromReview) router.push("/post/preview");
              }}
            >
              Keep current
            </LaAlertDialogCancel>
            <LaAlertDialogAction
              onClick={() => {
                const cat = pendingCategory;
                setPendingCategory(null);
                if (cat) void applyCategory(cat);
              }}
            >
              Change category
            </LaAlertDialogAction>
          </LaAlertDialogFooter>
        </LaAlertDialogContent>
      </LaAlertDialog>
    </main>
  );
}
