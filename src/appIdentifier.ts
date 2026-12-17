import { Platform } from "react-native";
import type { TrackspireConfig } from "./types";

// Metro and the CommonJS build provide it; declared here to keep Node types out of the package.
declare const require: (moduleName: string) => unknown;

/**
 * The identifier for the platform the app runs on. Falls back to `expo-application`, which knows the bundle
 * ID / package name of the running build; React Native itself has no API for it. Metro bundles the optional
 * `require` only when the package is installed.
 */
export function resolveAppIdentifier(config: TrackspireConfig["appIdentifier"]): string | null {
  if (typeof config === "string" && config.trim() !== "") {
    return config.trim();
  }

  if (typeof config === "object" && config !== null) {
    const forPlatform = Platform.OS === "ios" || Platform.OS === "android" ? config[Platform.OS] : undefined;
    if (forPlatform && forPlatform.trim() !== "") {
      return forPlatform.trim();
    }
  }

  return loadExpoApplicationId();
}

function loadExpoApplicationId(): string | null {
  try {
    const expoApplication = require("expo-application") as { applicationId?: string | null };
    return expoApplication.applicationId ?? null;
  } catch {
    return null;
  }
}
