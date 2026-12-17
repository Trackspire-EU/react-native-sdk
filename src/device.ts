import { Dimensions, Platform } from "react-native";

declare const __SDK_VERSION__: string;

export const SDK_VERSION: string = typeof __SDK_VERSION__ === "string" ? __SDK_VERSION__ : "0.0.0";

/** Sent when the device locale cannot be read */
const FALLBACK_LANGUAGE = "en-US";

/**
 * A browser-shaped user agent: the API derives OS, OS version and device type from it like for a website.
 * `Platform.Version` is the API level on Android, the release (e.g. `14`) comes from the constants.
 */
export function getUserAgent(appVersion: string | null, appBuild: string | null): string {
  const app = appVersion ? ` ${appVersion}${appBuild ? ` (${appBuild})` : ""}` : "";
  const suffix = `TrackspireReactNative/${SDK_VERSION}${app}`;

  if (Platform.OS === "android") {
    const release = Platform.constants.Release;
    const model = Platform.constants.Model;
    return `Mozilla/5.0 (Linux; Android ${release}${model ? `; ${model}` : ""}) AppleWebKit/537.36 `
      + `(KHTML, like Gecko) Mobile ${suffix}`;
  }

  if (Platform.OS === "ios") {
    const version = String(Platform.Version).replace(/\./g, "_");
    const device = Platform.isPad ? "iPad; CPU OS" : "iPhone; CPU iPhone OS";
    return `Mozilla/5.0 (${device} ${version} like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) `
      + `Mobile/15E148 ${suffix}`;
  }

  return `${suffix} (${Platform.OS})`;
}

/** BCP 47 tag of the device locale, e.g. `de-DE` */
export function getLanguage(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || FALLBACK_LANGUAGE;
  } catch {
    return FALLBACK_LANGUAGE;
  }
}

/** Screen size in points (not pixels), like `screen.width` in a browser */
export function getScreenSize(): { width: number; height: number } {
  const screen = Dimensions.get("screen");
  return { width: Math.round(screen.width), height: Math.round(screen.height) };
}
