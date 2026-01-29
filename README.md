# Cetus CLMM Position Rebalancer

Automated rebalancing bot for Concentrated Liquidity Market Maker (CLMM) positions on Cetus Protocol (Sui blockchain). This bot monitors and automatically rebalances liquidity positions to maintain optimal price ranges and maximize yield.

## Features

- **Cetus Protocol Native**: Built specifically for Cetus CLMM pools
- **Automated Rebalancing**: Continuously monitors positions and rebalances when price moves outside target ranges
- **Cetus Swap Routing**: Uses Cetus SDK for optimal swap routing during rebalancing
- **Reward Compounding**: Automatically compounds rewards based on configurable thresholds and schedules
- **Price Impact Protection**: Configurable price impact thresholds to prevent unfavorable trades
- **Multi-Source Price Feeds**: Aggregates prices from Pyth and Cetus pools
- **Flexible Configuration**: Environment-based configuration for different trading strategies
- **Built-in Logging**: Comprehensive logging system for monitoring bot activities

## Architecture

The bot consists of several key components:

- **Worker**: Main orchestrator that manages the rebalancing process
- **PositionManager**: Handles position creation, closing, and management using Cetus SDK
- **CetusPositionManager**: Interface with Cetus protocol for position operations
- **Price Providers**: Aggregate price data from multiple sources (Pyth, Cetus)
- **Swap Router**: Uses Cetus SDK for optimal swap routing

## Prerequisites

- Node.js 18+ 
- Yarn or npm
- A Sui wallet with private key
- SUI tokens for gas fees

## Installation

1. Clone the repository:

```bash
git clone <repository-url>
cd cetus-rebalancer-bot
```

2. Install dependencies:

```bash
yarn install
```

3. Build the project:

```bash
yarn build
```

## Configuration

Create a `.env` file in the root directory with the following variables:

### Required Configuration

```env
# Sui RPC Configuration
JSON_RPC_ENDPOINT=https://fullnode.mainnet.sui.io:443

# Target Cetus Pool ID (the pool you want to provide liquidity to)
# Example: SUI/USDC pool
TARGET_POOL=0x88cec280ed5406af7951ef768b305de5323b843cc127bcab988d08770d00a5f7

# Your wallet private key (without 0x prefix)
PRIVATE_KEY=your_private_key_here

# Price Range Configuration (in basis points)
# BPRICE_PERCENT: Bottom price range below current price (e.g., 500 = 5%)
# TPRICE_PERCENT: Top price range above current price (e.g., 500 = 5%)
BPRICE_PERCENT=500
TPRICE_PERCENT=500

# Slippage tolerance in basis points (e.g., 5000 = 0.5%, 50000 = 5%)
SLIPPAGE_TOLERANCE=50000
```

### Optional Configuration

```env
# Logging level (debug, info, warn, error)
LOG_LEVEL=info

# Price impact threshold in basis points (negative value, e.g., -5000 = -0.5%)
PRICE_IMPACT_PERCENT_THRESHOLD=-5000

# Minimum zap amounts (minimum tokens required for rebalancing)
MIN_ZAP_AMOUNT_X=10000
MIN_ZAP_AMOUNT_Y=10000

# Position size multiplier (affects the width of the price range)
MULTIPLIER=1

# Reward compounding threshold in USD
REWARD_THRESHOLD_USD=1

# Reward compounding schedule in milliseconds (e.g., 3600000 = 1 hour)
COMPOUND_REWARDS_SCHEDULE_MS=3600000

# Number of retry attempts for failed rebalances
REBALANCE_RETRIES=3

# Optional: Address for tracking volume (referral/tracking)
TRACKING_VOLUME_ADDRESS=
```

## Usage

### Running the Bot

Start the rebalancing bot:

```bash
yarn start
```

Or in development mode:

```bash
yarn dev
```

The bot will:

1. Initialize with the provided configuration
2. Monitor the target pool for price movements
3. Automatically rebalance positions when price moves outside the configured range
4. Compound rewards based on the schedule and threshold settings

### Finding Cetus Pool IDs

To find the pool ID for the pair you want to LP:

