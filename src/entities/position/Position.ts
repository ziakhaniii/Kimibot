import BN from "bn.js";
import { Pool } from "../pool/Pool";
import { Coin } from "../pool/Pool";
import { FeeAmounts, MintAmounts, PositionRewardInfo } from "../../types";
import { ZERO, Q128 } from "../../constants";

/**
 * Token amounts for a position
 */
export class TokenAmount {
  public readonly coin: Coin;
  public readonly amount: BN;

  constructor(coin: Coin, amount: BN) {
    this.coin = coin;
    this.amount = amount;
  }
}

/**
 * Represents a CLMM Position
 */
export class Position {
  public readonly id: string;
  public readonly owner: string;
  public readonly pool: Pool;
  public readonly liquidity: BN;
  public readonly tickLower: number;
  public readonly tickUpper: number;
  public readonly feeGrowthInsideXLast: string;
  public readonly feeGrowthInsideYLast: string;
  public readonly coinsOwedX: string;
  public readonly coinsOwedY: string;
  public readonly rewardInfos: PositionRewardInfo[];

  // Calculated fields
  private _mintAmounts?: MintAmounts;
  private _amountX?: TokenAmount;
  private _amountY?: TokenAmount;

  constructor({
    id,
    owner,
    pool,
    liquidity,
    tickLower,
    tickUpper,
    feeGrowthInsideXLast,
    feeGrowthInsideYLast,
    coinsOwedX,
    coinsOwedY,
    rewardInfos,
  }: {
    id: string;
    owner: string;
    pool: Pool;
    liquidity: BN;
    tickLower: number;
    tickUpper: number;
    feeGrowthInsideXLast: string;
    feeGrowthInsideYLast: string;
    coinsOwedX: string;
    coinsOwedY: string;
    rewardInfos: PositionRewardInfo[];
  }) {
    this.id = id;
    this.owner = owner;
    this.pool = pool;
    this.liquidity = new BN(liquidity.toString());
    this.tickLower = tickLower;
    this.tickUpper = tickUpper;
    this.feeGrowthInsideXLast = feeGrowthInsideXLast;
    this.feeGrowthInsideYLast = feeGrowthInsideYLast;
    this.coinsOwedX = coinsOwedX;
    this.coinsOwedY = coinsOwedY;
    this.rewardInfos = rewardInfos;
  }

  /**
   * Get token X amount
   */
  get amountX(): TokenAmount {
    if (!this._amountX) {
      this._amountX = new TokenAmount(this.pool.coinX, this.mintAmounts.amountX);
    }
    return this._amountX;
  }

  /**
   * Get token Y amount
   */
  get amountY(): TokenAmount {
    if (!this._amountY) {
      this._amountY = new TokenAmount(this.pool.coinY, this.mintAmounts.amountY);
    }
    return this._amountY;
  }

  /**
   * Calculate mint amounts based on liquidity and price range
   */
  get mintAmounts(): MintAmounts {
    if (this._mintAmounts) {
      return this._mintAmounts;
    }

    const sqrtPriceCurrent = new BN(this.pool.sqrtPriceX64.toString());
    const sqrtPriceLower = this._tickToSqrtPriceX64(this.tickLower);
    const sqrtPriceUpper = this._tickToSqrtPriceX64(this.tickUpper);

    let amountX = ZERO;
    let amountY = ZERO;

    if (sqrtPriceCurrent.lte(sqrtPriceLower)) {
      // Current price is below range, all liquidity in token X
      const numerator = this.liquidity.mul(sqrtPriceUpper.sub(sqrtPriceLower));
      const denominator = sqrtPriceUpper.mul(sqrtPriceLower).div(Q128);
      amountX = numerator.div(denominator);
    } else if (sqrtPriceCurrent.gte(sqrtPriceUpper)) {
      // Current price is above range, all liquidity in token Y
      amountY = this.liquidity.mul(sqrtPriceUpper.sub(sqrtPriceLower)).div(Q128);
    } else {
      // Current price is within range
      const numerator = this.liquidity.mul(sqrtPriceUpper.sub(sqrtPriceCurrent));
      const denominator = sqrtPriceUpper.mul(sqrtPriceCurrent).div(Q128);
      amountX = numerator.div(denominator);
      amountY = this.liquidity.mul(sqrtPriceCurrent.sub(sqrtPriceLower)).div(Q128);
    }

    this._mintAmounts = { amountX, amountY };
    return this._mintAmounts;
  }

