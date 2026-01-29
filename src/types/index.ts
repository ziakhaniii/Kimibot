import BN from "bn.js";

// Raw pool data from Cetus
export interface CetusPoolRawData {
  coin_type_a: {
    fields: {
      name: string;
    };
  };
  coin_type_b: {
    fields: {
      name: string;
    };
  };
  coin_a: string;
  coin_b: string;
  current_sqrt_price: string;
  current_tick_index: {
    fields: {
      bits: string;
    };
  };
  fee_rate: string;
  liquidity: string;
  fee_growth_global_a: string;
  fee_growth_global_b: string;
  reward_infos: CetusRewardInfoRawData[];
  tick_spacing: number;
}

// Raw reward info from pool
export interface CetusRewardInfoRawData {
  fields: {
    reward_coin_type: {
      fields: {
        name: string;
      };
    };
    ended_at_seconds: string;
    last_update_time: string;
    reward_per_seconds: string;
    total_reward: string;
    reward_growth_global: string;
  };
}

// Raw position data from Cetus
export interface CetusPositionRawData {
  pool: string;
  liquidity: string;
  tick_lower_index: {
    fields: {
      bits: string;
    };
  };
  tick_upper_index: {
    fields: {
      bits: string;
    };
  };
  fee_growth_inside_a: string;
  fee_growth_inside_b: string;
  fee_owed_a: string;
  fee_owed_b: string;
  reward_amount_owed_0: string;
  reward_amount_owed_1: string;
  reward_amount_owed_2: string;
  reward_growth_inside_0: string;
  reward_growth_inside_1: string;
  reward_growth_inside_2: string;
}

// Pool reward info
export interface PoolRewardInfo {
  coinType: string;
  endedAtSeconds: number;
  lastUpdateTime: number;
  rewardPerSeconds: string;
  totalReward: string;
  rewardGrowthGlobal: string;
}

// Position reward info
export interface PositionRewardInfo {
  coinsOwedReward: string;
  rewardGrowthInsideLast: string;
}

// Fee amounts
export interface FeeAmounts {
  amountX: BN;
  amountY: BN;
}

// Reward amounts
export interface RewardAmounts {
  amountX: BN;
  amountY: BN;
}

// Mint amounts for adding liquidity
export interface MintAmounts {
  amountX: BN;
  amountY: BN;
}

// Options for increasing liquidity
export interface IncreaseLiquidityOptions {
  coinXIn?: any;
  coinYIn?: any;
  slippageTolerance: Percent;
  deadline: number;
  createPosition?: boolean;
}

// Options for decreasing liquidity
export interface DecreaseLiquidityOptions {
  slippageTolerance: Percent;
  deadline: number;
}

// Options for collecting fees
export interface CollectOptions {
  amountX?: BN;
  amountY?: BN;
}

// Options for collecting rewards
export interface CollectRewardsOptions {
  rewardCoin: {
    coinType: string;
  };
}

// Percent class for calculations
export class Percent {
  public readonly numerator: BN;
  public readonly denominator: BN;

  constructor(numerator: BigintIsh, denominator: BigintIsh = 100) {
    this.numerator = new BN(numerator.toString());
    this.denominator = new BN(denominator.toString());
  }

  static fromBasisPoints(bps: number): Percent {
    return new Percent(bps, 10000);
  }

  get asFraction(): { toFixed(decimals: number): string } {
    return {
      toFixed: (decimals: number) => {
        const value = this.numerator.mul(new BN(10).pow(new BN(decimals))).div(this.denominator);
        return value.toString();
      },
    };
  }

  multiply(value: BN): BN {
    return value.mul(this.numerator).div(this.denominator);
  }

  subtract(other: Percent): Percent {
    const newNumerator = this.numerator.mul(other.denominator).sub(other.numerator.mul(this.denominator));
    const newDenominator = this.denominator.mul(other.denominator);
    return new Percent(newNumerator, newDenominator);
  }

  gt(other: Percent): boolean {
    return this.numerator.mul(other.denominator).gt(other.numerator.mul(this.denominator));
  }

  toFixed(decimals: number, options?: { decimalSeparator: string; groupSeparator: string }): string {
    const value = this.numerator.mul(new BN(10).pow(new BN(decimals))).div(this.denominator);
    return value.toString();
  }
}

// BigintIsh type
export type BigintIsh = BN | string | number;

// Token info
export interface TokenInfo {
  coinType: string;
  decimals: number;
  symbol?: string;
  name?: string;
}

// Swap route info
export interface SwapRoute {
  path: string[];
  amountIn: string;
  amountOut: string;
  priceImpact: number;
}

// Price data
export interface PriceData {
  price: number;
  timestamp: number;
  confidence?: number;
}
