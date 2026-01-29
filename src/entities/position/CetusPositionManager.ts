import {
  coinWithBalance,
  Transaction,
  TransactionArgument,
  TransactionResult,
} from "@mysten/sui/transactions";
import {
  normalizeStructTag,
  SUI_CLOCK_OBJECT_ID,
  SUI_TYPE_ARG,
} from "@mysten/sui/utils";
import { Percent } from "../../types";
import {
  IncreaseLiquidityOptions,
  DecreaseLiquidityOptions,
  CollectRewardsOptions,
  CollectOptions,
} from "../../types";
import { PositionManager } from "./PositionManager";
import { CETUS_CONFIG } from "../../constants";
import { Position } from "./Position";
import { getLogger } from "../../utils/Logger";

const logger = getLogger(module);

export class CetusPositionManager implements PositionManager {
  /**
   * Open a new position
   */
  openPosition = (position: Position) => (tx: Transaction) => {
    const { packageId, globalConfigId } = CETUS_CONFIG;

    // Convert signed ticks to unsigned 32-bit representation
    const tickLowerBits =
      position.tickLower >= 0
        ? position.tickLower
        : (1 << 32) + position.tickLower;

    const tickUpperBits =
      position.tickUpper >= 0
        ? position.tickUpper
        : (1 << 32) + position.tickUpper;

    logger.debug(
      `Opening position: ticks [${position.tickLower}, ${position.tickUpper}] -> bits [${tickLowerBits}, ${tickUpperBits}]`
    );

    return tx.moveCall({
      target: `${packageId}::pool::open_position`,
      typeArguments: [
        position.amountX.coin.coinType,
        position.amountY.coin.coinType,
      ],
      arguments: [
        tx.object(globalConfigId),
        tx.object(position.pool.id),
        tx.pure.u32(tickLowerBits),
        tx.pure.u32(tickUpperBits),
        tx.object(SUI_CLOCK_OBJECT_ID),
      ],
    });
  };

  /**
   * Close a position
   */
  closePosition = (position: Position) => (tx: Transaction) => {
    const { packageId, globalConfigId } = CETUS_CONFIG;

    logger.debug(`Closing position: ${position.id}`);

    tx.moveCall({
      target: `${packageId}::pool::close_position`,
      typeArguments: [
        position.amountX.coin.coinType,
        position.amountY.coin.coinType,
      ],
      arguments: [
        tx.object(globalConfigId),
        tx.object(position.pool.id),
        tx.object(position.id),
        tx.object(SUI_CLOCK_OBJECT_ID),
      ],
    });
  };

  /**
   * Increase liquidity in a position
   */
  increaseLiquidity =
    (position: Position, options: IncreaseLiquidityOptions) =>
    (tx: Transaction) => {
      const { amountX: amountXDesired, amountY: amountYDesired } =
        position.mintAmounts;

      // Calculate minimum amounts based on slippage tolerance
      const slippagePercent = new Percent(
        options.slippageTolerance.numerator,
        options.slippageTolerance.denominator
      );
      const oneMinusSlippage = new Percent(1).subtract(slippagePercent);

      const amountXMin = oneMinusSlippage.multiply(amountXDesired).toString();
      const amountYMin = oneMinusSlippage.multiply(amountYDesired).toString();

      logger.debug(
        `Increasing liquidity: desired [${amountXDesired.toString()}, ${amountYDesired.toString()}], min [${amountXMin}, ${amountYMin}]`
      );

      let positionObject: TransactionResult | TransactionArgument;
      if (options.createPosition) {
        positionObject = this.openPosition(position)(tx);
      } else {
        positionObject = tx.object(position.id);
      }

      const [coinXIn, coinYIn] = [
        options.coinXIn ??
          coinWithBalance({
            type: position.amountX.coin.coinType,
            balance: BigInt(amountXDesired.toString()),
            useGasCoin:
              normalizeStructTag(SUI_TYPE_ARG) ===
              normalizeStructTag(position.amountX.coin.coinType),
          }),
        options.coinYIn ??
          coinWithBalance({
            type: position.amountY.coin.coinType,
            balance: BigInt(amountYDesired.toString()),
            useGasCoin:
              normalizeStructTag(SUI_TYPE_ARG) ===
              normalizeStructTag(position.amountY.coin.coinType),
          }),
      ];

      const { packageId, globalConfigId } = CETUS_CONFIG;
      tx.moveCall({
        target: `${packageId}::pool::add_liquidity`,
        typeArguments: [
          position.amountX.coin.coinType,
          position.amountY.coin.coinType,
        ],
        arguments: [
          tx.object(globalConfigId),
          tx.object(position.pool.id),
          positionObject,
          coinXIn,
          coinYIn,
          tx.pure.u64(amountXMin),
          tx.pure.u64(amountYMin),
          tx.pure.bool(true), // fix_amount_a
          tx.object(SUI_CLOCK_OBJECT_ID),
        ],
      });

      if (options.createPosition) {
        return positionObject as TransactionResult;
      }
    };