1. Go to [Cetus Finance](https://app.cetus.zone/liquidity)
2. Find your pool
3. The pool ID is in the URL or can be found in the pool details

Common pool IDs:
- SUI/USDC: `0x88cec280ed5406af7951ef768b305de5323b843cc127bcab988d08770d00a5f7`

## How It Works

### Core Rebalancing Logic

The CLMM position rebalancer operates on a continuous monitoring loop:

#### 1. Position Monitoring

The bot continuously monitors:

- **Current Pool Price**: Real-time price from the target liquidity pool
- **Position Range**: Current active liquidity range (lower and upper price bounds)
- **Price Deviation**: How far the current price has moved from the position center

#### 2. Rebalancing Triggers

The bot triggers a rebalance when:

- **Out of Range**: Current price moves outside the active liquidity range
- **Range Drift**: Price moves significantly within range but position becomes inefficient

#### 3. Rebalancing Process

When rebalancing is triggered:

1. **Close Current Position**: Remove all liquidity from the current position
2. **Collect Fees & Rewards**: Claim all accumulated fees and rewards
3. **Swap if Necessary**: Use Cetus router to swap tokens to optimal ratio
4. **Open New Position**: Create a new position centered around current price

#### 4. Reward Compounding

The bot compounds rewards when:

- **Time Condition**: `current_time - last_compound_time >= COMPOUND_REWARDS_SCHEDULE_MS`
- **Out of Range**: Price has moved outside the position range

### Price Range Strategy

The bot maintains liquidity positions within a target price range:

- **BPRICE_PERCENT**: Bottom price percentage below current price
- **TPRICE_PERCENT**: Top price percentage above current price

When the current price moves outside this range, the bot automatically rebalances.

### Swap Routing

The bot uses Cetus SDK's router for optimal swap routing:

- Finds the best route through Cetus pools
- Minimizes price impact
- Supports multi-hop swaps

## Project Structure

```
cetus-rebalancer-bot/
├── src/
│   ├── entities/
│   │   ├── pool/
│   │   │   ├── Pool.ts              # Pool entity
│   │   │   ├── IPoolProvider.ts     # Pool provider interface
│   │   │   └── CetusPoolProvider.ts # Cetus pool provider
│   │   ├── position/
│   │   │   ├── Position.ts          # Position entity
│   │   │   ├── IPositionProvider.ts # Position provider interface
│   │   │   ├── CetusPositionProvider.ts # Cetus position provider
│   │   │   ├── PositionManager.ts   # Position manager interface
│   │   │   └── CetusPositionManager.ts  # Cetus position manager
│   │   └── pricing/
│   │       ├── PriceProvider.ts     # Price provider interface
│   │       ├── PythPriceProvider.ts # Pyth price feed
│   │       ├── CetusPriceProvider.ts # Cetus pool prices
│   │       └── AggregatorPriceProvider.ts # Aggregated prices
│   ├── sui-tx-execution/
│   │   └── CachingSuiTransactionExecutor.ts
│   ├── utils/
│   │   ├── Logger.ts                # Winston logger
│   │   ├── cache.ts                 # Cache utilities
│   │   ├── jsonRpcProvider.ts       # Sui client
│   │   ├── tokenHelper.ts           # Token utilities
│   │   ├── poolHelper.ts            # Pool math utilities
│   │   ├── PriceRange.ts            # Price range calculations
│   │   ├── zapCalculator.ts         # Zap amount calculations
│   │   └── stringUtils.ts           # String utilities
│   ├── types/
│   │   └── index.ts                 # TypeScript types
│   ├── constants.ts                 # Constants and config
│   ├── PositionManager.ts           # Main position manager
│   ├── Worker.ts                    # Main worker
│   └── index.ts                     # Entry point
├── .env.example                     # Example environment variables
├── package.json
├── tsconfig.json
└── README.md
```

## Risk Management

- **Slippage Protection**: Configurable slippage tolerance for all trades
- **Price Impact Limits**: Prevents trades with excessive price impact
- **Minimum Amounts**: Ensures positions meet minimum liquidity requirements
- **Transaction Timeouts**: Prevents stuck transactions

## Troubleshooting

### Common Issues

1. **"No position found"**
   - Make sure you have an existing position in the target pool
   - Verify the pool ID is correct

2. **"Insufficient balance"**
   - Ensure you have enough SUI for gas fees
   - Check that you have sufficient tokens for rebalancing

3. **"Price impact exceeds threshold"**
   - Adjust `PRICE_IMPACT_PERCENT_THRESHOLD` to allow higher impact
   - Or wait for better market conditions

4. **"No swap route found"**
   - Ensure there's sufficient liquidity in Cetus pools
   - Check that the token pair is supported

## Security Considerations

- **Private Key**: Store your private key securely in the `.env` file
- **Environment Variables**: Never commit `.env` files to version control
- **Permissions**: The bot only needs permission to manage your positions
- **Gas Fees**: Ensure you have sufficient SUI for gas fees

## License

MIT

## Disclaimer

This bot is provided as-is without any warranties. Use at your own risk. Always test with small amounts first and monitor the bot's behavior closely.

## Support

For issues and questions:
- Open an issue on GitHub
- Check the Cetus Protocol documentation: https://docs.cetus.zone/
