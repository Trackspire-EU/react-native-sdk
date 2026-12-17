/** Longest visitor ID the API accepts; it also allows only letters, digits, `_` and `-`. */
const MAX_VISITOR_ID_LENGTH = 100;

/**
 * A random, anonymous install ID. `crypto.randomUUID` exists on Hermes with a crypto polyfill and in recent
 * React Native versions; otherwise the ID is built from `Math.random`, which is good enough to tell installs
 * apart but not unpredictable.
 */
export function createVisitorId(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (typeof cryptoApi?.randomUUID === "function") {
    return `rn-${cryptoApi.randomUUID()}`;
  }

  const random = () => Math.random().toString(36).slice(2, 10);
  return `rn-${Date.now().toString(36)}-${random()}${random()}${random()}`;
}

export function isValidVisitorId(value: string | null): value is string {
  return value !== null && value.length <= MAX_VISITOR_ID_LENGTH && /^[a-zA-Z0-9_-]+$/.test(value);
}
