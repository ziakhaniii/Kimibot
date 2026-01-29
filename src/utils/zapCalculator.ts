import BN from "bn.js";
import BigNumber from "bignumber.js";
import { Pool } from "../entities/pool/Pool";
import { ZERO } from "../constants";
import { PriceProvider } from "../entities/pricing/PriceProvider";
import { getToken, convertAmountToDecimalAmount } from "./tokenHelper";

interface ZapAmountParams {
  pool: Pool;
  tickLower: number;
  tickUpper: number;
  amount: BN;
  isCoinX: boolean;
  priceProvider: PriceProvider;
}

/**
 * Calculate the optimal zap amount for rebalancing
 * This determines how much of one token should be swapped to the other
 * to achieve the optimal ratio for the new position
 */
export class ZapCalculator {
  /**
   * Calculate the zap amount needed to rebalance into a position
   * @returns The amount to swap (in the input token's units)
   */
  static async zapAmount(params: ZapAmountParams): Promise<BN> {
    const { pool, tickLower, tickUpper, amount, isCoinX, priceProvider } = params;

    // Get token prices
    const [tokenX, tokenY] = [pool.coinX, pool.coinY];
    const [priceX, priceY] = await Promise.all([
      priceProvider.getPrice(tokenX.coinType),
      priceProvider.getPrice(tokenY.coinType),
    ]);

    // Get token decimals
    const [tokenXInfo, tokenYInfo] = await Promise.all([
      getToken(tokenX.coinType),
      getToken(tokenY.coinY),
    ]);

    // Calculate the target ratio for the new position
    const targetRatio = this.calculateTargetRatio(pool, tickLower, tickUpper);

    // Convert amount to USD
    const amountDecimal = new BigNumber(
      convertAmountToDecimalAmount(amount, isCoinX ? tokenXInfo.decimals : tokenYInfo.decimals)
    );
    const amountUSD = amountDecimal.multipliedBy(isCoinX ? priceX : priceY);

    // Calculate optimal split based on target ratio
    // targetRatio = valueX / (valueX + valueY)
    const valueX = amountUSD.multipliedBy(targetRatio);
    const valueY = amountUSD.multipliedBy(1 - targetRatio);

    // If we're holding the token that needs to be reduced, calculate swap amount
    let zapAmount: BN;
    if (isCoinX) {
      // We have token X, check if we need to swap some to Y
      const currentValueX = amountUSD;
      const targetValueX = valueX;
      
      if (currentValueX.gt(targetValueX)) {
        // We have excess X, swap some to Y
        const excessValueUSD = currentValueX.minus(targetValueX);
        const excessAmountDecimal = excessValueUSD.dividedBy(priceX);
        zapAmount = new BN(
          excessAmountDecimal
            .multipliedBy(Math.pow(10, tokenXInfo.decimals))
            .toFixed(0)
        );
      } else {
        zapAmount = ZERO;
      }
    } else {
      // We have token Y, check if we need to swap some to X
      const currentValueY = amountUSD;
      const targetValueY = valueY;
      
      if (currentValueY.gt(targetValueY)) {
        // We have excess Y, swap some to X
        const excessValueUSD = currentValueY.minus(targetValueY);
        const excessAmountDecimal = excessValueUSD.dividedBy(priceY);
        zapAmount = new BN(
          excessAmountDecimal
            .multipliedBy(Math.pow(10, tokenYInfo.decimals))
            .toFixed(0)
        );
      } else {
        zapAmount = ZERO;
      }
    }

    return zapAmount;
  }

  /**
   * Calculate the target ratio of token X value to total value
   * for a position at the given tick range
   * @returns Ratio between 0 and 1
   */
  private static calculateTargetRatio(
    pool: Pool,
    tickLower: number,
    tickUpper: number
  ): number {
    const sqrtPriceCurrent = new BN(pool.sqrtPriceX64.toString());
    const sqrtPriceLower = new BN(
      Math.floor(Math.sqrt(Math.pow(1.0001, tickLower)) * Math.pow(2, 64))
    );
    const sqrtPriceUpper = new BN(
      Math.floor(Math.sqrt(Math.pow(1.0001, tickUpper)) * Math.pow(2, 64))
    );

    // If current price is below range, all value should be in X
    if (sqrtPriceCurrent.lte(sqrtPriceLower)) {
      return 1;
    }

    // If current price is above range, all value should be in Y
    if (sqrtPriceCurrent.gte(sqrtPriceUpper)) {
      return 0;
    }

    // Current price is within range
    // Calculate the ratio using the formula for concentrated liquidity
    const sqrtPriceRatio = sqrtPriceCurrent
      .sub(sqrtPriceLower)
      .toNumber() / sqrtPriceUpper.sub(sqrtPriceLower).toNumber();

    // Adjust for the fact that liquidity is not linear in price
    const priceRatio = sqrtPriceRatio * sqrtPriceRatio;

    return 1 - priceRatio;
  }

  /**
   * Calculate the minimum amounts needed for a zap to succeed
   */
  static calculateMinZapAmounts(
    pool: Pool,
    tickLower: number,
    tickUpper: number
  ): { minAmountX: BN; minAmountY: BN } {
    // Minimum amounts depend on the position range and current price
    // For simplicity, return small fixed amounts
    // In production, this should be calculated based on gas costs and minimum liquidity
    return {
      minAmountX: new BN(1000),
      minAmountY: new BN(1000),
    };
  }
}
