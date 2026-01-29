import BN from "bn.js";
import { Percent } from "../types";
import { tickToPrice, priceToTick } from "./poolHelper";

/**
 * Represents a price range with buffer zones
 */
export class PriceRange {
  public readonly lowerTick: number;
  public readonly upperTick: number;
  public readonly bPricePercent: Percent;
  public readonly tPricePercent: Percent;

  constructor(
    lowerTick: number,
    upperTick: number,
    bPricePercent: Percent,
    tPricePercent: Percent
  ) {
    this.lowerTick = lowerTick;
    this.upperTick = upperTick;
    this.bPricePercent = bPricePercent;
    this.tPricePercent = tPricePercent;
  }

  /**
   * Get the center price of the range
   */
  get centerPrice(): number {
    const lowerPrice = tickToPrice(this.lowerTick);
    const upperPrice = tickToPrice(this.upperTick);
    return Math.sqrt(lowerPrice * upperPrice);
  }

  /**
   * Get the center tick of the range
   */
  get centerTick(): number {
    return Math.floor((this.lowerTick + this.upperTick) / 2);
  }

  /**
   * Get the lower price boundary with buffer
   */
  get bPriceLower(): BN {
    const lowerPrice = tickToPrice(this.lowerTick);
    const buffer = 1 - this.bPricePercent.numerator.toNumber() / this.bPricePercent.denominator.toNumber();
    const adjustedPrice = lowerPrice * buffer;
    return new BN(Math.floor(adjustedPrice * Math.pow(2, 64)));
  }

  /**
   * Get the upper price boundary with buffer
   */
  get bPriceUpper(): BN {
    const upperPrice = tickToPrice(this.upperTick);
    const buffer = 1 + this.tPricePercent.numerator.toNumber() / this.tPricePercent.denominator.toNumber();
    const adjustedPrice = upperPrice * buffer;
    return new BN(Math.floor(adjustedPrice * Math.pow(2, 64)));
  }

  /**
   * Check if a tick is within the range
   */
  contains(tick: number): boolean {
    return tick >= this.lowerTick && tick <= this.upperTick;
  }

  /**
   * Check if current price is near the lower boundary
   */
  isNearLowerBoundary(currentTick: number, thresholdPercent: number = 10): boolean {
    const range = this.upperTick - this.lowerTick;
    const threshold = range * (thresholdPercent / 100);
    return currentTick <= this.lowerTick + threshold;
  }

  /**
   * Check if current price is near the upper boundary
   */
  isNearUpperBoundary(currentTick: number, thresholdPercent: number = 10): boolean {
    const range = this.upperTick - this.lowerTick;
    const threshold = range * (thresholdPercent / 100);
    return currentTick >= this.upperTick - threshold;
  }

  /**
   * Create a new price range centered around a given tick
   */
  static fromCenterTick(
    centerTick: number,
    tickSpacing: number,
    bPricePercent: Percent,
    tPricePercent: Percent
  ): PriceRange {
    const centerPrice = tickToPrice(centerTick);
    
    // Calculate price range
    const bPriceFactor = 1 - bPricePercent.numerator.toNumber() / bPricePercent.denominator.toNumber();
    const tPriceFactor = 1 + tPricePercent.numerator.toNumber() / tPricePercent.denominator.toNumber();
    
    const lowerPrice = centerPrice * bPriceFactor;
    const upperPrice = centerPrice * tPriceFactor;
    
    // Convert to ticks and round to tick spacing
    let lowerTick = priceToTick(lowerPrice);
    let upperTick = priceToTick(upperPrice);
    
    lowerTick = Math.floor(lowerTick / tickSpacing) * tickSpacing;
    upperTick = Math.ceil(upperTick / tickSpacing) * tickSpacing;
    
    return new PriceRange(lowerTick, upperTick, bPricePercent, tPricePercent);
  }
}
