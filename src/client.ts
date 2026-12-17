import { AppState, type AppStateStatus, type NativeEventSubscription } from "react-native";
import { resolveAppIdentifier, resolveAppVersion } from "./appInfo";
import { getLanguage, getScreenSize, getUserAgent } from "./device";
import { createVisitorId, isValidVisitorId } from "./ids";
import { EventQueue, type QueuedEvent } from "./queue";
import { createMemoryStorage, SdkStorage } from "./storage";
import type { EventProperties, EventType, TrackPayload, TrackspireConfig } from "./types";

/** Events kept while offline unless the config says otherwise */
const DEFAULT_MAX_QUEUE_SIZE = 500;

/** First wait before a failed send is retried; it doubles with every failure up to MAX_RETRY_DELAY_MS. */
const MIN_RETRY_DELAY_MS = 5_000;
const MAX_RETRY_DELAY_MS = 5 * 60_000;

/** A request that takes longer is given up and retried later. */
const REQUEST_TIMEOUT_MS = 10_000;

/** The API cuts error messages and stacks to these lengths anyway, sending more only costs data. */
const MAX_ERROR_MESSAGE_LENGTH = 500;
const MAX_ERROR_STACK_LENGTH = 2_000;

const HTTP_TOO_MANY_REQUESTS = 429;
const HTTP_SERVER_ERROR_MIN = 500;

type SendResult = "sent" | "rejected" | "failed";

interface ScreenOptions {
  /** Shown as the page title, defaults to the screen name */
  title?: string;
}

/**
 * Sends the events of a React Native app to Trackspire. Every call before `init` is ignored; calls right after
 * `init` wait until the stored state is loaded.
 */
export class TrackspireClient {
  private config: Required<Pick<TrackspireConfig, "trackAppLifecycle" | "maxQueueSize" | "debug">>
    & TrackspireConfig | null = null;
  private storage: SdkStorage | null = null;
  private queue: EventQueue | null = null;
  private ready: Promise<void> | null = null;

  private siteId = "";
  private hostname: string | null = null;
  private userAgent = "";
  private visitorId = "";
  private userId: string | null = null;
  private isTrackingEnabled = true;
  /** Version and build of the app, sent with `app_open` and errors; empty while unknown */
  private appProperties: EventProperties = {};

  private currentScreen = "/";
  private currentTitle = "";
  private lastScreenView: string | null = null;
  private appState: AppStateStatus = AppState.currentState;
  private appStateSubscription: NativeEventSubscription | null = null;

  private isFlushing = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retryDelayMs = MIN_RETRY_DELAY_MS;

  /** Starts the SDK. Calling it again replaces the previous configuration. */
  init(config: TrackspireConfig): Promise<void> {
    this.cleanup();

    const analyticsHost = config.analyticsHost?.trim().replace(/\/+$/, "") ?? "";
    if (analyticsHost === "" || String(config.siteId ?? "").trim() === "") {
      console.error("[Trackspire] init needs analyticsHost and siteId");
      return Promise.resolve();
    }

    this.config = {
      trackAppLifecycle: true,
      maxQueueSize: DEFAULT_MAX_QUEUE_SIZE,
      debug: false,
      ...config,
      analyticsHost,
    };
    this.siteId = String(config.siteId).trim();
    const { appVersion, appBuild } = resolveAppVersion(config);
    this.appProperties = {
      ...(appVersion !== null ? { appVersion } : {}),
      ...(appBuild !== null ? { appBuild } : {}),
    };
    this.userAgent = getUserAgent(appVersion, appBuild);
    this.hostname = resolveAppIdentifier(config.appIdentifier);
    if (this.hostname === null) {
      console.error(
        "[Trackspire] No app identifier: pass appIdentifier to init or install expo-application. "
          + "Events are not sent without it.",
      );
    }

    this.storage = new SdkStorage(
      config.storage ?? createMemoryStorage(),
      this.siteId,
      (message, error) => this.log(message, error),
    );
    this.queue = new EventQueue(this.storage, this.config.maxQueueSize);
    this.ready = this.restoreState();
    // Events left over from an earlier start go out without waiting for the next new one.
    void this.ready.then(() => this.sendQueued());

    if (this.config.trackAppLifecycle) {
      this.appStateSubscription = AppState.addEventListener("change", (next) => this.onAppStateChange(next));
      this.event("app_open", this.appProperties);
    }

    return this.ready;
  }

