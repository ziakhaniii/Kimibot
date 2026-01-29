import BN from "bn.js";
import { Pool } from "../entities/pool/Pool";
import { Position } from "../entities/position/Position";
import { TICK_INDEX_BITS, Q128, ZERO, BPS } from "../constants";

// Tick math constants
const MIN_TICK = -443636;
const MAX_TICK = 443636;

/**
 * Convert tick index to price
 * price = 1.0001^tick
 */
export function tickToPrice(tick: number): number {
  return Math.pow(1.0001, tick);
}

/**
 * Convert price to tick index
 * tick = log(price) / log(1.0001)
 */
export function priceToTick(price: number): number {
  return Math.floor(Math.log(price) / Math.log(1.0001));
}

/**
 * Convert sqrt price X64 to price
 */
export function sqrtPriceX64ToPrice(sqrtPriceX64: BN): number {
  const sqrtPrice = sqrtPriceX64.mul(sqrtPriceX64).div(Q128);
  const price = sqrtPrice.toNumber() / Math.pow(2, 128);
  return price;
}

/**
 * Convert price to sqrt price X64
 */
export function priceToSqrtPriceX64(price: number): BN {
  const sqrtPrice = Math.sqrt(price);
  const sqrtPriceX64 = new BN(Math.floor(sqrtPrice * Math.pow(2, 64)));
  return sqrtPriceX64;
}

/**
 * Get current price from pool
 */
export function getPoolPrice(pool: Pool): number {
  const sqrtPriceX64 = new BN(pool.sqrtPriceX64.toString());
  const price = sqrtPriceX64ToPrice(sqrtPriceX64);
  
  // Adjust for token decimals
  const decimalsX = 9; // Assume 9 decimals for now
  const decimalsY = 9;
  const decimalAdjustment = Math.pow(10, decimalsX - decimalsY);
  
  return price * decimalAdjustment;
}

/**
 * Check if position is out of range
 */
export function isOutOfRange(position: Position, multiplier: number = 1): boolean {
  const pool = position.pool;
  const tickCurrent = pool.tickCurrent;
  
  // Calculate the active range based on multiplier
  const activeRange = closestActiveRange(pool, multiplier);
  
  // Position is out of range if current tick is outside position bounds
  return tickCurrent < position.tickLower || tickCurrent > position.tickUpper;
}

/**
 * Calculate the closest active tick range around current price
 * Returns [lowerTick, upperTick]
 */
export function closestActiveRange(
  pool: Pool,
  multiplier: number = 1
): [number, number] {
  const tickSpacing = pool.tickSpacing;
  const tickCurrent = pool.tickCurrent;
  
  // Calculate base range (e.g., ±1000 ticks)
  const baseRange = 1000 * multiplier;
  
  // Round to nearest tick spacing
  const lowerTick = Math.floor((tickCurrent - baseRange) / tickSpacing) * tickSpacing;
  const upperTick = Math.ceil((tickCurrent + baseRange) / tickSpacing) * tickSpacing;
  
  // Clamp to valid tick range
  return [
    Math.max(MIN_TICK, lowerTick),
    Math.min(MAX_TICK, upperTick),
  ];
}

/**
 * Calculate price range from ticks
 */
export function getPriceRangeFromTicks(
  tickLower: number,
  tickUpper: number
): { lowerPrice: number; upperPrice: number } {
  return {
    lowerPrice: tickToPrice(tickLower),
    upperPrice: tickToPrice(tickUpper),
  };
}

/**
 * Calculate liquidity value in terms of token Y
 */
export function calculateLiquidityValue(
  liquidity: BN,
  sqrtPriceX64: BN,
  tickLower: number,
  tickUpper: number
): { amountX: BN; amountY: BN } {
  const sqrtPriceLower = new BN(Math.floor(Math.sqrt(tickToPrice(tickLower)) * Math.pow(2, 64)));
  const sqrtPriceUpper = new BN(Math.floor(Math.sqrt(tickToPrice(tickUpper)) * Math.pow(2, 64)));
  
  let amountX = new BN(0);
  let amountY = new BN(0);
  
  if (sqrtPriceX64.lte(sqrtPriceLower)) {
    // Current price is below range, all liquidity in token X
    const numerator = liquidity.mul(sqrtPriceUpper.sub(sqrtPriceLower));
    const denominator = sqrtPriceUpper.mul(sqrtPriceLower).div(Q128);
    amountX = numerator.div(denominator);
  } else if (sqrtPriceX64.gte(sqrtPriceUpper)) {
    // Current price is above range, all liquidity in token Y
    amountY = liquidity.mul(sqrtPriceUpper.sub(sqrtPriceLower)).div(Q128);
  } else {
    // Current price is within range
    const numerator = liquidity.mul(sqrtPriceUpper.sub(sqrtPriceX64));
    const denominator = sqrtPriceUpper.mul(sqrtPriceX64).div(Q128);
    amountX = numerator.div(denominator);
    amountY = liquidity.mul(sqrtPriceX64.sub(sqrtPriceLower)).div(Q128);
  }
  
  return { amountX, amountY };
}

/**
 * Calculate fee growth from fee growth global and position fee growth inside
 */
export function calculateFeeGrowth(
  feeGrowthGlobal: string,
  feeGrowthInsideLast: string
): BN {
  const global = new BN(feeGrowthGlobal);
  const last = new BN(feeGrowthInsideLast);
  return global.sub(last);
}

/**
 * Calculate fees owed from fee growth and liquidity
 */
export function calculateFeesOwed(
  feeGrowth: BN,
  liquidity: BN
): BN {
  return feeGrowth.mul(liquidity).div(Q128);
}

/**
 * Get nearest usable tick
 */
export function nearestUsableTick(tick: number, tickSpacing: number): number {
  const rounded = Math.round(tick / tickSpacing) * tickSpacing;
  return Math.max(MIN_TICK, Math.min(MAX_TICK, rounded));
}

/**
 * Convert signed tick bits to tick index
 */
export function bitsToTick(bits: string): number {
  return Number(BigInt.asIntN(TICK_INDEX_BITS, BigInt(bits)));
}
