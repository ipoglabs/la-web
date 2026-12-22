"use client";

import ConfettiButton from "@/components/confettibutton";
import { CONFETTI_CELEBRATION_MS } from "@/config/confetti";
import { useCelebrationStore } from "@/lib/stores/celebrationStore";

/** Mounted once in the root layout. Full-screen, click-through confetti that
 *  falls top to bottom on whatever page is showing (see celebrationStore). */
export default function CelebrationConfetti() {
  const burstId = useCelebrationStore((s) => s.burstId);
  if (burstId === 0) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      <ConfettiButton
        key={burstId}
        autoFire
        showButton={false}
        durationMs={CONFETTI_CELEBRATION_MS}
      />
    </div>
  );
}
