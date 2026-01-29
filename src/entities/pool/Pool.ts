import BN from "bn.js";
import { BigintIsh, ZERO } from "../../constants";
import { PoolRewardInfo } from "../../types";

/**
 * Represents a coin/token in the pool
 */
export class Coin {
  public readonly coinType: string;

  constructor(coinType: string) {
    this.coinType = coinType;
  }

  equals(other: Coin): boolean {
    return this.coinType === other.coinType;
  }
}

/**
 * Represents a CLMM Pool
 */
export class Pool {
  public readonly id: string;
  public readonly coinX: Coin;
  public readonly coinY: Coin;
  public readonly poolRewards: PoolRewardInfo[];
  public readonly reserves: [BigintIsh, BigintIsh];
  public readonly fee: number;
  public readonly sqrtPriceX64: BigintIsh;
  public readonly tickCurrent: number;
  public readonly liquidity: BigintIsh;
  public readonly feeGrowthGlobalX: BigintIsh;
  public readonly feeGrowthGlobalY: BigintIsh;
  public readonly tickSpacing: number;

  constructor({
    id,
    coinX,
    coinY,
    poolRewards,
    reserves,
    fee,
    sqrtPriceX64,
    tickCurrent,
    liquidity,
    feeGrowthGlobalX,
    feeGrowthGlobalY,
    tickSpacing,
  }: {
    id: string;
    coinX: Coin;
    coinY: Coin;
    poolRewards: PoolRewardInfo[];
    reserves: [BigintIsh, BigintIsh];
    fee: number;
    sqrtPriceX64: BigintIsh;
    tickCurrent: number;
    liquidity: BigintIsh;
    feeGrowthGlobalX: BigintIsh;
    feeGrowthGlobalY: BigintIsh;
    tickSpacing: number;
  }) {
    this.id = id;
    this.coinX = coinX;
    this.coinY = coinY;
    this.poolRewards = poolRewards;
    this.reserves = reserves;
    this.fee = fee;
    this.sqrtPriceX64 = sqrtPriceX64;
    this.tickCurrent = tickCurrent;
    this.liquidity = liquidity;
    this.feeGrowthGlobalX = feeGrowthGlobalX;
    this.feeGrowthGlobalY = feeGrowthGlobalY;
    this.tickSpacing = tickSpacing;
  }

  /**
   * Get the current price of the pool (token Y per token X)
   */
  get price(): number {
    const sqrtPrice = new BN(this.sqrtPriceX64.toString());
    const price = sqrtPrice.mul(sqrtPrice).div(new BN(2).pow(new BN(128)));
    return price.toNumber() / Math.pow(2, 128);
  }

  /**
   * Get token X reserve
   */
  get reserveX(): BN {
    return new BN(this.reserves[0].toString());
  }

  /**
   * Get token Y reserve
   */
  get reserveY(): BN {
    return new BN(this.reserves[1].toString());
  }

  /**
   * Get total liquidity
   */
  get totalLiquidity(): BN {
    return new BN(this.liquidity.toString());
  }

  /**
   * Check if a coin is token X
   */
  isCoinX(coin: Coin): boolean {
    return this.coinX.equals(coin);
  }

  /**
   * Check if a coin is token Y
   */
  isCoinY(coin: Coin): boolean {
    return this.coinY.equals(coin);
  }

  /**
   * Get the other token in the pair
   */
  getOtherToken(coin: Coin): Coin {
    if (this.isCoinX(coin)) return this.coinY;
    if (this.isCoinY(coin)) return this.coinX;
    throw new Error("Coin not in pool");
  }
}
