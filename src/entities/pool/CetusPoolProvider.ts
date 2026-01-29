import invariant from "tiny-invariant";
import { SuiObjectData } from "@mysten/sui/client";
import { Pool, Coin } from "./Pool";
import { jsonRpcProvider } from "../../utils/jsonRpcProvider";
import { getToken } from "../../utils/tokenHelper";
import { CETUS_POOL_OBJECT_TYPE, TICK_INDEX_BITS } from "../../constants";
import { CetusPoolRawData, PoolRewardInfo } from "../../types";
import { IPoolProvider } from "./IPoolProvider";
import { getCachedValue, setCachedValue } from "../../utils/cache";
import { getLogger } from "../../utils/Logger";

const logger = getLogger(module);

export class CetusPoolProvider implements IPoolProvider {
  private cacheKey(poolId: string): string {
    return `pool:${poolId}`;
  }

  public async getPoolById(poolId: string): Promise<Pool> {
    // Check cache first
    const cacheKey = this.cacheKey(poolId);
    const cached = getCachedValue<Pool>(cacheKey);
    if (cached) {
      return cached;
    }

    logger.debug(`Fetching pool data for ${poolId}`);

    const object = await jsonRpcProvider.getObject({
      id: poolId,
      options: {
        showContent: true,
        showType: true,
        showOwner: true,
      },
    });

    invariant(
      object.data && object.data.type === CETUS_POOL_OBJECT_TYPE,
      `Invalid pool: expected ${CETUS_POOL_OBJECT_TYPE}, got ${object.data?.type}`
    );

    const pool = await this._fromObjectData(object.data);
    
    // Cache the result
    setCachedValue(cacheKey, pool, 60); // 60 second TTL
    
    return pool;
  }

  private async _fromObjectData(object: SuiObjectData): Promise<Pool> {
    const rawData = object.content["fields"] as CetusPoolRawData;

    // Get coin types
    const coinTypeA = `0x${rawData.coin_type_a.fields.name}`;
    const coinTypeB = `0x${rawData.coin_type_b.fields.name}`;

    // Fetch token info
    const [tokenA, tokenB] = await Promise.all([
      getToken(coinTypeA),
      getToken(coinTypeB),
    ]);

    // Parse pool rewards
    const poolRewards: PoolRewardInfo[] = rawData.reward_infos.map((rewardInfo) => ({
      coinType: `0x${rewardInfo.fields.reward_coin_type.fields.name}`,
      endedAtSeconds: Number(rewardInfo.fields.ended_at_seconds),
      lastUpdateTime: Number(rewardInfo.fields.last_update_time),
      rewardPerSeconds: rewardInfo.fields.reward_per_seconds,
      totalReward: rewardInfo.fields.total_reward,
      rewardGrowthGlobal: rewardInfo.fields.reward_growth_global,
    }));

    // Parse tick current (signed)
    const tickCurrent = Number(
      BigInt.asIntN(TICK_INDEX_BITS, BigInt(rawData.current_tick_index.fields.bits))
    );

    // Parse tick spacing from pool type or use default
    const tickSpacing = 2; // Default for most Cetus pools, can be parsed from pool data

    const pool = new Pool({
      id: object.objectId,
      coinX: new Coin(tokenA.coinType),
      coinY: new Coin(tokenB.coinType),
      poolRewards,
      reserves: [rawData.coin_a, rawData.coin_b],
      fee: Number(rawData.fee_rate),
      sqrtPriceX64: rawData.current_sqrt_price,
      tickCurrent,
      liquidity: rawData.liquidity,
      feeGrowthGlobalX: rawData.fee_growth_global_a,
      feeGrowthGlobalY: rawData.fee_growth_global_b,
      tickSpacing,
    });

    logger.debug(
      `Parsed pool ${object.objectId}: ${tokenA.symbol}/${tokenB.symbol}, tick: ${tickCurrent}, price: ${pool.price}`
    );

    return pool;
  }
}
