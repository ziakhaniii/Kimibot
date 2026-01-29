import { Transaction, TransactionResult } from "@mysten/sui/transactions";
import { Position } from "./Position";
import {
  IncreaseLiquidityOptions,
  DecreaseLiquidityOptions,
  CollectOptions,
  CollectRewardsOptions,
} from "../../types";

/**
 * Interface for position managers
 */
export interface PositionManager {
  /**
   * Open a new position
   * @param position The position to open
   * @param tx The transaction
   */
  openPosition(position: Position): (tx: Transaction) => TransactionResult;

  /**
   * Close a position
   * @param position The position to close
   * @param tx The transaction
   */
  closePosition(position: Position): (tx: Transaction) => void;

  /**
   * Increase liquidity in a position
   * @param position The position to add liquidity to
   * @param options Options for increasing liquidity
   * @param tx The transaction
   */
  increaseLiquidity(
    position: Position,
    options: IncreaseLiquidityOptions
  ): (tx: Transaction) => TransactionResult | void;

  /**
   * Decrease liquidity in a position
   * @param position The position to remove liquidity from
   * @param options Options for decreasing liquidity
   * @param tx The transaction
   */
  decreaseLiquidity(
    position: Position,
    options: DecreaseLiquidityOptions
  ): (tx: Transaction) => TransactionResult;

  /**
   * Collect fees from a position
   * @param position The position to collect fees from
   * @param options Options for collecting fees
   * @param tx The transaction
   */
  collect(
    position: Position,
    options: CollectOptions
  ): (tx: Transaction) => TransactionResult;

  /**
   * Collect rewards from a position
   * @param position The position to collect rewards from
   * @param options Options for collecting rewards
   * @param tx The transaction
   */
  collectReward(
    position: Position,
    options: CollectRewardsOptions
  ): (tx: Transaction) => TransactionResult;
}