  /** Counts a screen view; the same screen twice in a row counts once. */
  screen(name: string, options: ScreenOptions = {}): void {
    const pathname = toPathname(name);
    if (pathname === this.lastScreenView) return;

    this.lastScreenView = pathname;
    this.currentScreen = pathname;
    this.currentTitle = options.title ?? name;
    void this.track("pageview");
  }

  event(name: string, properties: EventProperties = {}): void {
    if (typeof name !== "string" || name.trim() === "") {
      console.error("[Trackspire] Event name must be a non-empty string");
      return;
    }

    void this.track("custom_event", name.trim(), properties);
  }

  /** Reports a caught error. Uncaught ones are not collected automatically. */
  error(error: Error, properties: EventProperties = {}): void {
    void this.track("error", error.name || "Error", {
      ...this.appProperties,
      ...properties,
      message: (error.message || "Unknown error").substring(0, MAX_ERROR_MESSAGE_LENGTH),
      stack: (error.stack ?? "").substring(0, MAX_ERROR_STACK_LENGTH),
    });
  }

  /** Links this install to a user of the app; the ID is kept and sent with every event from now on. */
  identify(userId: string): void {
    if (typeof userId !== "string" || userId.trim() === "") {
      console.error("[Trackspire] User ID must be a non-empty string");
      return;
    }

    void this.runWhenReady(async () => {
      this.userId = userId.trim();
      await this.storage?.set("user-id", this.userId);
      if (this.isTrackingEnabled) {
        await this.sendIdentify(this.userId);
      }
    });
  }

  clearUserId(): void {
    void this.runWhenReady(async () => {
      this.userId = null;
      await this.storage?.remove("user-id");
    });
  }

  getUserId(): string | null {
    return this.userId;
  }

  getVisitorId(): string | null {
    return this.visitorId === "" ? null : this.visitorId;
  }

  /** Opt-out and opt-in; the choice is kept. Turning tracking off drops the events not sent yet. */
  setEnabled(isEnabled: boolean): void {
    void this.runWhenReady(async () => {
      this.isTrackingEnabled = isEnabled;
      if (isEnabled) {
        await this.storage?.remove("disabled");
        return;
      }

      await this.storage?.set("disabled", "1");
      await this.queue?.clear();
    });
  }

  isEnabled(): boolean {
    return this.isTrackingEnabled;
  }

  /** Sends the waiting events now instead of on the next event or retry. */
  async flush(): Promise<void> {
    if (this.ready === null) return;
    await this.ready;
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    await this.sendQueued();
  }

