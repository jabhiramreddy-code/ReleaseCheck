export interface CacheMetrics {
  hits: number;
  misses: number;
  coalesced: number;
  invalidations: number;
  size: number;
  maxEntries: number;
  ttlMs: number;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Bounded LRU + TTL cache with single-flight request coalescing.
 *
 * When N concurrent requests miss the same cache key simultaneously,
 * only ONE loader promise executes against PostgreSQL while the other N-1
 * callers await the same in-flight promise (eliminating cache stampedes).
 *
 * Version guards prevent a slow pre-mutation read from repopulating
 * stale data after an invalidation occurs mid-flight.
 */
export class SingleFlightLRUCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly inFlight = new Map<string, Promise<T>>();
  private generation = 0;

  private hits = 0;
  private misses = 0;
  private coalesced = 0;
  private invalidations = 0;

  constructor(
    private readonly maxEntries = 256,
    private readonly ttlMs = 30_000
  ) {}

  public async getOrLoad(key: string, loader: () => Promise<T>): Promise<T> {
    if (this.ttlMs <= 0 || this.maxEntries <= 0) {
      this.misses++;
      return loader();
    }

    const now = Date.now();
    const cached = this.store.get(key);
    if (cached) {
      if (cached.expiresAt > now) {
        this.hits++;
        // Promote key to most-recently-used position
        this.store.delete(key);
        this.store.set(key, cached);
        return cached.value;
      }
      this.store.delete(key);
    }

    const pending = this.inFlight.get(key);
    if (pending) {
      this.coalesced++;
      return pending;
    }

    this.misses++;
    const startedAtGeneration = this.generation;
    const promise = loader()
      .then((value) => {
        if (this.generation === startedAtGeneration) {
          this.set(key, value);
        }
        return value;
      })
      .finally(() => {
        this.inFlight.delete(key);
      });

    this.inFlight.set(key, promise);
    return promise;
  }

  public set(key: string, value: T): void {
    if (this.maxEntries <= 0 || this.ttlMs <= 0) return;
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
    });
  }

  public invalidateAll(): void {
    this.generation++;
    this.store.clear();
    this.invalidations++;
  }

  public delete(key: string): void {
    this.generation++;
    this.store.delete(key);
    this.invalidations++;
  }

  public getMetrics(): CacheMetrics {
    return {
      hits: this.hits,
      misses: this.misses,
      coalesced: this.coalesced,
      invalidations: this.invalidations,
      size: this.store.size,
      maxEntries: this.maxEntries,
      ttlMs: this.ttlMs,
    };
  }
}
