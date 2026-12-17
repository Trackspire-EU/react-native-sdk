import { TrackspireClient } from "./client";

/** The shared instance most apps use: `trackspire.init({...})` once, then `trackspire.screen(...)` etc. */
const trackspire = new TrackspireClient();

export default trackspire;
export { TrackspireClient };
export { createNavigationTracker, useScreenTracking } from "./navigation";
export type { NavigationRefLike } from "./navigation";
export { SDK_VERSION } from "./device";
export type { EventProperties, PlatformAppIdentifiers, StorageAdapter, TrackspireConfig } from "./types";