  /** Stops listening to app state changes and timers; queued events stay stored for the next `init`. */
  cleanup(): void {
    this.appStateSubscription?.remove();
    this.appStateSubscription = null;
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private async restoreState(): Promise<void> {
    if (this.storage === null || this.queue === null) return;

    const storedVisitorId = await this.storage.get("visitor-id");
    this.visitorId = isValidVisitorId(storedVisitorId) ? storedVisitorId : createVisitorId();
    if (storedVisitorId !== this.visitorId) {
      await this.storage.set("visitor-id", this.visitorId);
    }

    this.userId = await this.storage.get("user-id");
    this.isTrackingEnabled = (await this.storage.get("disabled")) !== "1";
    await this.queue.load();
    if (!this.isTrackingEnabled) {
      await this.queue.clear();
    }
    this.log(`Ready, visitor ${this.visitorId}, ${this.queue.size} queued events`);
  }

  private async runWhenReady(task: () => Promise<void>): Promise<void> {
    if (this.ready === null) {
      console.warn("[Trackspire] Call init before tracking");
      return;
    }

    await this.ready;
    await task();
  }

  private track(type: EventType, eventName?: string, properties?: EventProperties): Promise<void> {
    // The payload is built right away, so a later screen change cannot move the event to another screen.
    const screen = this.currentScreen;
    const title = this.currentTitle;
    const createdAt = Date.now();

    return this.runWhenReady(async () => {
      if (!this.isTrackingEnabled || this.hostname === null || this.queue === null) return;

      const size = getScreenSize();
      const payload: TrackPayload = {
        type,
        siteId: this.siteId,
        visitorId: this.visitorId,
        hostname: this.hostname,
        pathname: screen,
        querystring: "",
        pageTitle: title,
        referrer: "",
        screenWidth: size.width,
        screenHeight: size.height,
        language: getLanguage(),
        ...(eventName !== undefined ? { eventName } : {}),
        ...(properties !== undefined ? { properties: JSON.stringify(properties) } : {}),
        ...(this.userId !== null ? { userId: this.userId } : {}),
      };

      await this.queue.push({ payload, userAgent: this.userAgent, createdAt });
      await this.sendQueued();
    });
  }

  /** Sends the queue in order; the first failure stops it until the next retry. */
  private async sendQueued(): Promise<void> {
    if (this.isFlushing || this.queue === null || this.retryTimer !== null) return;
    this.isFlushing = true;

    try {
      for (let event = this.queue.peek(); event !== undefined; event = this.queue.peek()) {
        const result = await this.send(event);
        if (result === "failed") {
          this.scheduleRetry();
          return;
        }

        if (result === "rejected") {
          this.log(`Event ${event.payload.type} was rejected and is dropped`);
        }
        this.retryDelayMs = MIN_RETRY_DELAY_MS;
        await this.queue.shift();
      }
    } finally {
      this.isFlushing = false;
    }
  }

  private scheduleRetry(): void {
    this.log(`Sending failed, retrying in ${this.retryDelayMs / 1000} s`);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.sendQueued();
    }, this.retryDelayMs);
    this.retryDelayMs = Math.min(this.retryDelayMs * 2, MAX_RETRY_DELAY_MS);
  }

  private async send(event: QueuedEvent): Promise<SendResult> {
    try {
      const response = await this.post("/track", event.payload, event.userAgent);
      if (response.ok) return "sent";
      // Rate limits and server errors pass; any other answer would be the same on every retry.
      const isTemporary = response.status === HTTP_TOO_MANY_REQUESTS || response.status >= HTTP_SERVER_ERROR_MIN;
      return isTemporary ? "failed" : "rejected";
    } catch (error) {
      this.log("Network error", error);
      return "failed";
    }
  }

  private async sendIdentify(userId: string): Promise<void> {
    try {
      await this.post(
        "/identify",
        { siteId: this.siteId, visitorId: this.visitorId, userId, isNewIdentified: true },
        this.userAgent,
      );
    } catch (error) {
      this.log("Identify failed", error);
    }
  }

  /** Native HTTP clients send no browser headers by themselves; the API reads language and UA from them. */
  private async post(path: string, body: object, userAgent: string): Promise<Response> {
    if (this.config === null) throw new Error("Not initialised");

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      return await (this.config.fetch ?? fetch)(`${this.config.analyticsHost}${path}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "Accept-Language": getLanguage(),
          "User-Agent": userAgent,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  private onAppStateChange(next: AppStateStatus): void {
    const previous = this.appState;
    this.appState = next;

    if (next === "background") {
      this.event("app_background");
      return;
    }

    if (next === "active" && previous === "background") {
      this.event("app_open", this.appProperties);
    }
  }

  private log(message: string, error?: unknown): void {
    if (!this.config?.debug) return;
    if (error === undefined) {
      console.log(`[Trackspire] ${message}`);
      return;
    }
    console.log(`[Trackspire] ${message}`, error);
  }
}

/** Screen names become paths: `Settings` → `/Settings`, `/settings/[id]` stays as it is. */
function toPathname(name: string): string {
  const value = String(name ?? "").trim();
  if (value === "") return "/";

  return value.startsWith("/") ? value : `/${value}`;
}
