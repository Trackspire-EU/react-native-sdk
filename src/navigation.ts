import { useEffect } from "react";
import type { TrackspireClient } from "./client";

/** The part of a React Navigation container ref the tracker needs (`createNavigationContainerRef()`) */
export interface NavigationRefLike {
  getCurrentRoute(): { name: string } | undefined;
}

/**
 * Screen tracking for React Navigation: pass the handlers to `NavigationContainer`.
 *
 * ```tsx
 * const navigationRef = createNavigationContainerRef();
 * const tracker = createNavigationTracker(trackspire, navigationRef);
 * <NavigationContainer ref={navigationRef} onReady={tracker.onReady} onStateChange={tracker.onStateChange}>
 * ```
 */
export function createNavigationTracker(client: TrackspireClient, navigationRef: NavigationRefLike) {
  const trackCurrentRoute = () => {
    const route = navigationRef.getCurrentRoute();
    if (route !== undefined) {
      client.screen(route.name);
    }
  };

  return { onReady: trackCurrentRoute, onStateChange: trackCurrentRoute };
}

/**
 * Counts a screen view whenever the path changes. Made for expo-router, whose `usePathname()` gives the path:
 * `useScreenTracking(trackspire, usePathname())` in the root layout.
 */
export function useScreenTracking(client: TrackspireClient, pathname: string | null | undefined): void {
  useEffect(() => {
    if (pathname) {
      client.screen(pathname);
    }
  }, [client, pathname]);
}
