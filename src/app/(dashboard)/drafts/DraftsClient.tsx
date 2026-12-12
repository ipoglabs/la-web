"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import {
  LaButton,
  LaText,
  LaAlertDialog,
  LaAlertDialogTrigger,
  LaAlertDialogContent,
  LaAlertDialogHeader,
  LaAlertDialogFooter,
  LaAlertDialogTitle,
  LaAlertDialogDescription,
  LaAlertDialogAction,
  LaAlertDialogCancel,
} from "@/components/la";
import { useCountry } from "@/components/country/CountryProvider";
import { useAuthStore } from "@/store/authStore";
import { usePostFormStore } from "@/app/(main)/post/store/postFormStore";
import { deleteDraft, getDraft } from "@/app/actions/drafts";
import { DAY_MS, type DraftSummary } from "@/lib/drafts";

/** The small size of a stored photo (its URL has the size folder in it). */
const smallPhoto = (url: string) => url.replace(/\/(thumbnail|small|medium|large|extra-large)\//, "/small/");

/** Now, as a store timestamp (keeps the form from being treated as stale on reload). */
function stamp(): number {
  return Date.now();
}

function daysLeft(expiresAt: string): number {
  return Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / DAY_MS));
}

export default function DraftsClient({ initialDrafts }: { initialDrafts: DraftSummary[] }) {
  const router = useRouter();
  const market = useCountry();
  const [drafts, setDrafts] = useState(initialDrafts);
  const [openingId, setOpeningId] = useState<string | null>(null);

  async function resume(d: DraftSummary) {
    if (d.country && market && d.country.toLowerCase() !== market.toLowerCase()) {
      toast.error(`This draft was started in ${d.country.toUpperCase()}. Switch to that country to continue it.`);
      return;
    }
    setOpeningId(d.postId);
    try {
      const full = await getDraft(d.postId);
      if (!full) {
        toast.error("That draft has expired or was deleted.");
        setDrafts((list) => list.filter((x) => x.postId !== d.postId));
        return;
      }
      // Clean slate, then put the draft's values (and its uploaded photos) back.
      const store = usePostFormStore.getState();
      await store.reset();
      usePostFormStore.getState().setBulk({
        ...(full.data as object),
        postId: full.postId,
        images: full.images,
        imageRefs: full.images,
        editMode: false,
        savedValues: undefined,
        sellerInfoUserId: useAuthStore.getState().user?.id ?? null,
        lastActiveAt: stamp(),
      });
      router.push("/post/preview");
    } catch {
      toast.error("Couldn't open the draft. Please try again.");
      setOpeningId(null);
    }
  }

  async function remove(d: DraftSummary) {
    const res = await deleteDraft(d.postId);
    if (!res.ok) {
      toast.error("Couldn't delete the draft.");
      return;
    }
    setDrafts((list) => list.filter((x) => x.postId !== d.postId));
    toast.success("Draft deleted");
  }

  if (!drafts.length) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-slate-300 p-6">
        <FileText className="size-8 text-slate-500" aria-hidden />
        <LaText type="small" as="p" className="text-sm text-slate-700">
          No drafts yet. On the last step of posting an ad, choose &ldquo;Save as draft&rdquo; to finish it later.
        </LaText>
        <Link href="/post">
          <LaButton intent="outline">Post an ad</LaButton>
        </Link>
      </div>
    );
  }

  return (
    <ul className="flex flex-col divide-y divide-slate-200 border-y border-slate-200">
      {drafts.map((d) => {
        const left = daysLeft(d.expiresAt);
        return (
          <li key={d.postId} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
            <div className="relative size-20 shrink-0 overflow-hidden rounded-lg bg-slate-100">
              {d.image ? (
                <Image src={smallPhoto(d.image)} alt="" fill sizes="80px" className="object-cover" />
              ) : (
                <FileText className="absolute inset-0 m-auto size-8 text-slate-400" aria-hidden />
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold text-slate-900">{d.title || "Untitled ad"}</p>
              <p className="text-sm text-slate-700">
                {[d.category, d.subcategory].filter(Boolean).join(" › ") || "No category yet"}
              </p>
              <p className="text-sm text-slate-700">
                Saved {new Date(d.updatedAt).toLocaleDateString()} ·{" "}
                {left === 0 ? "expires today" : `expires in ${left} day${left === 1 ? "" : "s"}`}
              </p>
            </div>

            <div className="flex gap-2">
              <LaButton onClick={() => resume(d)} disabled={openingId === d.postId}>
                {openingId === d.postId ? "Opening…" : "Continue"}
              </LaButton>
              <LaAlertDialog>
                <LaAlertDialogTrigger asChild>
                  <LaButton intent="outline">Delete</LaButton>
                </LaAlertDialogTrigger>
                <LaAlertDialogContent>
                  <LaAlertDialogHeader>
                    <LaAlertDialogTitle>Delete this draft?</LaAlertDialogTitle>
                    <LaAlertDialogDescription>
                      The draft and its photos will be removed. This can&apos;t be undone.
                    </LaAlertDialogDescription>
                  </LaAlertDialogHeader>
                  <LaAlertDialogFooter>
                    <LaAlertDialogCancel>Keep</LaAlertDialogCancel>
                    <LaAlertDialogAction intent="danger" onClick={() => remove(d)}>
                      Delete
                    </LaAlertDialogAction>
                  </LaAlertDialogFooter>
                </LaAlertDialogContent>
              </LaAlertDialog>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
