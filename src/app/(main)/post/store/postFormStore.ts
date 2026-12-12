"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AuthUser } from "@/store/authStore";
import {
  decodeIdbRef,
  encodeIdbRef,
  idbGet,
  idbSet,
  makeImageKey,
  blobToFile,
  idbDel,
} from "../wizard/imagePersistence";
import { processImage } from "@/lib/media/processImage";

import type { AdContact } from "@/lib/adContacts";
export type SellerInfo = {
  name: string;
  email: string;
  phone: string;
  /** Show the number to buyers on this ad (off = hidden, Chat only). */
  showPhone?: boolean;
  /** Up to 2 more contacts (name + verified phone) — lib/adContacts.ts. */
  extraContacts?: AdContact[];
};
export type Location = { address: string; lat?: number; lng?: number };

export type PostFormState = {
  category: string;
  subcategory: string;
  name: string;
  description: string;
  sellerInfo: SellerInfo;
  /** Account `sellerInfo` was filled for — so another account's contact never carries over. */
  sellerInfoUserId?: string | null;

  images: (File | string)[];
  imageRefs: string[];

  location: Location;
  facilities: string[];

  editMode?: boolean;
  /** Edit mode: the post's values as loaded, so an unchanged past date
   *  (e.g. an event that has since happened) still passes validation. */
  savedValues?: Record<string, unknown>;
  postId?: string;
  lastActiveAt: number;

  setField: (key: string, value: any) => void;
  setBulk: (data: Partial<PostFormState>) => void;
  reset: () => Promise<void>;
  syncSellerInfo: (user: AuthUser) => void;

  addFiles: (files: FileList | File[]) => Promise<void>;
  removeImage: (index: number) => Promise<void>;
  setImagesFromRefs: () => Promise<void>;
};

const STALE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Generates a valid 24-char MongoDB ObjectId hex string on the client.
 * Format: 4-byte timestamp + 8 random bytes (matches ObjectId spec).
 * Safe to use as _id in MongoDB via new Types.ObjectId(hex).
 */
function generateObjectId(): string {
  const ts = Math.floor(Date.now() / 1000).toString(16).padStart(8, "0");
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(8)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return ts + rand;
}

const defaultState = {
  category: "",
  subcategory: "",
  name: "",
  description: "",
  sellerInfo: { name: "", email: "", phone: "" },
  sellerInfoUserId: null,

  images: [],
  imageRefs: [],

  location: { address: "" },
  facilities: [],

  editMode: false,
  savedValues: undefined,
  postId: generateObjectId(),
  lastActiveAt: 0,
};

export const usePostFormStore = create<PostFormState>()(
  persist(
    (set, get) => {
      const actions = {
        /* ---------------- SETTERS ---------------- */

        setField: (key: string, value: any) =>
          set((s) => ({ ...s, [key]: value })),

        setBulk: (data: Partial<PostFormState>) =>
          set((s) => ({ ...s, ...data })),

        /* ---------------- SELLER CONTACT AUTO-FILL ---------------- */

        // Fills blanks in sellerInfo from the signed-in user's profile. The
        // stored contact is only kept when it was filled for this same
        // account (or loaded from the post being edited) — contact details
        // persisted by a previous account on this browser, or saved before
        // sellerInfoUserId existed, are replaced, never published under
        // someone else's ad.
        syncSellerInfo: (user: AuthUser) => {
          const s = get();
          const mine =
            s.sellerInfoUserId === user.id || (!!s.editMode && !s.sellerInfoUserId);
          const existing = mine ? s.sellerInfo : undefined;
          const fullName =
            user.fullName ||
            [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
          set({
            sellerInfoUserId: user.id,
            sellerInfo: {
              name: existing?.name || fullName || "",
              email: existing?.email || user.email || "",
              phone:
                existing?.phone ||
                // Never a primary number that hasn't passed its SMS code.
                (user.isPrimaryNumberVerified === false ? "" : user.primaryNumber) ||
                user.secondaryNumber1 ||
                "",
              // Blank until the seller answers Yes / No on the Review page.
              showPhone: existing?.showPhone,
              extraContacts: existing?.extraContacts ?? [],
            },
          });
        },

        /* ---------------- RESET (KEEP SELLER INFO) ---------------- */

        reset: async () => {
          const refs = get().imageRefs || [];
          // Contact details carry over to the next post, but the Yes / No on
          // "show the phone number" does not — every new ad starts unanswered.
          const seller = { ...get().sellerInfo, showPhone: undefined };
          const sellerUserId = get().sellerInfoUserId ?? null;

          for (const ref of refs) {
            const parsed = decodeIdbRef(ref);
            if (parsed) await idbDel(parsed.key);
          }

          // Full replace (not merge) so stale category-specific fields
          // (propertyType, salePrice, amenities, etc.) don't survive the reset.
          set(
            {
              ...defaultState,
              postId: generateObjectId(), // fresh ID for the next post
              sellerInfo: seller,
              sellerInfoUserId: sellerUserId,
              ...actions,
            } as PostFormState,
            true
          );
        },

        /* ---------------- IMAGE HANDLING ---------------- */

        addFiles: async (files: FileList | File[]) => {
          const arr = Array.from(files || []);
          if (!arr.length) return;

          const refs: string[] = [];

          for (const f of arr) {
            if (!(f instanceof File)) continue;
            if (!f.size) continue;

            const processed = await processImage(f);

            const key = makeImageKey(processed);
            await idbSet(key, processed);

            refs.push(encodeIdbRef(key, processed.name));
          }

          set((s) => ({
            imageRefs: [...(s.imageRefs || []), ...refs],
            lastActiveAt: Date.now(),
          }));

          await get().setImagesFromRefs();
        },

        removeImage: async (index: number) => {
          const state = get();

          const refs = [...(state.imageRefs || [])];
          const runtimeImages = [...(state.images || [])];

          const target = runtimeImages[index];

          // CASE 1: already-uploaded URL (edit mode or previously uploaded)
          if (typeof target === "string" && !target.startsWith("idb:")) {
            set(() => ({
              images: runtimeImages.filter((_, i) => i !== index),
            }));
            return;
          }

          // CASE 2: local IDB blob
          const removed = refs[index];
          if (!removed) return;

          const parsed = decodeIdbRef(removed);
          if (parsed) await idbDel(parsed.key);

          refs.splice(index, 1);
          set(() => ({ imageRefs: refs }));
          await get().setImagesFromRefs();
        },

        setImagesFromRefs: async () => {
          const refs = get().imageRefs || [];
          const runtime: (File | string)[] = [];

          for (const r of refs) {
            const parsed = decodeIdbRef(r);

            if (!parsed) {
              runtime.push(r);
              continue;
            }

            const blob = await idbGet(parsed.key);
            if (blob) {
              runtime.push(blobToFile(blob, parsed.filename));
            }
          }

          set(() => ({ images: runtime }));
        },
      };

      return {
        ...defaultState,
        ...actions,
      };
    },
    {
      name: "post-form-store",

      partialize: (state) => {
        const { images, ...rest } = state;
        return rest;
      },

      onRehydrateStorage: () => async (state) => {
        if (!state) return;
        const hasImages = (state.imageRefs?.length ?? 0) > 0;
        const isStale = Date.now() - (state.lastActiveAt ?? 0) > STALE_MS;
        if (hasImages && isStale) {
          await state.reset();
        } else if (state.setImagesFromRefs) {
          await state.setImagesFromRefs();
        }
      },
    }
  )
);
