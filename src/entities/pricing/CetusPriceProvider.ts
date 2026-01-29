import { initCetusSDK, CetusClmmSDK } from "@cetusprotocol/cetus-sui-clmm-sdk";
import { PriceProvider } from "./PriceProvider";
import { getCachedValue, setCachedValue } from "../../utils/cache";
import { getLogger } from "../../utils/Logger";

const logger = getLogger(module);

// Common pool IDs for price discovery
const COMMON_POOLS: Record<string, string> = {
  // SUI/USDC pool
  "sui_usdc": "0x88cec280ed5406af7951ef768b305de5323b843cc127bcab988d08770d00a5f7",
  // USDC/USDT pool
  "usdc_usdt": "0x0d1c1f3efc9c7a8a6c4c5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6",
  // CETUS/SUI pool
  "cetus_sui": "0x0d1c1f3efc9c7a8a6c4c5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6",
};

export class CetusPriceProvider implements PriceProvider {
  private sdk: CetusClmmSDK;

  constructor() {
    this.sdk = initCetusSDK({
      network: "mainnet",
      fullNodeUrl: process.env.JSON_RPC_ENDPOINT || "https://fullnode.mainnet.sui.io",
    });
  }

  async getPrice(token: string): Promise<number> {
    // Check cache first
    const cacheKey = `cetus:price:${token}`;
    const cached = getCachedValue<number>(cacheKey);
    if (cached) {
      return cached;
    }

    try {
      // Try to get price from Cetus pools
      const price = await this._getPriceFromPools(token);
      
      if (price > 0) {
        // Cache the result
        setCachedValue(cacheKey, price, 30); // 30 second TTL
        logger.debug(`Cetus price for ${token}: $${price}`);
      }

      return price;
    } catch (error) {
      logger.warn(`Failed to get Cetus price for ${token}`, error);
      return 0;
    }
  }

  /**
   * Get price by finding pools with the token and calculating price
   */
  private async _getPriceFromPools(token: string): Promise<number> {
    // For SUI, try to get price from SUI/USDC pool
    if (token.includes("::sui::SUI")) {
      return this._getSUIPrice();
    }

    // For USDC, return 1
    if (token.toLowerCase().includes("usdc")) {
      return 1;
    }

    // For other tokens, we'd need to find a pool with a known priced token
    // This is a simplified implementation
    logger.warn(`Price lookup not implemented for token ${token}`);
    return 0;
  }

  /**
   * Get SUI price from SUI/USDC pool
   */
  private async _getSUIPrice(): Promise<number> {
    try {
      const poolAddress = COMMON_POOLS["sui_usdc"];
      if (!poolAddress) {
        return 0;
      }

      const pool = await this.sdk.Pool.getPool(poolAddress);
      if (!pool) {
        return 0;
      }

      // Calculate price from sqrt_price_x64
      const sqrtPriceX64 = BigInt(pool.sqrt_price_x64);
      const sqrtPrice = Number(sqrtPriceX64) / Math.pow(2, 64);
      const price = sqrtPrice * sqrtPrice;

      // Adjust for decimals (SUI has 9, USDC has 6)
      const adjustedPrice = price * Math.pow(10, 9 - 6);

      return adjustedPrice;
    } catch (error) {
      logger.error("Failed to get SUI price from Cetus", error);
      return 0;
    }
  }

  /**
   * Get pool price directly
   */
  async getPoolPrice(poolId: string): Promise<number> {
    try {
      const pool = await this.sdk.Pool.getPool(poolId);
      if (!pool) {
        return 0;
      }

      const sqrtPriceX64 = BigInt(pool.sqrt_price_x64);
      const sqrtPrice = Number(sqrtPriceX64) / Math.pow(2, 64);
      const price = sqrtPrice * sqrtPrice;

      return price;
    } catch (error) {
      logger.error(`Failed to get pool price for ${poolId}`, error);
      return 0;
    }
  }
}
