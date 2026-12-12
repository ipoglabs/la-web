"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";

import PageHeader from "../components/PageHeader";
import PostFooter from "../components/PostFooter";
import ReviewDetailsSection from "../components/ReviewSection";
import { updatePost } from "@/app/actions/updatePost";
import { usePostFormStore } from "../store/postFormStore";
import { useWizardGuard } from "../wizard/guard";
import { reviewEditRoute } from "../wizard/steps";

import { addPost } from "@/app/actions/addPost";
import { discardDraftRecord, getDraftAllowance, saveDraft } from "@/app/actions/drafts";
import { DRAFT_TTL_DAYS, draftSnapshot } from "@/lib/drafts";
import { decodeIdbRef, idbDel } from "../wizard/imagePersistence";
import { buildPostFormData } from "@/lib/buildPostFormData";
import { uploadFileToR2 } from "@/lib/media/uploadToR2";
import { deleteImageVariants } from "@/lib/media/imageVariants";

import { useAuthStore } from "@/store/authStore";
import { getSpecs } from "@/posting/config/getSpecs";
import type { FieldSpec } from "@/posting/config/types";
import { isDynamicFormCategory } from "@/posting/form-schema/rollout";
import { schemaToSpecs } from "@/posting/form-schema/schemaToSpecs";
import { goodToKnowPointText, normalizeGoodToKnow } from "@/posting/form-schema/goodToKnow";
import { singaporeShortLetError } from "@/posting/form-schema/singaporeShortLets";
import { usePostFormSchema } from "@/lib/hooks/usePostFormSchema";
import { useCountryConfig } from "@/lib/hooks/useCountryConfig";
import { ContactDetails, type ContactErrors } from "./ContactDetails";
import SubmitProgressModal, {
  SUBMIT_STEPS,
  type SubmitStepStatus,
} from "../components/SubmitProgressModal";

/* ---------------- HELPERS ---------------- */

/** A price in the market's symbol and digit grouping, as listing cards show it ("₹6,00,000", "S$90,000"). */
function fmtCurrency(v: unknown, market: Market) {
  if (!v) return "—";
  const n = Number(v);
  if (Number.isNaN(n)) return String(v);
  return `${market.currencySymbol}${Math.round(n).toLocaleString(market.locale)}`;
}

type Market = { currencySymbol: string; locale: string };

function fmtDate(v: unknown) {
  if (!v) return "—";
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleDateString();
}

function renderByType(spec: FieldSpec, value: any, market: Market): string {
  if (
    value === undefined ||
    value === null ||
    value === "" ||
    (Array.isArray(value) && value.length === 0)
  ) {
    return "—";
  }

  if (spec.type === "array") {
    return Array.isArray(value) ? value.join(", ") : "—";
  }

  if (spec.type === "currency") return fmtCurrency(value, market);
  if (spec.type === "date") return fmtDate(value);

  if (spec.type === "boolean") {
    if (value === true || value === "true") return "Yes";
    if (value === false || value === "false") return "No";
  }

  if (spec.type === "number") {
    const n = Number(value);
    if (Number.isNaN(n)) return "—";
    return spec.unit ? `${n} ${spec.unit}` : String(n);
  }

  return String(value);
}

/* ---------------- MAIN ---------------- */

