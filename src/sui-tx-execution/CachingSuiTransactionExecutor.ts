import { SuiClient } from "@mysten/sui/client";
import { Transaction } from "@mysten/sui/transactions";
import { getLogger } from "../utils/Logger";

const logger = getLogger(module);

interface CachingSuiTransactionExecutorOptions {
  client: SuiClient;
}

/**
 * Transaction executor with caching for dry run results
 */
export class CachingSuiTransactionExecutor {
  private client: SuiClient;
  private dryRunCache: Map<string, any>;

  constructor(options: CachingSuiTransactionExecutorOptions) {
    this.client = options.client;
    this.dryRunCache = new Map();
  }

  /**
   * Execute a transaction (without signing - for simulation)
   */
  async executeTransaction(tx: Transaction): Promise<any> {
    try {
      const result = await this.client.dryRunTransactionBlock({
        transactionBlock: tx,
      });
      return result;
    } catch (error) {
      logger.error("Transaction execution failed", error);
      throw error;
    }
  }

  /**
   * Clear the dry run cache
   */
  clearCache(): void {
    this.dryRunCache.clear();
  }
}