  /**
   * Calculate uncollected fees
   */
  async getFees(): Promise<FeeAmounts> {
    // Calculate fee growth since last collection
    const feeGrowthGlobalX = new BN(this.pool.feeGrowthGlobalX.toString());
    const feeGrowthGlobalY = new BN(this.pool.feeGrowthGlobalY.toString());
    const feeGrowthInsideXLast = new BN(this.feeGrowthInsideXLast);
    const feeGrowthInsideYLast = new BN(this.feeGrowthInsideYLast);

    const feeGrowthDeltaX = feeGrowthGlobalX.sub(feeGrowthInsideXLast);
    const feeGrowthDeltaY = feeGrowthGlobalY.sub(feeGrowthInsideYLast);

    const feesOwedX = feeGrowthDeltaX.mul(this.liquidity).div(Q128);
    const feesOwedY = feeGrowthDeltaY.mul(this.liquidity).div(Q128);

    // Add already owed fees
    const totalFeesX = feesOwedX.add(new BN(this.coinsOwedX));
    const totalFeesY = feesOwedY.add(new BN(this.coinsOwedY));

    return {
      amountX: totalFeesX,
      amountY: totalFeesY,
    };
  }

  /**
   * Calculate uncollected rewards
   */
  async getRewards(): Promise<BN[]> {
    return this.rewardInfos.map((rewardInfo) => {
      const rewardGrowthGlobal = new BN(rewardInfo.rewardGrowthInsideLast);
      const rewardGrowthInsideLast = new BN(rewardInfo.rewardGrowthInsideLast);
      const rewardGrowthDelta = rewardGrowthGlobal.sub(rewardGrowthInsideLast);
      const rewardOwed = rewardGrowthDelta.mul(this.liquidity).div(Q128);
      return rewardOwed.add(new BN(rewardInfo.coinsOwedReward));
    });
  }

  /**
   * Check if position is in range
   */
  get isInRange(): boolean {
    return (
      this.pool.tickCurrent >= this.tickLower &&
      this.pool.tickCurrent <= this.tickUpper
    );
  }

  /**
   * Create a position from token amounts
   */
  static fromAmounts({
    owner,
    pool,
    tickLower,
    tickUpper,
    amountX,
    amountY,
    useFullPrecision = true,
  }: {
    owner: string;
    pool: Pool;
    tickLower: number;
    tickUpper: number;
    amountX: BN;
    amountY: BN;
    useFullPrecision?: boolean;
  }): Position {
    // Calculate liquidity from amounts
    const sqrtPriceCurrent = new BN(pool.sqrtPriceX64.toString());
    const sqrtPriceLower = new BN(
      Math.floor(Math.sqrt(Math.pow(1.0001, tickLower)) * Math.pow(2, 64))
    );
    const sqrtPriceUpper = new BN(
      Math.floor(Math.sqrt(Math.pow(1.0001, tickUpper)) * Math.pow(2, 64))
    );

    let liquidity = ZERO;

    if (sqrtPriceCurrent.lte(sqrtPriceLower)) {
      // All in X
      liquidity = amountX
        .mul(sqrtPriceUpper.mul(sqrtPriceLower).div(Q128))
        .div(sqrtPriceUpper.sub(sqrtPriceLower));
    } else if (sqrtPriceCurrent.gte(sqrtPriceUpper)) {
      // All in Y
      liquidity = amountY.mul(Q128).div(sqrtPriceUpper.sub(sqrtPriceLower));
    } else {
      // Mixed
      const liquidityX = amountX
        .mul(sqrtPriceUpper.mul(sqrtPriceCurrent).div(Q128))
        .div(sqrtPriceUpper.sub(sqrtPriceCurrent));
      const liquidityY = amountY.mul(Q128).div(
        sqrtPriceCurrent.sub(sqrtPriceLower)
      );
      liquidity = liquidityX.lt(liquidityY) ? liquidityX : liquidityY;
    }

    return new Position({
      id: "", // Will be set after creation
      owner,
      pool,
      liquidity,
      tickLower,
      tickUpper,
      feeGrowthInsideXLast: "0",
      feeGrowthInsideYLast: "0",
      coinsOwedX: "0",
      coinsOwedY: "0",
      rewardInfos: pool.poolRewards.map(() => ({
        coinsOwedReward: "0",
        rewardGrowthInsideLast: "0",
      })),
    });
  }

  /**
   * Convert tick to sqrt price X64
   */
  private _tickToSqrtPriceX64(tick: number): BN {
    const sqrtPrice = Math.sqrt(Math.pow(1.0001, tick));
    return new BN(Math.floor(sqrtPrice * Math.pow(2, 64)));
  }
}
