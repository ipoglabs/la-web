"use client";

import { useState } from "react";
import LaSection from "@/components/la/la-section";
import { LaText, LaButton, LaInput, LaResponsiveEditor } from "@/components/la";

export default function ResponsiveEditorPage() {
  const [editOpen, setEditOpen] = useState(false);
  const [name, setName] = useState("Priya");
  const [draft, setDraft] = useState(name);
  const [infoOpen, setInfoOpen] = useState(false);

  return (
    <>
      <LaSection title="Responsive Editor">
        <LaText type="small" as="p" className="text-sm text-slate-700">
          One popup for edit-and-save flows. It is a centred Dialog from 768px
          up and a bottom Drawer below that — resize the window to see both.
          The body is yours; the title, Cancel and primary action are built in.
          Used by every editor on /profile, the Add Phone Number and Change
          Email popups, and the post Review page&apos;s contact details.
        </LaText>

        <div className="flex flex-wrap items-center gap-3">
          <LaButton
            intent="outline"
            onClick={() => {
              setDraft(name);
              setEditOpen(true);
            }}
          >
            Edit name
          </LaButton>
          <LaText type="small" as="span" className="text-sm text-slate-700">
            Current name: <strong>{name}</strong>
          </LaText>
        </div>

        <LaResponsiveEditor
          open={editOpen}
          onOpenChange={setEditOpen}
          title="Edit name"
          saveDisabled={!draft.trim() || draft === name}
          onSave={() => {
            setName(draft.trim());
            setEditOpen(false);
          }}
        >
          <div className="px-6 py-4">
            <LaInput
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Your name"
              aria-label="Name"
            />
          </div>
        </LaResponsiveEditor>
      </LaSection>

      <LaSection title="Without a save button">
        <LaText type="small" as="p" className="text-sm text-slate-700">
          Set <code>hideSaveButton</code> when the body drives progress itself
          (for example an OTP field that submits at 6 digits). Only Cancel
          remains.
        </LaText>

        <LaButton intent="outline" onClick={() => setInfoOpen(true)}>
          Open without save
        </LaButton>

        <LaResponsiveEditor
          open={infoOpen}
          onOpenChange={setInfoOpen}
          title="Verify code"
          hideSaveButton
          onSave={() => undefined}
        >
          <div className="px-6 py-4">
            <LaText type="small" as="p" className="text-sm text-slate-700">
              We sent a 6-digit code. The form submits on the last digit, so no
              Save button is needed.
            </LaText>
          </div>
        </LaResponsiveEditor>
      </LaSection>

      <LaSection title="Props">
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          <li>
            <code>open</code> / <code>onOpenChange</code> — controlled
            visibility.
          </li>
          <li>
            <code>title</code> — heading in the Dialog and Drawer header.
          </li>
          <li>
            <code>onSave</code>, <code>saveLabel</code> (default
            &quot;Save Changes&quot;), <code>saveDisabled</code> — the primary
            action.
          </li>
          <li>
            <code>hideSaveButton</code> — show Cancel only.
          </li>
        </ul>
      </LaSection>
    </>
  );
}
