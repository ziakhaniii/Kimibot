/**
 * Interface for price providers
 */
export interface PriceProvider {
  /**
   * Get the price of a token in USD
   * @param token The token coin type
   * @returns The price in USD
   */
  getPrice(token: string): Promise<number>;
}
