import { Pool } from "./Pool";

/**
 * Interface for pool providers
 */
export interface IPoolProvider {
  /**
   * Get a pool by its object ID
   * @param poolId The pool object ID
   */
  getPoolById(poolId: string): Promise<Pool>;
}
