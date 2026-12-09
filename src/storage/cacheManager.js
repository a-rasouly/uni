/**
 * Cache-Aside manager providing Redis-compatible Key-Value TTL caching,
 * prefix invalidation, and hit/miss metrics.
 */
class CacheManager {
  constructor(defaultTtlMs = 60000) {
    this.defaultTtlMs = defaultTtlMs;
    this.entries = new Map();
    this.stats = { hits: 0, misses: 0, invalidations: 0 };
  }

  get(key) {
    const record = this.entries.get(key);
    if (!record) {
      this.stats = { ...this.stats, misses: this.stats.misses + 1 };
      return null;
    }

    if (Date.now() >= record.expiresAt) {
      this.entries.delete(key);
      this.stats = { ...this.stats, misses: this.stats.misses + 1 };
      return null;
    }

    this.stats = { ...this.stats, hits: this.stats.hits + 1 };
    return structuredClone(record.value);
  }

  set(key, value, ttlMs = this.defaultTtlMs) {
    this.entries.set(key, {
      value: structuredClone(value),
      expiresAt: Date.now() + ttlMs
    });
  }

  del(key) {
    if (this.entries.delete(key)) {
      this.stats = { ...this.stats, invalidations: this.stats.invalidations + 1 };
    }
  }

  invalidatePrefix(prefix) {
    let removed = 0;
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
        removed += 1;
      }
    }
    if (removed > 0) {
      this.stats = { ...this.stats, invalidations: this.stats.invalidations + removed };
    }
    return removed;
  }

  getStats() {
    // Purge expired entries before reporting size
    const now = Date.now();
    for (const [k, v] of this.entries.entries()) {
      if (now >= v.expiresAt) {
        this.entries.delete(k);
      }
    }
    return {
      ...this.stats,
      activeKeys: this.entries.size
    };
  }

  clear() {
    this.entries.clear();
    this.stats = { hits: 0, misses: 0, invalidations: 0 };
  }
}

module.exports = new CacheManager(Number(process.env.CACHE_TTL_MS) || 60000);
