/** Key-value store the SDK persists its state in. `@react-native-async-storage/async-storage` fits as is. */
export interface StorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/** iOS bundle ID and Android package name, as entered for the app in Trackspire */
export interface PlatformAppIdentifiers {
  ios?: string;
  android?: string;
}

export interface TrackspireConfig {
  /** Address of the Trackspire API, e.g. `https://api.trackspire.eu` */
  analyticsHost: string;
  siteId: string | number;
  /**
   * Bundle ID / package name the events are sent with; it has to be one of the app identifiers of the site.
   * Either one value for both platforms or one per platform. Left out, the SDK reads it from
   * `expo-application` when that package is installed.
   */
  appIdentifier?: string | PlatformAppIdentifiers;
  /**
   * Keeps the visitor ID, the user ID, the opt-out and unsent events across app starts. Without it they only
   * live as long as the process, and every app start counts as a new visitor.
   */
  storage?: StorageAdapter;
  /**
   * Version of the app (e.g. `1.4.0`), appended to the user agent and sent with `app_open` and `error`. Left out,
   * the SDK reads it from `expo-application` when that package is installed.
   */
  appVersion?: string;
  /** Build number of the app (e.g. `42`), sent like `appVersion` and read from `expo-application` the same way */
  appBuild?: string;
  /** Sends `app_open` and `app_background` events on app state changes. Default: true */
  trackAppLifecycle?: boolean;
  /** Most events kept while offline; the oldest ones are dropped beyond it. Default: 500 */
  maxQueueSize?: number;
  /** Logs what the SDK does to the console. Default: false */
  debug?: boolean;
  /** Replaces the global `fetch`, e.g. in tests */
  fetch?: typeof fetch;
}

export type EventProperties = Record<string, string | number | boolean | null>;

export type EventType = "pageview" | "custom_event" | "error";

/** Body of `POST /track`, the same fields the tracking script sends */
export interface TrackPayload {
  type: EventType;
  siteId: string;
  visitorId: string;
  hostname: string;
  pathname: string;
  querystring: string;
  pageTitle: string;
  referrer: string;
  screenWidth: number;
  screenHeight: number;
  language: string;
  eventName?: string;
  /** JSON encoded, the API expects a string */
  properties?: string;
  userId?: string;
}
