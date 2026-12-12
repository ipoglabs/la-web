"use client";

import type React from "react";
import Image from "next/image";
import Link from "next/link";
import ReviewFields from "./ReviewFields";
import ReviewLocationMap from "./ReviewLocationMap";
import { useRouter } from "next/navigation";

interface ReviewSectionProps {
  title?: string;
  dataProvider?: Array<{
    title: string;
    value: string | string[];
    type?: "text" | "bullets";
    noWrap?: boolean;
  }>;
  imageProvider?: Array<{ imageUrl: string }>;
  routeBackTo?: string;
  isLastItem?: boolean;
  allowedToWrap?: boolean;
  mapData?: { lat: number; lng: number } | null;

  hideChange?: boolean;
  showAutoFillHint?: boolean;

  // ✅ NEW: callback from parent
  onChange?: (route: string) => void;

  /** Extra content under the fields (e.g. the Contact section's phone picker). */
  children?: React.ReactNode;
  /** Content right under the title, before photos/fields/map (e.g. the address line). */
  lead?: React.ReactNode;
  /** A problem with this section, shown in red under the title (after a failed Submit). */
  error?: string;
  /** Marks the section as mandatory with a red * after the title. */
  required?: boolean;
}

function ReviewDetailsSection({
  title,
  dataProvider,
  imageProvider,
  routeBackTo,
  isLastItem = false,
  allowedToWrap = true,
  mapData,
  hideChange = false,
  showAutoFillHint = false,
  onChange,
  children,
  lead,
  error,
  required = false,
}: ReviewSectionProps) {
  const router = useRouter();

  const gridClass = allowedToWrap
    ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
    : "flex flex-col w-full";

  const handleChange = () => {
    if (!routeBackTo) return;

    // ✅ delegate to parent if provided
    if (onChange) {
      onChange(routeBackTo);
    } else {
      window.scrollTo(0, 0);
      router.push(routeBackTo);
    }
  };

  return (
    <section className="mb-8">
      {/* Header */}
      {title && (
        <div className="flex justify-between items-center mb-4">
          <div className="font-bold text-base text-gray-800">
            {title}
            {required && (
              <span className="ml-1 text-rose-600" aria-hidden="true">
                *
              </span>
            )}
            {required && <span className="sr-only"> (required)</span>}
          </div>

          {routeBackTo && !hideChange && (
            <button
              className="text-blue-600 text-sm hover:underline"
              onClick={handleChange}
            >
              Change
            </button>
          )}
        </div>
      )}

      {error && (
        <p role="alert" data-review-error className="mb-3 text-sm font-medium text-rose-700">
          {error}
        </p>
      )}

      {lead}

      {/* Images */}
      {imageProvider && imageProvider.length > 0 && (
        <div className="flex gap-2 mb-4 flex-wrap">
          {imageProvider.map((img, idx) => (
            <Image
              key={idx}
              src={img.imageUrl}
              alt={`Photo ${idx + 1}`}
              width={80}
              height={80}
              className="rounded border border-gray-300 object-cover"
            />
          ))}
        </div>
      )}

      {/* Fields */}
      {dataProvider && dataProvider.length > 0 && (
        <div className={gridClass}>
          {dataProvider.map((field, idx) => {
            const isBullets = field.type === "bullets";

            const value =
              isBullets && typeof field.value === "string"
                ? field.value.split(/,\s*/)
                : field.value;

            const fieldClass = field.noWrap
              ? "col-span-1 sm:col-span-2 lg:col-span-3 w-full"
              : "";

            return (
              <div key={idx} className={fieldClass}>
                <ReviewFields
                  {...field}
                  value={value}
                  type={field.type ?? "text"}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Map */}
      {mapData && (
        <div className="w-full h-64 mb-6 rounded overflow-hidden border border-gray-300">
          <ReviewLocationMap lat={mapData.lat} lng={mapData.lng} />
        </div>
      )}

      {children}

      {/* Autofill hint */}
      {hideChange && showAutoFillHint && (
        <p className="text-sm text-slate-500 mt-2">
          Auto-filled from your profile.{" "}
          <Link
            href="/account-settings"
            className="font-medium text-blue-700 underline underline-offset-2 hover:text-blue-800"
          >
            Change in Account Settings
          </Link>
        </p>
      )}

      {!isLastItem && <hr className="h-px my-8 bg-gray-300 border-0" />}
    </section>
  );
}

export default ReviewDetailsSection;