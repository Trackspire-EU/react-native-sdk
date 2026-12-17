import type { StorageAdapter } from "./types";

const KEY_PREFIX = "@trackspire:";

/** Stand-in while the app passes no storage: the values live as long as the process. */
export function createMemoryStorage(): StorageAdapter {
  const values = new Map<string, string>();
  return {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => {
      values.set(key, value);
    },
    removeItem: async (key) => {
      values.delete(key);
    },
  };
}

/** Prefixes the keys per site and never throws: losing a value must not break the app. */
export class SdkStorage {
  constructor(
    private readonly adapter: StorageAdapter,
    private readonly siteId: string,
    private readonly onError: (message: string, error: unknown) => void,
  ) {}

  async get(name: string): Promise<string | null> {
    try {
      return await this.adapter.getItem(this.key(name));
    } catch (error) {
      this.onError(`Could not read ${name}`, error);
      return null;
    }
  }

  async set(name: string, value: string): Promise<void> {
    try {
      await this.adapter.setItem(this.key(name), value);
    } catch (error) {
      this.onError(`Could not store ${name}`, error);
    }
  }

  async remove(name: string): Promise<void> {
    try {
      await this.adapter.removeItem(this.key(name));
    } catch (error) {
      this.onError(`Could not remove ${name}`, error);
    }
  }

  private key(name: string): string {
    return `${KEY_PREFIX}${this.siteId}:${name}`;
  }
}