export default function PreviewPage() {
  useWizardGuard("preview");

  const router = useRouter();

  const data = usePostFormStore();
  const user = useAuthStore((s) => s.user);

  const { countryCode, countryConfig } = useCountryConfig();
  const useDynamicForm = isDynamicFormCategory(data.category);
  const { schema, loading: schemaLoading } = usePostFormSchema(
    useDynamicForm ? data.category : null,
    data.subcategory,
    countryCode.toUpperCase()
  );

  const [loading, setLoading] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  /** After a failed Submit, problems show in red where they are (and clear as they are fixed). */
  const [showErrors, setShowErrors] = useState(false);
  /** Drafts this seller may keep in the market (set in the back office) and how many they hold. */
  const [allowance, setAllowance] = useState<{ limit: number; used: number } | null>(null);
  const [showDebug, setShowDebug] = useState(false);

  const [stepStatus, setStepStatus] = useState<Record<string, SubmitStepStatus>>(
    Object.fromEntries(SUBMIT_STEPS.map((s) => [s.key, "pending"]))
  );
  const setStep = (key: string, status: SubmitStepStatus) =>
    setStepStatus((s) => ({ ...s, [key]: status }));
  const resetSteps = () =>
    setStepStatus(Object.fromEntries(SUBMIT_STEPS.map((s) => [s.key, "pending"])));

  /* ---------------- FRESH USER SYNC ---------------- */

  // useAuthStore is only ever populated by the Google/Apple OAuth success
  // pages and can go stale after e.g. adding a phone number in Account
  // Settings — refetch the authoritative, DB-backed profile (same source
  // /account-settings itself uses) so the seller-info auto-fill below (and
  // the "Phone" required-field check) see the real saved numbers instead of
  // a null/stale client-persisted snapshot.
  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json?.user) return;
        useAuthStore.getState().setAuth(null, json.user);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  /* ---------------- SELLER AUTO-FILL ---------------- */

  // Only ever this account's contact — see syncSellerInfo.
  useEffect(() => {
    if (user) usePostFormStore.getState().syncSellerInfo(user);
  }, [user]);

  const sellerInfo = useMemo(
    () => ({
      name:
        data.sellerInfo?.name ||
        user?.fullName ||
        [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
        "",
      email: data.sellerInfo?.email || user?.email || "",
      phone:
        data.sellerInfo?.phone ||
        (user?.isPrimaryNumberVerified === false ? "" : user?.primaryNumber) ||
        user?.secondaryNumber1 ||
        "",
      // undefined = the seller hasn't answered Yes / No yet.
      showPhone: data.sellerInfo?.showPhone,
      extraContacts: data.sellerInfo?.extraContacts ?? [],
    }),
    [data.sellerInfo, user]
  );

  /* ---------------- VALIDATION ---------------- */

  const missing = useMemo(() => {
    const m: string[] = [];

    if (!data.name?.trim()) m.push("Title");
    if (!data.description?.trim()) m.push("Description");
    if (!data.category) m.push("Category");
    if (!data.subcategory) m.push("Subcategory");
    if (!data.location?.address?.trim()) m.push("Location");
    if (!sellerInfo.name?.trim()) m.push("Contact Name");
    // Email or phone may be missing (the Contact notice asks for it), but
    // not both — buyers and LokalAds need some way to reach the seller.
    if (!sellerInfo.phone?.trim() && !user?.isEmailVerified) m.push("Email or phone number");
    // With a phone on the account the seller must answer Yes or No.
    if (sellerInfo.phone?.trim() && sellerInfo.showPhone === undefined) {
      m.push("Show phone number to the public? (Yes or No)");
    }
    sellerInfo.extraContacts.forEach((c, i) => {
      if (!c.name.trim()) m.push(`Additional contact ${i + 1} name`);
      if (!c.phone.trim()) m.push(`Additional contact ${i + 1} phone (verify it with the code we text)`);
    });

    return m;
  }, [data, sellerInfo, user?.isEmailVerified]);

  /** Same checks as `missing`, but per place, so each can be shown where it belongs. */
  const fieldErrors = useMemo(() => {
    const contact: ContactErrors = {};
    if (!sellerInfo.name?.trim()) contact.name = "Your name is missing. Add it in Account Settings.";
    if (!sellerInfo.phone?.trim() && !user?.isEmailVerified) {
      contact.reach = "Add a phone number or verify your email so buyers can reach you.";
    }
    if (sellerInfo.phone?.trim() && sellerInfo.showPhone === undefined) {
      contact.showPhone = "Please choose Yes or No.";
    }
    const extras = sellerInfo.extraContacts.map((c) => ({
      name: c.name.trim() ? undefined : "Enter this contact's name.",
      phone: c.phone.trim() ? undefined : "Verify a phone number for this contact.",
    }));
    if (extras.some((x) => x.name || x.phone)) contact.extras = extras;
    return {
      category: !data.category || !data.subcategory ? "Choose a category." : "",
      basic: [!data.name?.trim() && "Title is required.", !data.description?.trim() && "Description is required."]
        .filter(Boolean)
        .join(" "),
      location: data.location?.address?.trim() ? "" : "Pick a location.",
      contact,
    };
  }, [data.category, data.subcategory, data.name, data.description, data.location?.address, sellerInfo, user?.isEmailVerified]);

  /* ---------------- IMAGES ---------------- */

  const [imgUrls, setImgUrls] = useState<string[]>([]);

  useEffect(() => {
    const urls = (data.images || []).map((img: File | string) =>
      img instanceof File ? URL.createObjectURL(img) : img
    );

    setImgUrls(urls);

    return () => {
      urls.forEach((url, index) => {
        if (data.images?.[index] instanceof File) {
          URL.revokeObjectURL(url);
        }
      });
    };
  }, [data.images]);

  /* ---------------- SPECS ---------------- */

  // DB-form categories show exactly the fields their schema defines, with
  // choice values shown by their option labels.
  // A DB-form category waits for its schema rather than falling back to the
  // legacy specs, which showed wrong values ("Beds: 0") and missed fields.
  const formLoading = useDynamicForm && !schema && schemaLoading;
  const { specs, optionLabels } = useMemo(() => {
    if (schema) return schemaToSpecs(schema, data as unknown as Record<string, unknown>);
    if (useDynamicForm || !data.category || !data.subcategory) return { specs: [], optionLabels: {} };
    return { specs: getSpecs(data.category, data.subcategory), optionLabels: {} };
  }, [schema, data, useDynamicForm]);

  const groupedFields = useMemo(() => {
    const groups: Record<string, any[]> = {
      basic: [],
      categorySpecific: [],
    };

    groups.basic.push({ title: "Title", value: data.name || "—" });
    groups.basic.push({
      title: "Description",
      value: data.description || "—",
      noWrap: true,
    });

    for (const spec of specs) {
      const raw = (data as any)[spec.key];
      // Not `!raw`: 0 is a real answer ("Ground" floor, "None" parking).
      if (raw == null || raw === "" || (Array.isArray(raw) && raw.length === 0)) continue;

      const labels = optionLabels[spec.key];
      const v = labels
        ? Array.isArray(raw)
          ? raw.map((x: string) => labels[x] ?? x)
          : labels[raw] ?? raw
        : raw;

      groups.categorySpecific.push({
        title: spec.label,
        value: renderByType(spec, v, countryConfig),
      });
    }

    // Seller's own Good To Know points: older label/value pairs as their own
    // rows, one-line points as ✅ lines under the section title they picked.
    const gtk = normalizeGoodToKnow((data as unknown as Record<string, unknown>).goodToKnow);
    gtk?.points.forEach((point, i) => {
      if (point.label && point.value) {
        groups.categorySpecific.push({ title: point.label, value: point.value });
      } else {
        groups.categorySpecific.push({ title: i === 0 ? gtk.title : "", value: `${point.cross ? "❌" : "✅"} ${goodToKnowPointText(point)}` });
      }
    });

    return groups;
  }, [data, specs, optionLabels, countryConfig]);

  /* ---------------- SAVE AS DRAFT ---------------- */

  const refreshAllowance = () => {
    const id = usePostFormStore.getState().postId ?? "";
    getDraftAllowance(countryCode, id)
      .then((a) => setAllowance({ limit: a.limit, used: a.used }))
      .catch(() => setAllowance(null));
  };

  useEffect(() => {
    if (user) refreshAllowance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, countryCode]);

  const handleSaveDraft = async () => {
    if (savingDraft || loading) return;
    setSavingDraft(true);
    const uploaded: string[] = [];
    try {
      const store = usePostFormStore.getState();
      const postId = store.postId;
      if (!postId) throw new Error("Nothing to save yet.");

      // Photos still on this device go to R2 now, so the draft opens anywhere.
      const images: string[] = [];
      const all = store.images || [];
      for (let i = 0; i < all.length; i++) {
        const img = all[i];
        if (img instanceof File) {
          const url = await uploadFileToR2(img, postId, i + 1);
          uploaded.push(url);
          images.push(url);
        } else if (typeof img === "string" && !img.startsWith("blob:")) {
          images.push(img);
        }
      }

      const res = await saveDraft({
        postId,
        data: draftSnapshot(store as unknown as Record<string, unknown>),
        images,
        country: countryCode.toUpperCase(),
      });
      if (!res.ok) {
        if (uploaded.length) deleteImageVariants(uploaded).catch(() => undefined);
        toast.error(res.error);
        return;
      }

      // The photos are online now: keep the URLs, drop the local copies.
      for (const ref of store.imageRefs ?? []) {
        const parsed = decodeIdbRef(ref);
        if (parsed) await idbDel(parsed.key).catch(() => undefined);
      }
      usePostFormStore.setState({ images, imageRefs: images });
      refreshAllowance();
      toast.success(`Draft saved — we'll keep it for ${DRAFT_TTL_DAYS} days.`, {
        action: { label: "View drafts", onClick: () => router.push("/drafts") },
      });
    } catch (err) {
      if (uploaded.length) deleteImageVariants(uploaded).catch(() => undefined);
      toast.error(err instanceof Error ? err.message : "Couldn't save the draft.");
    } finally {
      setSavingDraft(false);
    }
  };

  /* ---------------- SUBMIT ---------------- */

  const handleSubmit = async () => {
    setClientError(null);

    if (missing.length) {
      // Same as the post form: one short toast, the details in red where each one is.
      setShowErrors(true);
      toast.error("Please fix the highlighted fields.");
      setTimeout(() => {
        document.querySelector("[data-review-error]")?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 80);
      return;
    }

    const record = data as unknown as Record<string, unknown>;
    const shortLetError = singaporeShortLetError(data.category, data.subcategory, record, data.location?.address);
    if (shortLetError) {
      setClientError(shortLetError);
      toast.error(shortLetError);
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (useDynamicForm && !schema) {
      const message = schemaLoading
        ? "Form is still loading. Please try again."
        : "Could not load the form for this subcategory.";
      setClientError(message);
      toast.error(message);
      return;
    }

    resetSteps();
    setLoading(true);

    try {
      setStep("validate", "active");
      const store = usePostFormStore.getState();
      const postId = store.postId || "draft";
      setStep("validate", "done");

      // Upload every File to R2 under {userId}/post-images/{postId}/
      setStep("upload", "active");
      const resolvedImages: string[] = [];
      const uploadErrors: { index: number; reason: string }[] = [];
      const newlyUploadedUrls: string[] = []; // track for orphan cleanup on failure

      const allImages = store.images || [];
      for (let i = 0; i < allImages.length; i++) {
        const img = allImages[i];
        if (img instanceof File) {
          try {
            const url = await uploadFileToR2(img, postId, i + 1);
            resolvedImages.push(url);
            newlyUploadedUrls.push(url);
          } catch (uploadErr: any) {
            const reason = uploadErr?.message || "Unknown error";
            console.error(`Photo ${i + 1} upload error:`, reason);
            uploadErrors.push({ index: i + 1, reason });
          }
        } else if (typeof img === "string" && !img.startsWith("blob:")) {
          resolvedImages.push(img);
        }
      }

      if (uploadErrors.length > 0) {
        setStep("upload", "error");
        // Clean up any images that did upload before the failure
        if (newlyUploadedUrls.length > 0) {
          deleteImageVariants(newlyUploadedUrls).catch((e) =>
            console.error("R2 orphan cleanup after upload error:", e)
          );
        }
        const first = uploadErrors[0]!;
        setClientError(
          uploadErrors.length === 1
            ? `Photo ${first.index} failed to upload: ${first.reason}`
            : `${uploadErrors.length} photos failed to upload. First error: ${first.reason}`
        );
        setLoading(false);
        return;
      }
      setStep("upload", "done");

      setStep("build", "active");
      const fd = buildPostFormData(
        {
          ...store,
          sellerInfo,
          images: resolvedImages,
        },
        schema
      );
      setStep("build", "done");

      setStep("save", "active");
      let res;

      if (store.editMode && store.postId) {
        res = await updatePost(store.postId, fd);
      } else {
        // The market this form was filled in for, so a cookie that changed
        // since (another tab) can't move the post to a different country.
        fd.append("market", countryCode.toUpperCase());
        res = await addPost(fd);
      }

      if (!res || (res as any).ok === false) {
        setStep("save", "error");
        // addPost/updatePost failed — clean up any newly uploaded R2 images
        if (newlyUploadedUrls.length > 0) {
          deleteImageVariants(newlyUploadedUrls).catch((e) =>
            console.error("R2 orphan cleanup after submit failure:", e)
          );
        }
        setClientError((res as any)?.error || "Submit failed.");
        setLoading(false);
        return;
      }
      setStep("save", "done");

      setStep("finalize", "active");
      const savedId = (res as any).id as string | undefined;
      // Published — a draft of this ad (if it was saved or resumed) is done.
      if (!store.editMode) discardDraftRecord(postId).catch(() => undefined);
      await usePostFormStore.getState().reset();
      setStep("finalize", "done");

      // Keep the modal visible briefly so the user sees the final checkmark
      setTimeout(() => {
        router.push(savedId ? `/congratulation?postId=${savedId}` : "/congratulation");
      }, 400);
    } catch (error: any) {
      setClientError(error?.message || "Submit failed.");
      setLoading(false);
    }
  };

  const handleChangeNavigation = (path: string) => {
    // Keep postId + editMode so an existing ad is still updated (not duplicated)
    // after the user edits one section and comes back.
    window.scrollTo(0, 0);
    router.push(path);
  };

  /* ---------------- UI ---------------- */

  return (
    <>
      {loading && (
        <SubmitProgressModal status={stepStatus} errorMessage={clientError} />
      )}

      <main className="min-h-screen flex flex-col items-center bg-gray-50 p-8">
        <div className="w-full max-w-xl">
          <PageHeader
            title="Review Details"
            description="Review everything before submitting."
          />

          {/* Debug — development only; it dumps the seller's profile and draft */}
          {process.env.NODE_ENV !== "production" && (
            <div className="flex justify-end mb-2">
              <button
                onClick={() => setShowDebug((s) => !s)}
                className="text-sm bg-black text-white px-3 py-1 rounded"
              >
                Debug
              </button>
            </div>
          )}

          {showDebug && process.env.NODE_ENV !== "production" && (
            <pre className="bg-black text-green-400 text-xs p-4 rounded mb-4 overflow-auto">
              {JSON.stringify({ sellerInfo, data, user }, null, 2)}
            </pre>
          )}

          {clientError && (
            <div className="text-red-600 bg-red-50 p-3 rounded mb-4">
              <p>{clientError}</p>
              {clientError.toLowerCase().includes("verify your email") && (
                <Link
                  href="/account-settings"
                  className="mt-2 inline-block text-sm font-semibold text-red-700 underline underline-offset-2 hover:text-red-800"
                >
                  Verify now in Account Settings
                </Link>
              )}
            </div>
          )}

          {/* CATEGORY */}
         <ReviewDetailsSection
  title="Category"
  error={showErrors ? fieldErrors.category : undefined}
  routeBackTo={reviewEditRoute("select-category")}
  onChange={handleChangeNavigation}
  dataProvider={[
    {
      title: "",
      value: `${data.category} ➝ ${data.subcategory}`,
    },
  ]}
/>

          {/* BASIC */}
         <ReviewDetailsSection
  title="Basic Details"
  error={showErrors ? fieldErrors.basic : undefined}
  routeBackTo={reviewEditRoute("details")}
  onChange={handleChangeNavigation}
  dataProvider={groupedFields.basic}
/>

          {/* ADDITIONAL */}
          {formLoading && (
            <p className="text-sm text-slate-500 mb-8" role="status">
              Loading your ad details…
            </p>
          )}
          {groupedFields.categorySpecific.length > 0 && (
           <ReviewDetailsSection
  title="Additional Details"
  routeBackTo={reviewEditRoute("details")}
  onChange={handleChangeNavigation}
  dataProvider={groupedFields.categorySpecific}
/>
          )}

          {/* LOCATION */}
          <ReviewDetailsSection
  title="Selected Map Location"
  error={showErrors ? fieldErrors.location : undefined}
  routeBackTo={reviewEditRoute("pick-location")}
  onChange={handleChangeNavigation}
  mapData={
    data.location?.lat && data.location?.lng
      ? { lat: data.location.lat, lng: data.location.lng }
      : null
  }
  lead={
    <div className="mb-4 space-y-1">
      <p className="text-sm text-slate-700">
        <span className="font-semibold text-slate-800">Address:</span>{" "}
        {data.location?.address || "—"}
      </p>
      {typeof data.location?.lat === "number" && typeof data.location?.lng === "number" && (
        <p className="text-sm text-slate-700">
          <span className="font-semibold text-slate-800">Lat:</span> {data.location.lat.toFixed(6)}
          {" | "}
          <span className="font-semibold text-slate-800">Lng:</span> {data.location.lng.toFixed(6)}
        </p>
      )}
    </div>
  }
/>

          {/* PHOTOS — optional; with none, Change still leads back to add some */}
          {imgUrls.length > 0 ? (
            <ReviewDetailsSection
  title="Photos"
  routeBackTo={reviewEditRoute("upload-photo")}
  onChange={handleChangeNavigation}
  imageProvider={imgUrls.map((u) => ({ imageUrl: u }))}
/>
          ) : (
            <ReviewDetailsSection
              title="Photos"
              routeBackTo={reviewEditRoute("upload-photo")}
              onChange={handleChangeNavigation}
            >
              <p className="text-sm text-slate-700">No photos added</p>
            </ReviewDetailsSection>
          )}

          {/* CONTACT DETAILS — the seller (name/email from the profile, phone
              from the account's numbers) plus up to 2 more contacts; a
              missing email / phone can be added here in a popup */}
          <ReviewDetailsSection title="Contact Details" required hideChange showAutoFillHint isLastItem>
            <ContactDetails
              errors={showErrors ? fieldErrors.contact : undefined}
              main={{
                name: sellerInfo.name,
                email: sellerInfo.email,
                phone: sellerInfo.phone,
                showPhone: data.sellerInfo?.showPhone,
              }}
              account={{
                email: user?.email,
                isEmailVerified: user?.isEmailVerified,
                primaryNumber: user?.primaryNumber,
                // Older saved sessions lack the flag; /api/auth/me above refills it.
                isPrimaryNumberVerified: user?.isPrimaryNumberVerified ?? !!user?.primaryNumber,
                secondaryNumber1: user?.secondaryNumber1,
                secondaryNumber2: user?.secondaryNumber2,
              }}
              onEmailAdded={(email) =>
                usePostFormStore.setState((s) => ({ sellerInfo: { ...s.sellerInfo, email } }))
              }
              onMainPhoneChange={(phone) =>
                usePostFormStore.setState((s) => ({ sellerInfo: { ...s.sellerInfo, phone } }))
              }
              onMainShowChange={(showPhone) =>
                usePostFormStore.setState((s) => ({ sellerInfo: { ...s.sellerInfo, showPhone } }))
              }
              extras={data.sellerInfo?.extraContacts ?? []}
              onExtrasChange={(extraContacts) =>
                usePostFormStore.setState((s) => ({ sellerInfo: { ...s.sellerInfo, extraContacts } }))
              }
            />
          </ReviewDetailsSection>

          <PostFooter
            showBack
            showSubmit
            submitting={loading}
            isSubmitDisabled={formLoading}
            onBack={() => router.push("/post/pick-location")}
            onSubmit={handleSubmit}
            // Drafts are for new ads, and off in a country whose limit is 0.
            showSaveDraft={!data.editMode && allowance !== null && allowance.limit > 0}
            onSaveDraft={handleSaveDraft}
            savingDraft={savingDraft}
          />
        </div>
      </main>
    </>
  );
}