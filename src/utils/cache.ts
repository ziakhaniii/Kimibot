import NodeCache from "node-cache";
import { CACHE_CONFIG } from "../constants";

// Create cache instance
export const cache = new NodeCache({
  stdTTL: CACHE_CONFIG.PRICE_TTL / 1000,
  checkperiod: 120,
  useClones: false,
});

// Cache helper functions
export function getCachedValue<T>(key: string): T | undefined {
  return cache.get<T>(key);
}

export function setCachedValue<T>(key: string, value: T, ttl?: number): boolean {
  return cache.set(key, value, ttl);
}

export function deleteCachedValue(key: string): number {
  return cache.del(key);
}

export function flushCache(): void {
  cache.flushAll();
}

export default cache;
