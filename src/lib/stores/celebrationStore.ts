import { create } from "zustand";

/**
 * Global one-off celebration (confetti) trigger. The confetti itself is
 * rendered by `<CelebrationConfetti />` in the root layout, which survives
 * client-side navigation — so a success handler can fire a burst and
 * redirect in the same tick, and the confetti keeps falling over the next page.
 */
interface CelebrationState {
  /** Bumped on every burst; 0 = never fired. Used as the confetti `key`. */
  burstId: number;
  fire: () => void;
}

export const useCelebrationStore = create<CelebrationState>((set) => ({
  burstId: 0,
  fire: () => set((s) => ({ burstId: s.burstId + 1 })),
}));
