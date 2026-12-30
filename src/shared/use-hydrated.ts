import { useSyncExternalStore } from "react";

const noSubscription = () => () => {};

// Use the server snapshot until React attaches handlers for this subtree.
export function useHydrated() {
  return useSyncExternalStore(noSubscription, () => true, () => false);
}
