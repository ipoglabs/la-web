"use client";
import React, { useState } from "react";
import { GoodToKnowEditor, GoodToKnowUserView } from "@/components/good-to-know/GoodToKnow";
import { GoodToKnowSingle, GoodToKnowSingleView, type GoodToKnowLine } from "@/components/good-to-know/goodtoknow-single";
import LaSection from "@/components/la/la-section";
import { LaText } from "@/components/la/la-text";

export default function GoodToKnowDemoPage() {
  const [points, setPoints] = useState([
    { label: "Parking", value: "Available" },
    { label: "Security", value: "24/7 CCTV" },
    { label: "", value: "" },
  ]);
  const [title, setTitle] = useState("Good To Know");
  const [lines, setLines] = useState<GoodToKnowLine[]>([]);
  const [linesTitle, setLinesTitle] = useState("Good To Know");

  return (
    <>
      <LaSection title="Good To Know – Editor">
        <LaText type="small" as="p" className="text-slate-500">
          Sellers can add any custom point that&apos;s important for buyers.
        </LaText>
        <GoodToKnowEditor
          maxPoints={8}
          initialPoints={points}
          onChange={setPoints}
          onTitleChange={setTitle}
        />
      </LaSection>

      <LaSection title="Good To Know – User View">
        <LaText type="small" as="p" className="text-slate-500">
          How buyers see the filled-in details.
        </LaText>
        <GoodToKnowUserView points={points} title={title} />
      </LaSection>

      <LaSection title="Good To Know Single – Editor">
        <LaText type="small" as="p" className="text-slate-500">
          One line per point, shown as a ✅ checklist. Rows start empty with category examples as placeholders.
        </LaText>
        <GoodToKnowSingle
          examples={["Nearest bus stop 2 mins walk", "Water supply 24 hrs", "No brokerage fee"]}
          onChange={setLines}
          onTitleChange={setLinesTitle}
        />
      </LaSection>

      <LaSection title="Good To Know Single – User View">
        <GoodToKnowSingleView lines={lines} title={linesTitle} />
      </LaSection>
    </>
  );
}
