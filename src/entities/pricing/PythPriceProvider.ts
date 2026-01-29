import axios from "axios";
import { PriceProvider } from "./PriceProvider";
import { PYTH_PRICE_FEEDS, PYTH_CONFIG } from "../../constants";
import { getCachedValue, setCachedValue } from "../../utils/cache";
import { getLogger } from "../../utils/Logger";

const logger = getLogger(module);

interface PythPriceData {
  price: string;
  conf: string;
  expo: number;
  publish_time: number;
}

export class PythPriceProvider implements PriceProvider {
  private hermesApiUrl: string;

  constructor(hermesApiUrl: string = PYTH_CONFIG.hermesApiUrl) {
    this.hermesApiUrl = hermesApiUrl;
  }

  async getPrice(token: string): Promise<number> {
    const priceFeedId = PYTH_PRICE_FEEDS[token];
    
    if (!priceFeedId) {
      logger.warn(`No Pyth price feed found for token ${token}`);
      return 0;
    }

    // Check cache first
    const cacheKey = `pyth:price:${token}`;
    const cached = getCachedValue<number>(cacheKey);
    if (cached) {
      return cached;
    }

    try {
      const response = await axios.get<{ parsed: [{ price: PythPriceData }] }>(
        `${this.hermesApiUrl}/v2/updates/price/latest?ids%5B%5D=${priceFeedId}`
      );

      const priceData = response.data.parsed[0]?.price;
      if (!priceData) {
        logger.warn(`No price data from Pyth for ${token}`);
        return 0;
      }

      // Convert price to actual value (account for exponent)
      const price = parseFloat(priceData.price) * Math.pow(10, priceData.expo);
      
      // Cache the result
      setCachedValue(cacheKey, price, 30); // 30 second TTL

      logger.debug(`Pyth price for ${token}: $${price}`);

      return price;
    } catch (error) {
      logger.error(`Failed to fetch Pyth price for ${token}`, error);
      return 0;
    }
  }

  /**
   * Get multiple prices in a single request
   */
  async getPrices(tokens: string[]): Promise<Record<string, number>> {
    const priceFeedIds: string[] = [];
    const tokenMap: Record<string, string> = {};

    for (const token of tokens) {
      const priceFeedId = PYTH_PRICE_FEEDS[token];
      if (priceFeedId) {
        priceFeedIds.push(priceFeedId);
        tokenMap[priceFeedId] = token;
      }
    }

    if (priceFeedIds.length === 0) {
      return {};
    }

    try {
      const idsParam = priceFeedIds.map((id) => `ids%5B%5D=${id}`).join("&");
      const response = await axios.get<{ parsed: Array<{ id: string; price: PythPriceData }> }>(
        `${this.hermesApiUrl}/v2/updates/price/latest?${idsParam}`
      );

      const prices: Record<string, number> = {};

      for (const item of response.data.parsed) {
        const token = tokenMap[item.id];
        if (token) {
          const price = parseFloat(item.price.price) * Math.pow(10, item.price.expo);
          prices[token] = price;
          
          // Cache the result
          setCachedValue(`pyth:price:${token}`, price, 30);
        }
      }

      return prices;
    } catch (error) {
      logger.error("Failed to fetch batch Pyth prices", error);
      return {};
    }
  }
}
