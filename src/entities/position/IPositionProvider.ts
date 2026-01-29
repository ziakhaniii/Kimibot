import { Position } from "./Position";

/**
 * Interface for position providers
 */
export interface IPositionProvider {
  /**
   * Get a position by its object ID
   * @param positionId The position object ID
   */
  getPositionById(positionId: string): Promise<Position>;

  /**
   * Get the largest position for an owner in a specific pool
   * @param owner The owner's address
   * @param poolId The pool ID
   */
  getLargestPosition(owner: string, poolId: string): Promise<Position>;
}
