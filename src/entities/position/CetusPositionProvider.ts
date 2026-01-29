import invariant from "tiny-invariant";
import BN from "bn.js";
import { SuiObjectData } from "@mysten/sui/client";
import { normalizeSuiObjectId } from "@mysten/sui/utils";
import { Position, PositionRewardInfo } from "./Position";
import { jsonRpcProvider } from "../../utils/jsonRpcProvider";
import { CETUS_POSITION_OBJECT_TYPE, TICK_INDEX_BITS } from "../../constants";
import { CetusPoolProvider } from "../pool";
import { CetusPositionRawData } from "../../types";
import { IPositionProvider } from "./IPositionProvider";
import { getCachedValue, setCachedValue } from "../../utils/cache";
import { getLogger } from "../../utils/Logger";

const logger = getLogger(module);

export class CetusPositionProvider implements IPositionProvider {
  private poolProvider: CetusPoolProvider;

  constructor() {
    this.poolProvider = new CetusPoolProvider();
  }

  private cacheKey(positionId: string): string {
    return `position:${positionId}`;
  }

  public async getPositionById(positionId: string): Promise<Position> {
    // Check cache first
    const cacheKey = this.cacheKey(positionId);
    const cached = getCachedValue<Position>(cacheKey);
    if (cached) {
      return cached;
    }

    logger.debug(`Fetching position data for ${positionId}`);

    const object = await jsonRpcProvider.getObject({
      id: positionId,
      options: {
        showContent: true,
        showType: true,
        showOwner: true,
      },
    });

    invariant(
      object.data && object.data.type === CETUS_POSITION_OBJECT_TYPE,
      `Invalid position: expected ${CETUS_POSITION_OBJECT_TYPE}, got ${object.data?.type}`
    );

    const position = await this._fromObjectData(object.data);
    
    // Cache the result
    setCachedValue(cacheKey, position, 30); // 30 second TTL
    
    return position;
  }

  public async getLargestPosition(owner: string, poolId: string): Promise<Position> {
    logger.debug(`Finding largest position for ${owner} in pool ${poolId}`);

    let largestPosition: Position | undefined;
    let cursor: string | undefined;
    let hasNextPage = true;

    do {
      const res = await jsonRpcProvider.getOwnedObjects({
        owner,
        filter: {
          StructType: CETUS_POSITION_OBJECT_TYPE,
        },
        options: {
          showContent: true,
          showOwner: true,
          showType: true,
        },
        cursor,
      });

      cursor = res.nextCursor ?? undefined;
      hasNextPage = res.hasNextPage;

      for (const object of res.data) {
        if (!object.data) continue;

        try {
          const position = await this._fromObjectData(object.data);
          
          // Check if position is in the target pool
          if (
            normalizeSuiObjectId(position.pool.id) === normalizeSuiObjectId(poolId)
          ) {
            if (
              !largestPosition ||
              new BN(position.liquidity).gt(new BN(largestPosition.liquidity))
            ) {
              largestPosition = position;
            }
          }
        } catch (err) {
          logger.error(
            `Failed to parse position object ${object.data.objectId}`,
            err
          );
        }
      }
    } while (hasNextPage);

    invariant(
      largestPosition,
      `No position found for owner ${owner} and pool ${poolId}`
    );

    logger.info(
      `Found largest position ${largestPosition.id} with liquidity ${largestPosition.liquidity.toString()}`
    );

    return largestPosition;
  }

  private async _fromObjectData(object: SuiObjectData): Promise<Position> {
    const rawData = object.content["fields"] as CetusPositionRawData;

    // Fetch pool
    const pool = await this.poolProvider.getPoolById(rawData.pool);

    // Parse reward infos
    const rewardInfos: PositionRewardInfo[] = [
      {
        coinsOwedReward: rawData.reward_amount_owed_0,
        rewardGrowthInsideLast: rawData.reward_growth_inside_0,
      },
      {
        coinsOwedReward: rawData.reward_amount_owed_1,
        rewardGrowthInsideLast: rawData.reward_growth_inside_1,
      },
      {
        coinsOwedReward: rawData.reward_amount_owed_2,
        rewardGrowthInsideLast: rawData.reward_growth_inside_2,
      },
    ];

    // Parse tick indices (signed)
    const tickLower = Number(
      BigInt.asIntN(TICK_INDEX_BITS, BigInt(rawData.tick_lower_index.fields.bits))
    );
    const tickUpper = Number(
      BigInt.asIntN(TICK_INDEX_BITS, BigInt(rawData.tick_upper_index.fields.bits))
    );

    const position = new Position({
      id: object.objectId,
      owner: object.owner["AddressOwner"] ?? "",
      pool,
      liquidity: new BN(rawData.liquidity),
      tickLower,
      tickUpper,
      feeGrowthInsideXLast: rawData.fee_growth_inside_a,
      feeGrowthInsideYLast: rawData.fee_growth_inside_b,
      coinsOwedX: rawData.fee_owed_a,
      coinsOwedY: rawData.fee_owed_b,
      rewardInfos,
    });

    logger.debug(
      `Parsed position ${object.objectId}: ticks [${tickLower}, ${tickUpper}], liquidity: ${rawData.liquidity}`
    );

    return position;
  }
}
