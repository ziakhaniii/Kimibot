import { isNil, isNumber } from "lodash";
import invariant from "tiny-invariant";
import { PriceProvider } from "./PriceProvider";
import { PythPriceProvider } from "./PythPriceProvider";
import { CetusPriceProvider } from "./CetusPriceProvider";
import { getCachedValue, setCachedValue } from "../../utils/cache";
import { getLogger } from "../../utils/Logger";

const logger = getLogger(module);

interface PriceSource {
  provider: PriceProvider;
  weight: number;
  name: string;
}

export class AggregatorPriceProvider implements PriceProvider {
  private priceSources: PriceSource[];

  constructor() {
    this.priceSources = [
      {
        provider: new PythPriceProvider(),
        weight: 8,
        name: "pyth",
      },
      {
        provider: new CetusPriceProvider(),
        weight: 2,
        name: "cetus",
      },
    ];
  }

  async getPrice(token: string): Promise<number> {
    // Check cache first
    const cacheKey = `aggregated:price:${token}`;
    const cached = getCachedValue<number>(cacheKey);
    if (cached) {
      return cached;
    }

    // Fetch prices from all sources
    const prices = await Promise.all(
      this.priceSources.map(async (source) => {
        try {
          const price = await source.provider.getPrice(token);
          return { source: source.name, price, weight: source.weight };
        } catch (error) {
          logger.warn(`Failed to get price from ${source.name} for ${token}`, error);
          return { source: source.name, price: 0, weight: source.weight };
        }
      })
    );

    // Calculate weighted average
    let totalWeightedPrice = 0;
    let totalWeight = 0;

    for (const { price, weight } of prices) {
      if (isNumber(price) && price > 0) {
        totalWeightedPrice += price * weight;
        totalWeight += weight;
      }
    }

    invariant(totalWeight > 0, `No price available for token ${token}`);

    const aggregatedPrice = totalWeightedPrice / totalWeight;
    invariant(aggregatedPrice > 0, `Invalid aggregated price for token ${token}`);

    // Cache the result
    setCachedValue(cacheKey, aggregatedPrice, 30); // 30 second TTL

    logger.debug(
      `Aggregated price for ${token}: $${aggregatedPrice} (sources: ${prices
        .filter((p) => p.price > 0)
        .map((p) => `${p.source}($${p.price})`)
        .join(", ")})`
    );

    return aggregatedPrice;
  }

  /**
   * Get prices for multiple tokens
   */
  async getPrices(tokens: string[]): Promise<Record<string, number>> {
    const results: Record<string, number> = {};

    await Promise.all(
      tokens.map(async (token) => {
        try {
          const price = await this.getPrice(token);
          results[token] = price;
        } catch (error) {
          logger.warn(`Failed to get price for ${token}`, error);
          results[token] = 0;
        }
      })
    );

    return results;
  }
}
