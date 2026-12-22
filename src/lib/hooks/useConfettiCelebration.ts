"use client";

/**
 * useConfettiCelebration — fires a one-off confetti burst for success moments
 * (registration/login). The burst is rendered globally by
 * `<CelebrationConfetti />` in the root layout, so callers can fire it and
 * navigate immediately: the landing page shows straight away while the
 * confetti keeps falling over it. `celebrate()` returns right away.
 */
import { useCallback } from "react";
import { useCelebrationStore } from "@/lib/stores/celebrationStore";

export function useConfettiCelebration() {
  const fire = useCelebrationStore((s) => s.fire);
  const celebrate = useCallback(() => {
    fire();
    return Promise.resolve();
  }, [fire]);

  return { celebrate };
}
