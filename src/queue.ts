import type { SdkStorage } from "./storage";
import type { TrackPayload } from "./types";

const STORAGE_NAME = "queue";

/** Events older than this are dropped unsent: the API stores the time of arrival, not of the event. */
const MAX_EVENT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface QueuedEvent {
  payload: TrackPayload;
  userAgent: string;
  createdAt: number;
}

/**
 * Events waiting to be sent, kept in the storage so they survive an app restart without network. Each change is
 * written through; the queue is small, so writing it whole is cheap enough.
 */
export class EventQueue {
  private events: QueuedEvent[] = [];

  constructor(
    private readonly storage: SdkStorage,
    private readonly maxSize: number,
  ) {}

  async load(): Promise<void> {
    const raw = await this.storage.get(STORAGE_NAME);
    if (raw === null) return;

    try {
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      const minCreatedAt = Date.now() - MAX_EVENT_AGE_MS;
      // Events tracked before the stored ones were read stay behind them, in the order they happened.
      this.events = [...(parsed as QueuedEvent[]).filter((event) => event.createdAt >= minCreatedAt), ...this.events]
        .slice(-this.maxSize);
    } catch {
      await this.storage.remove(STORAGE_NAME);
    }
  }

  async push(event: QueuedEvent): Promise<void> {
    this.events = [...this.events, event].slice(-this.maxSize);
    await this.persist();
  }

  peek(): QueuedEvent | undefined {
    return this.events[0];
  }

  async shift(): Promise<void> {
    this.events = this.events.slice(1);
    await this.persist();
  }

  async clear(): Promise<void> {
    this.events = [];
    await this.storage.remove(STORAGE_NAME);
  }

  get size(): number {
    return this.events.length;
  }

  private async persist(): Promise<void> {
    await this.storage.set(STORAGE_NAME, JSON.stringify(this.events));
  }
}