  /**
   * Decrease liquidity in a position
   */
  decreaseLiquidity =
    (position: Position, options: DecreaseLiquidityOptions) =>
    (tx: Transaction) => {
      logger.debug(
        `Decreasing liquidity for position ${position.id}, liquidity: ${position.liquidity.toString()}`
      );

      const { amountX: amountXDesired, amountY: amountYDesired } =
        position.mintAmounts;

      // Calculate minimum amounts based on slippage tolerance
      const slippagePercent = new Percent(
        options.slippageTolerance.numerator,
        options.slippageTolerance.denominator
      );
      const oneMinusSlippage = new Percent(1).subtract(slippagePercent);

      const amountXMin = oneMinusSlippage.multiply(amountXDesired).toString();
      const amountYMin = oneMinusSlippage.multiply(amountYDesired).toString();

      const { packageId, globalConfigId } = CETUS_CONFIG;

      // Remove liquidity
      tx.moveCall({
        target: `${packageId}::pool::remove_liquidity`,
        typeArguments: [
          position.amountX.coin.coinType,
          position.amountY.coin.coinType,
        ],
        arguments: [
          tx.object(globalConfigId),
          tx.object(position.pool.id),
          tx.object(position.id),
          tx.pure.u128(position.liquidity.toString()),
          tx.pure.u64(amountXMin),
          tx.pure.u64(amountYMin),
          tx.object(SUI_CLOCK_OBJECT_ID),
        ],
      });

      // Collect fees
      const collectResult = tx.moveCall({
        target: `${packageId}::pool::collect_fee`,
        typeArguments: [
          position.amountX.coin.coinType,
          position.amountY.coin.coinType,
        ],
        arguments: [
          tx.object(globalConfigId),
          tx.object(position.pool.id),
          tx.object(position.id),
          tx.pure.bool(true), // collect all fees
          tx.object(SUI_CLOCK_OBJECT_ID),
        ],
      });

      return collectResult;
    };

  /**
   * Collect fees from a position
   */
  collect =
    (position: Position, _options: CollectOptions) => (tx: Transaction) => {
      const { packageId, globalConfigId } = CETUS_CONFIG;

      logger.debug(`Collecting fees from position ${position.id}`);

      const collectResult = tx.moveCall({
        target: `${packageId}::pool::collect_fee`,
        typeArguments: [
          position.amountX.coin.coinType,
          position.amountY.coin.coinType,
        ],
        arguments: [
          tx.object(globalConfigId),
          tx.object(position.pool.id),
          tx.object(position.id),
          tx.pure.bool(true), // collect all fees
          tx.object(SUI_CLOCK_OBJECT_ID),
        ],
      });

      return collectResult;
    };

  /**
   * Collect rewards from a position
   */
  collectReward =
    (position: Position, options: CollectRewardsOptions) =>
    (tx: Transaction) => {
      const { packageId, globalConfigId } = CETUS_CONFIG;

      logger.debug(
        `Collecting reward ${options.rewardCoin.coinType} from position ${position.id}`
      );

      const collectedReward = tx.moveCall({
        target: `${packageId}::pool::collect_reward`,
        typeArguments: [
          position.amountX.coin.coinType,
          position.amountY.coin.coinType,
          options.rewardCoin.coinType,
        ],
        arguments: [
          tx.object(globalConfigId),
          tx.object(position.pool.id),
          tx.object(position.id),
          tx.pure.bool(true), // collect all rewards
          tx.object(SUI_CLOCK_OBJECT_ID),
        ],
      });

      return collectedReward;
    };
}
